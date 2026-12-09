'use client'

import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { jsPDF } from 'jspdf'
import { signOut } from 'firebase/auth'
import { useAdministratorAccess } from '@/components/firebase-auth-gate'
import { useBusinessData, deleteSavedDocument, findDuplicateCustomer, loadDocumentItems, recordPayment, saveCompanySettings, saveCustomer as persistCustomer, saveDocument as persistDocument, saveService as persistService, setServiceActive, updateQuotationStatus, useImageLink } from '@/lib/business-data'
import { buildCustomerFinancialSummaries, getCustomerFinancialSummary, paginateItems } from '@/lib/data-cache'
import { buildDocumentDeletionImpact, type DeletableDocSummary } from '@/lib/document-deletion'
import { useRequiredFirebaseServices } from '@/lib/firebase-context'
import {
  calculateInvoiceStatusAndBalance,
  calculateLineDisplayAmount,
  calculateQuotationStatus,
  findExistingConvertedInvoice,
  formatCentsNAD,
  formatCurrencyNAD,
  getLocalDateString,
  reconcileBusinessFinancials,
  resolveDocumentFinancials,
  validatePaymentSubmission,
  type FinancialSnapshot,
  type PaymentRecord,
} from '@/lib/financial-engine'
import {
  applyInvoiceSelectionToReceipt,
  cloneCustomerSnapshot,
  getBillToLinesForPdf,
  isReceiptCustomerReadOnly,
  isReceiptItemsReadOnly,
  shouldShowServiceItemControls,
  validateReceiptCustomerLinkage,
} from '@/lib/receipt-customer'
import { renderBusinessDocumentPdf } from '@/lib/pdf-layout'
import { buildReceiptPresentationData } from '@/lib/receipt-presentation'
import { toSafeUserError } from '@/lib/safe-error'
import {
  AlertTriangle, CalendarDays, Check, ChevronDown, Clock3, Coins, Download, FileCheck2, FilePlus2,
  FileText, History, Landmark, Lock, Mail, MapPin, Menu, MoreHorizontal, Plus, Printer,
  ReceiptText, Search, Settings, Share2, Trash2, Users, X,
} from 'lucide-react'

export type DocKind = 'Invoice' | 'Quotation' | 'Receipt'
export type DocStatus = 'Draft' | 'Issued' | 'Paid' | 'Partially paid' | 'Unpaid' | 'Overdue' | 'Cancelled' | 'Void' | 'Accepted' | 'Rejected' | 'Expired'
export type Customer = { id: string; name: string; company: string; phone: string; email: string; address: string; attention: string; title?: string }
export type Item = { id: string; description: string; quantity: number; unitPrice: number; discount: number; vat: boolean; category?: string }
export type BusinessDoc = { id: string; kind: DocKind; number: string; date: string; dueDate: string; customer: Customer; items: Item[]; itemIds?: string[]; itemsLoaded?: boolean; storedGrandTotal?: number; notes: string; status: DocStatus; amountPaid: number; reference: string; paymentMethod?: string; relatedInvoice?: string; paymentId?: string; originalQuotationId?: string; companySnapshot?: Partial<SettingsData>; signatureName?: string; signatureStoragePath?: string; vatRegistered: boolean; vatRate: number; vatInclusive: boolean; financialSnapshot?: FinancialSnapshot }
export type ServiceRecord = { id: string; name: string; category: string; description: string; defaultPrice: number; vatTreatment: 'taxable' | 'exempt'; active: boolean }
export type SettingsData = { businessName: string; tradingName: string; address: string; postalAddress: string; phone: string; email: string; website: string; registration: string; vatNumber: string; accountName: string; bank: string; accountNumber: string; branch: string; branchCode: string; swift: string; vatRegistered: boolean; vatRate: number; vatInclusive: boolean; paymentTerms: string; invoicePrefix: string; quotationPrefix: string; receiptPrefix: string; invoiceSequence: number; quotationSequence: number; receiptSequence: number; stampStoragePath: string; signatureName: string; signatureStoragePath: string }

const emptyCustomer: Customer = { id: '', name: '', company: '', phone: '', email: '', address: '', attention: '' }
const defaultSettings: SettingsData = { businessName: 'Independence View Loft Tours and Shuttle', tradingName: 'Independence View Loft', address: '', postalAddress: '', phone: '', email: '', website: '', registration: '', vatNumber: '', accountName: '', bank: '', accountNumber: '', branch: '', branchCode: '', swift: '', vatRegistered: false, vatRate: 15, vatInclusive: false, paymentTerms: 'Payment due within 7 days.', invoicePrefix: 'INV', quotationPrefix: 'QTN', receiptPrefix: 'RCP', invoiceSequence: 1, quotationSequence: 1, receiptSequence: 1, stampStoragePath: '/company-stamp.png', signatureName: '', signatureStoragePath: '' }
const newItem = (): Item => ({ id: crypto.randomUUID(), description: '', quantity: 1, unitPrice: 0, discount: 0, vat: true })
const money = formatCurrencyNAD
const dateLabel = (value: string) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
const preparePdfImage = async (url?: string) => {
  if (!url) return null
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.referrerPolicy = 'no-referrer'
  image.src = url
  await image.decode()
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  if (!width || !height) return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(image, 0, 0)
  return { dataUrl: canvas.toDataURL('image/png'), width, height }
}
const HEADER_BUILDING_SRC = '/header-building.jpg'
const HEADER_BUILDING_OPACITY = 0.24
const HEADER_BUILDING_FOCUS_Y = 0.34
const buildPdfHeaderWithBuilding = (logo: HTMLImageElement, building: HTMLImageElement, widthMm: number, heightMm: number, logoHeightMm: number) => {
  const pxPerMm = 12
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(widthMm * pxPerMm)
  canvas.height = Math.round(heightMm * pxPerMm)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const srcW = building.naturalWidth || building.width
  const srcH = building.naturalHeight || building.height
  if (srcW && srcH) {
    const targetRatio = canvas.width / canvas.height
    const srcRatio = srcW / srcH
    let cropX = 0, cropY = 0, cropW = srcW, cropH = srcH
    if (srcRatio < targetRatio) {
      cropH = srcW / targetRatio
      cropY = Math.max(0, Math.min(srcH - cropH, (srcH - cropH) * HEADER_BUILDING_FOCUS_Y))
    } else {
      cropW = srcH * targetRatio
      cropX = (srcW - cropW) / 2
    }
    ctx.save()
    ctx.globalAlpha = HEADER_BUILDING_OPACITY
    ctx.drawImage(building, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height)
    ctx.restore()
  }
  ctx.save()
  ctx.globalCompositeOperation = 'multiply'
  const logoNatW = logo.naturalWidth || logo.width
  const logoNatH = logo.naturalHeight || logo.height
  const logoDrawH = Math.round(logoHeightMm * pxPerMm)
  const logoDrawW = logoNatW && logoNatH ? Math.min(canvas.width, Math.round(logoDrawH * (logoNatW / logoNatH))) : canvas.width
  const logoDrawX = Math.round((canvas.width - logoDrawW) / 2)
  ctx.drawImage(logo, logoDrawX, 0, logoDrawW, logoDrawH)
  ctx.restore()
  return canvas.toDataURL('image/jpeg', 0.94)
}
const parseNonNegativeInput = (raw: string) => {
  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

const BrandLogo = memo(function BrandLogo({ small = false }: { small?: boolean }) {
  return <div className={`brand-crop ${small ? 'brand-crop-small' : ''}`} role="img" aria-label="Independence View Loft Tours and Shuttle logo"><img src="/company-logo.jpg" alt="" /></div>
})
const StatusPill = memo(function StatusPill({ status }: { status: DocStatus }) {
  return <span className={`status-pill status-${status.toLowerCase().replaceAll(' ', '-')}`}>{status}</span>
})
const Field = memo(function Field({ label, value, onChange, placeholder = '', type = 'text', required = false, readOnly = false, disabled = false }: { label: string; value: string | number; onChange: (value: string) => void; placeholder?: string; type?: string; required?: boolean; readOnly?: boolean; disabled?: boolean }) {
  return <label className="field"><span>{label}{required && <b className="required"> *</b>}</span><input type={type} value={value} placeholder={placeholder} readOnly={readOnly} disabled={disabled} onChange={event => onChange(event.target.value)} /></label>
})

const HISTORY_PAGE_SIZE = 6

export function BusinessManager() {
  const { db, auth, user } = useRequiredFirebaseServices()
  const { isActiveAdmin } = useAdministratorAccess()
  const cloud = useBusinessData()
  const docs = cloud.docs
  const payments = cloud.payments
  const customers = cloud.customers
  const services = cloud.services
  const [settings, setSettings] = useState<SettingsData>(defaultSettings)
  const [current, setCurrent] = useState<BusinessDoc>(() => ({ id: crypto.randomUUID(), kind: 'Invoice', number: '', date: getLocalDateString(), dueDate: '', customer: emptyCustomer, items: [newItem()], itemsLoaded: true, notes: '', status: 'Draft', amountPaid: 0, reference: '', vatRegistered: false, vatRate: 15, vatInclusive: false }))
  const [saving, setSaving] = useState(false)
  const [loadingItemsDocId, setLoadingItemsDocId] = useState<string | null>(null)
  const [serviceDraft, setServiceDraft] = useState<ServiceRecord | null>(null)
  const [showServices, setShowServices] = useState(false)
  const [customerSearch, setCustomerSearch] = useState('')
  const [search, setSearch] = useState('')
  const [kindFilter, setKindFilter] = useState('All types')
  const [statusFilter, setStatusFilter] = useState('All status')
  const [dateFilter, setDateFilter] = useState('')
  const [historyPage, setHistoryPage] = useState(1)
  const [showSettings, setShowSettings] = useState(false)
  const [showCustomers, setShowCustomers] = useState(false)
  const [notice, setNotice] = useState('')
  const [mobilePreview, setMobilePreview] = useState(false)
  const [customerSelect, setCustomerSelect] = useState(false)
  const [showPayment, setShowPayment] = useState(false)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer')
  const [deleteTarget, setDeleteTarget] = useState<BusinessDoc | null>(null)
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirmed, setDeleteConfirmed] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const deletingRef = useRef(false)
  const currentIdRef = useRef(current.id)
  currentIdRef.current = current.id

  useEffect(() => {
    if (!cloud.settings) return
    setSettings(cloud.settings)
    setCurrent(value =>
      !value.number && value.status === 'Draft' && !value.originalQuotationId
        ? {
            ...value,
            vatRegistered: cloud.settings!.vatRegistered,
            vatRate: cloud.settings!.vatRate,
            vatInclusive: cloud.settings!.vatInclusive,
          }
        : value,
    )
  }, [cloud.settings])

  const docById = useMemo(() => {
    const map = new Map<string, BusinessDoc>()
    for (const doc of docs) map.set(doc.id, doc)
    return map
  }, [docs])

  useEffect(() => {
    if (current.status === 'Draft') return
    const latest = docById.get(current.id)
    if (!latest) return
    setCurrent(prev => {
      if (prev.id !== latest.id) return prev
      const items = latest.itemsLoaded ? latest.items : prev.items
      const itemsLoaded = Boolean(latest.itemsLoaded || prev.itemsLoaded)
      if (
        prev.status === latest.status &&
        prev.amountPaid === latest.amountPaid &&
        prev.number === latest.number &&
        prev.items === items &&
        prev.itemsLoaded === itemsLoaded
      ) {
        return prev
      }
      return { ...latest, items, itemsLoaded }
    })
  }, [docById, current.id, current.status])

  const todayDate = useMemo(() => getLocalDateString(), [])
  const formattedToday = useMemo(
    () => new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }),
    [],
  )
  const reconciliation = useMemo(() => reconcileBusinessFinancials(docs, payments, todayDate), [docs, payments, todayDate])
  const liveStats = reconciliation.metrics

  const currentReconciled = useMemo(() => {
    if (current.status !== 'Draft') {
      const saved = reconciliation.byId.get(current.id)
      if (saved) return saved
    }
    const financials = resolveDocumentFinancials(current)
    if (current.kind === 'Invoice') {
      const resolved = calculateInvoiceStatusAndBalance({
        rawStatus: current.status,
        grandTotalCents: financials.grandTotalCents,
        paidCents: 0,
        dueDate: current.dueDate,
        asOfDate: todayDate,
      })
      return {
        id: current.id,
        kind: current.kind,
        financials,
        amountPaidCents: resolved.paidCents,
        amountPaid: resolved.paidCents / 100,
        outstandingCents: resolved.outstandingCents,
        outstanding: resolved.outstandingCents / 100,
        status: resolved.status,
        isActiveIssued: resolved.isActiveIssued,
        isValidReceipt: false,
      }
    }
    const status = current.kind === 'Quotation' ? calculateQuotationStatus(current.status, current.dueDate, todayDate) : current.status
    return {
      id: current.id,
      kind: current.kind,
      financials,
      amountPaidCents: 0,
      amountPaid: 0,
      outstandingCents: 0,
      outstanding: 0,
      status,
      isActiveIssued: false,
      isValidReceipt: false,
    }
  }, [current, reconciliation.byId, todayDate])

  const totals = currentReconciled.financials
  const currentAmountPaid = currentReconciled.amountPaid
  const currentBalanceDue = currentReconciled.outstanding
  const currentStatus = currentReconciled.status

  const history = useMemo(() => {
    const queryText = search.trim().toLowerCase()
    return docs.filter(doc => {
      const rec = reconciliation.byId.get(doc.id)
      const computedStatus = rec?.status ?? doc.status
      const matchesText = !queryText || `${doc.number} ${doc.customer.name} ${doc.customer.company}`.toLowerCase().includes(queryText)
      return matchesText && (kindFilter === 'All types' || doc.kind === kindFilter) && (statusFilter === 'All status' || computedStatus === statusFilter) && (!dateFilter || doc.date === dateFilter)
    })
  }, [docs, reconciliation.byId, search, kindFilter, statusFilter, dateFilter])

  useEffect(() => {
    setHistoryPage(1)
  }, [search, kindFilter, statusFilter, dateFilter])

  const paginatedHistory = useMemo(
    () => paginateItems(history, historyPage, HISTORY_PAGE_SIZE),
    [history, historyPage],
  )

  const matchingCustomers = useMemo(() => {
    const queryText = customerSearch.trim().toLowerCase()
    if (!queryText) return customers
    return customers.filter(customer => `${customer.name} ${customer.company} ${customer.email}`.toLowerCase().includes(queryText))
  }, [customers, customerSearch])

  const customerSummaries = useMemo(
    () => (showCustomers ? buildCustomerFinancialSummaries(docs, reconciliation.byId) : null),
    [showCustomers, docs, reconciliation.byId],
  )

  const eligibleInvoices = useMemo(
    () =>
      docs.filter(doc => {
        const rec = reconciliation.byId.get(doc.id)
        return doc.kind === 'Invoice' && rec?.isActiveIssued && rec.outstandingCents > 0
      }),
    [docs, reconciliation.byId],
  )

  const activeServices = useMemo(() => services.filter(service => service.active), [services])

  const existingSavedDoc = docById.get(current.id)
  const currentLocked = (current.kind === 'Receipt' && current.status !== 'Draft') || Boolean(existingSavedDoc && existingSavedDoc.status !== 'Draft')
  const customerFieldsLocked = isReceiptCustomerReadOnly(current, currentLocked)
  const showServiceControls = shouldShowServiceItemControls(current)
  const serviceItemsLocked = isReceiptItemsReadOnly(current, currentLocked)
  const documentCompany = useMemo(() => ({ ...settings, ...(current.companySnapshot ?? {}) }), [settings, current.companySnapshot])
  const relatedInvoiceDoc = current.relatedInvoice ? docById.get(current.relatedInvoice) : undefined
  const relatedInvoiceRec = relatedInvoiceDoc ? reconciliation.byId.get(relatedInvoiceDoc.id) : undefined
  const relatedInvoiceLabel = relatedInvoiceDoc?.number || current.relatedInvoice || '—'
  const effectiveSignatureName = current.signatureName || documentCompany.signatureName || ''
  const effectiveSignaturePath = current.signatureStoragePath || documentCompany.signatureStoragePath || ''
  const signatureImage = useImageLink(effectiveSignaturePath)
  const stampImage = useImageLink(documentCompany.stampStoragePath, '/company-stamp.png')
  const settingsStampImage = useImageLink(settings.stampStoragePath, '/company-stamp.png')
  const settingsSignatureImage = useImageLink(settings.signatureStoragePath)

  const ensureDocumentItemsLoaded = useCallback(async (docItem: BusinessDoc): Promise<Item[]> => {
    if (docItem.itemsLoaded || (docItem.itemIds?.length ?? 0) === 0) {
      return docItem.items.length > 0 ? docItem.items : [newItem()]
    }
    setLoadingItemsDocId(docItem.id)
    try {
      const loaded = await loadDocumentItems(db, docItem.id, docItem.itemIds ?? [])
      const resolvedItems = loaded.length > 0 ? loaded : [newItem()]
      cloud.attachDocumentItems(docItem.id, resolvedItems)
      if (currentIdRef.current === docItem.id) {
        setCurrent(prev => (prev.id === docItem.id ? { ...prev, items: resolvedItems, itemsLoaded: true } : prev))
      }
      return resolvedItems
    } finally {
      setLoadingItemsDocId(prev => (prev === docItem.id ? null : prev))
    }
  }, [db, cloud.attachDocumentItems])

  useEffect(() => {
    if (current.kind !== 'Receipt' || !relatedInvoiceDoc) return
    if (relatedInvoiceDoc.itemsLoaded || (relatedInvoiceDoc.itemIds?.length ?? 0) === 0) return
    void ensureDocumentItemsLoaded(relatedInvoiceDoc).catch(() => {
      /* Fallback to stored receipt items if related invoice items fail to load. */
    })
  }, [current.kind, relatedInvoiceDoc, ensureDocumentItemsLoaded])

  const receiptStatusById = useMemo(() => {
    const map = new Map<string, DocStatus>()
    for (const docItem of docs) {
      if (docItem.kind === 'Receipt') map.set(docItem.id, docItem.status)
    }
    return map
  }, [docs])

  const receiptPresentation = useMemo(() => {
    if (current.kind !== 'Receipt') return null
    const mapItems = (list: Item[]) =>
      list.map(item => ({
        id: item.id,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        displayAmount: calculateLineDisplayAmount(item),
      }))
    return buildReceiptPresentationData({
      receiptId: current.id,
      receiptStatus: currentStatus,
      receiptNumber: current.number,
      receiptDate: current.date,
      receiptAmountPaid: current.amountPaid,
      receiptGrandTotal: totals.grandTotal,
      receiptNotes: current.notes,
      receiptReference: current.reference,
      receiptPaymentMethod: current.paymentMethod,
      receiptPaymentId: current.paymentId,
      receiptItems: mapItems(current.items),
      relatedInvoiceId: relatedInvoiceDoc?.id || current.relatedInvoice,
      relatedInvoiceNumber: relatedInvoiceLabel,
      relatedInvoiceGrandTotal: relatedInvoiceDoc
        ? (relatedInvoiceRec?.financials.grandTotal ?? resolveDocumentFinancials(relatedInvoiceDoc).grandTotal)
        : null,
      relatedInvoiceItems: relatedInvoiceDoc?.itemsLoaded ? mapItems(relatedInvoiceDoc.items) : [],
      relatedInvoiceCurrentPaid: relatedInvoiceRec?.amountPaid ?? null,
      payments,
      receiptStatusById,
    })
  }, [
    current,
    currentStatus,
    totals.grandTotal,
    relatedInvoiceDoc,
    relatedInvoiceRec,
    relatedInvoiceLabel,
    payments,
    receiptStatusById,
  ])

  const deletionImpact = useMemo(() => {
    if (!deleteTarget) return null
    const toSummary = (docItem: BusinessDoc): DeletableDocSummary => {
      const rec = reconciliation.byId.get(docItem.id)
      const grandTotal =
        docItem.status === 'Draft' && !docItem.itemsLoaded && typeof docItem.storedGrandTotal === 'number'
          ? docItem.storedGrandTotal
          : (rec?.financials.grandTotal ?? resolveDocumentFinancials(docItem).grandTotal)
      return {
        id: docItem.id,
        kind: docItem.kind,
        number: docItem.number || 'Draft',
        status: rec?.status ?? docItem.status,
        date: docItem.date,
        dueDate: docItem.dueDate,
        customerName: docItem.customer.name,
        customerCompany: docItem.customer.company,
        grandTotal,
        amountPaid: rec?.amountPaid ?? docItem.amountPaid,
        relatedInvoiceId: docItem.relatedInvoice,
        paymentId: docItem.paymentId,
        originalQuotationId: docItem.originalQuotationId,
      }
    }
    const allSummaries = docs.map(toSummary)
    const targetSummary = allSummaries.find(item => item.id === deleteTarget.id) ?? toSummary(deleteTarget)
    return buildDocumentDeletionImpact({
      target: targetSummary,
      allDocs: allSummaries,
      payments,
      asOfDate: todayDate,
    })
  }, [deleteTarget, docs, payments, reconciliation.byId, todayDate])

  const openHistoryDocument = useCallback((docItem: BusinessDoc) => {
    setCurrent({ ...docItem })
    setMobilePreview(false)
    if (!docItem.itemsLoaded && (docItem.itemIds?.length ?? 0) > 0) {
      void ensureDocumentItemsLoaded(docItem).catch(error => {
        setNotice(toSafeUserError(error, 'Unable to load service items for this document. Please try again.', 'loadDocumentItems'))
      })
    }
  }, [ensureDocumentItemsLoaded])

  function updateCurrent(patch: Partial<BusinessDoc>) { setCurrent(value => ({ ...value, ...patch })) }
  function updateCustomerField(patch: Partial<Customer>) {
    if (customerFieldsLocked) return
    setCurrent(value => ({ ...value, customer: { ...value.customer, ...patch } }))
  }
  function selectRelatedInvoice(invoiceId: string) {
    const result = applyInvoiceSelectionToReceipt({
      current,
      invoiceId,
      docs,
      isEligible: invoice => {
        const rec = reconciliation.byId.get(invoice.id)
        return Boolean(rec?.isActiveIssued && rec.outstandingCents > 0)
      },
    })
    setCurrent(result.next)
    setCustomerSelect(false)
    if (!result.ok && result.error) setNotice(result.error)
  }
  function setKind(kind: DocKind) {
    if (kind === 'Receipt') {
      setCustomerSelect(false)
      setShowServices(false)
    }
    setCurrent(value => ({ ...value, id: crypto.randomUUID(), kind, number: '', status: 'Draft', amountPaid: 0, relatedInvoice: '', customer: kind === 'Receipt' ? cloneCustomerSnapshot(emptyCustomer) : value.customer, paymentId: undefined, signatureName: '', signatureStoragePath: undefined, companySnapshot: undefined, financialSnapshot: undefined, originalQuotationId: undefined, vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive, items: value.items.length ? value.items : [newItem()], itemsLoaded: true, itemIds: undefined, storedGrandTotal: undefined }))
  }
  function updateItem(id: string, patch: Partial<Item>) {
    if (serviceItemsLocked) return
    updateCurrent({ items: current.items.map(item => item.id === id ? { ...item, ...patch } : item) })
  }
  function removeItem(id: string) {
    if (serviceItemsLocked || current.items.length <= 1) return
    updateCurrent({ items: current.items.filter(row => row.id !== id) })
  }
  async function saveDoc(issue: boolean) {
    if (current.kind === 'Receipt') { setNotice('Receipts can only be created after recording an invoice payment.'); return }
    if (existingSavedDoc && existingSavedDoc.status !== 'Draft') { setNotice('Issued records are preserved. Start a new document to make changes.'); return }
    if (!current.customer.name.trim()) { setNotice('Add a customer name before saving.'); return }
    if (loadingItemsDocId === current.id) { setNotice('Please wait while service items finish loading.'); return }
    if (current.items.every(item => !item.description.trim())) { setNotice('Add at least one service before saving.'); return }
    setSaving(true)
    try {
      const saved = await persistDocument(db, current, settings, user.uid, issue)
      setCurrent(saved)
      setNotice(issue ? `${saved.kind} ${saved.number} issued and saved.` : `Draft ${saved.number} saved.`)
    } catch (error) {
      setNotice(toSafeUserError(error, 'Unable to save your document. Please try again.', 'saveDocument'))
    } finally { setSaving(false) }
  }
  async function saveCustomer() {
    if (current.kind === 'Receipt') { setNotice('Receipt customer details are inherited from the selected invoice.'); return }
    if (!current.customer.name.trim()) { setNotice('Enter a customer name first.'); return }
    setSaving(true)
    try {
      const duplicate = await findDuplicateCustomer(db, current.customer)
      const useDuplicate = Boolean(duplicate && duplicate.id !== current.customer.id && window.confirm(`A similar customer, ${duplicate?.name}, already exists. Update that customer record instead?`))
      if (duplicate && duplicate.id !== current.customer.id && !useDuplicate) return
      const saved = await persistCustomer(db, { ...current.customer, id: useDuplicate && duplicate ? duplicate.id : current.customer.id }, user.uid, useDuplicate)
      cloud.upsertLocalCustomer(saved)
      updateCurrent({ customer: saved })
      setNotice(`${saved.name} saved to the customer directory.`)
    } catch (error) {
      setNotice(toSafeUserError(error, 'Unable to save customer details. Please try again.', 'saveCustomer'))
    } finally { setSaving(false) }
  }
  function openPaymentModal() {
    const invoice = current.relatedInvoice ? docById.get(current.relatedInvoice) : undefined
    const reconciledInvoice = invoice ? reconciliation.byId.get(invoice.id) : undefined
    try {
      validateReceiptCustomerLinkage({
        relatedInvoiceId: current.relatedInvoice,
        receiptCustomer: current.customer,
        invoice,
        isEligible: Boolean(reconciledInvoice?.isActiveIssued && reconciledInvoice.outstandingCents > 0),
      })
      setShowPayment(true)
    } catch (error) {
      setNotice(toSafeUserError(error, 'Select an eligible invoice before recording a payment.', 'openPaymentModal'))
    }
  }
  async function createReceipt() {
    if (saving) return
    const amount = Number(paymentAmount)
    if (!current.relatedInvoice) { setNotice('Select the invoice this payment is for.'); return }
    const invoice = docById.get(current.relatedInvoice)
    if (!invoice) { setNotice('The selected invoice could not be found.'); return }
    const reconciledInvoice = reconciliation.byId.get(invoice.id)
    try {
      validateReceiptCustomerLinkage({
        relatedInvoiceId: current.relatedInvoice,
        receiptCustomer: current.customer,
        invoice,
        isEligible: Boolean(reconciledInvoice?.isActiveIssued && reconciledInvoice.outstandingCents > 0),
      })
      validatePaymentSubmission({
        amount,
        method: paymentMethod,
        invoiceKind: invoice.kind,
        invoiceStatus: invoice.status,
        outstandingCents: reconciledInvoice?.outstandingCents ?? resolveDocumentFinancials(invoice).grandTotalCents,
        paymentId: current.id,
        existingPaymentIds: new Set(payments.map(p => p.id)),
      })
    } catch (error) {
      setNotice(toSafeUserError(error, 'Enter a valid payment amount.', 'validatePayment'))
      return
    }
    setSaving(true)
    try {
      const receipt = await recordPayment(db, { invoiceId: invoice.id, receiptId: current.id, amount, method: paymentMethod, reference: current.reference, date: getLocalDateString(), description: current.notes || `Payment for ${invoice.number}`, signatureName: effectiveSignatureName, signatureStoragePath: effectiveSignaturePath, expectedCustomer: current.customer }, settings, user.uid)
      setCurrent(receipt); setShowPayment(false); setPaymentAmount('')
      setNotice(`Receipt ${receipt.number} and payment saved.`)
    } catch (error) {
      setNotice(toSafeUserError(error, 'Unable to record this payment. Please try again.', 'recordPayment'))
    } finally { setSaving(false) }
  }
  async function markQuoteAccepted() {
    if (!existingSavedDoc) { setNotice('Save and issue the quotation before accepting it.'); return }
    setSaving(true)
    try {
      await updateQuotationStatus(db, current.id, 'Accepted', user.uid)
      const accepted = { ...current, status: 'Accepted' as const }
      setCurrent(accepted)
      setNotice(`Quotation ${current.number} marked as accepted.`)
    } catch (error) {
      setNotice(toSafeUserError(error, 'Unable to update quotation status. Please try again.', 'updateQuotationStatus'))
    } finally { setSaving(false) }
  }
  async function convertQuote() {
    if (current.kind !== 'Quotation' || current.status !== 'Accepted') { setNotice('Mark this quotation as Accepted before converting it.'); return }
    const existingInvoice = findExistingConvertedInvoice(current.id, docs)
    if (existingInvoice) {
      setNotice(`Quotation ${current.number} has already been converted to invoice ${existingInvoice.number}.`)
      return
    }
    const sourceItems = await ensureDocumentItemsLoaded(current)
    setCurrent({
      ...current,
      id: crypto.randomUUID(),
      kind: 'Invoice',
      number: '',
      date: getLocalDateString(),
      dueDate: '',
      status: 'Draft',
      amountPaid: 0,
      reference: current.number,
      originalQuotationId: current.id,
      paymentId: undefined,
      signatureName: '',
      signatureStoragePath: undefined,
      companySnapshot: undefined,
      financialSnapshot: undefined,
      items: sourceItems.map(item => ({ ...item, id: crypto.randomUUID() })),
      itemIds: undefined,
      itemsLoaded: true,
      storedGrandTotal: undefined,
      vatRegistered: current.vatRegistered,
      vatRate: current.vatRate,
      vatInclusive: current.vatInclusive,
    })
    setNotice('Quotation copied to a new invoice draft. The original quotation is preserved.')
  }
  function clearForm() {
    const kind = current.kind
    setCustomerSelect(false)
    setCurrent({ id: crypto.randomUUID(), kind, number: '', date: getLocalDateString(), dueDate: '', relatedInvoice: '', customer: cloneCustomerSnapshot(emptyCustomer), items: [newItem()], itemsLoaded: true, notes: '', status: 'Draft', amountPaid: 0, reference: '', signatureName: '', signatureStoragePath: undefined, vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive })
    setNotice('Started a new document. A document number will be assigned when saved.')
  }
  function openDeleteDialog(docItem: BusinessDoc) {
    if (!isActiveAdmin) {
      setNotice('Only active administrators may permanently delete documents.')
      return
    }
    if (!docById.has(docItem.id)) {
      setNotice('Only saved documents can be permanently deleted.')
      return
    }
    setDeletePassword('')
    setDeleteConfirmed(false)
    setDeleteError('')
    setDeleteTarget(docItem)
  }
  function closeDeleteDialog() {
    if (deletingRef.current) return
    setDeleteTarget(null)
    setDeletePassword('')
    setDeleteConfirmed(false)
    setDeleteError('')
  }
  async function confirmPermanentDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!deleteTarget || !isActiveAdmin || deletingRef.current) return
    if (!deleteConfirmed) {
      setDeleteError('Confirm that you understand this deletion is permanent before continuing.')
      return
    }
    if (!deletePassword) {
      setDeleteError('Enter the deletion password to authorize permanent deletion.')
      return
    }

    deletingRef.current = true
    setDeleting(true)
    setDeleteError('')
    try {
      const result = await deleteSavedDocument(user, deleteTarget.id, deletePassword)
      cloud.removeDeletedRecords(result.deletedDocumentIds, result.deletedPaymentIds)

      if (result.deletedDocumentIds.includes(currentIdRef.current)) {
        const nextKind = current.kind
        setCustomerSelect(false)
        setCurrent({
          id: crypto.randomUUID(),
          kind: nextKind,
          number: '',
          date: getLocalDateString(),
          dueDate: '',
          relatedInvoice: '',
          customer: cloneCustomerSnapshot(emptyCustomer),
          items: [newItem()],
          itemsLoaded: true,
          notes: '',
          status: 'Draft',
          amountPaid: 0,
          reference: '',
          signatureName: '',
          signatureStoragePath: undefined,
          vatRegistered: settings.vatRegistered,
          vatRate: settings.vatRate,
          vatInclusive: settings.vatInclusive,
        })
      }

      const linkedReceiptsRemoved = Math.max(0, result.deletedDocumentIds.length - 1)
      const linkedPaymentsRemoved = result.deletedPaymentIds.length
      const docLabel = result.documentNumber ? `${result.documentType} ${result.documentNumber}` : result.documentType
      let summaryNote = `${docLabel} was permanently deleted.`
      if (result.documentType === 'Receipt' && result.updatedInvoiceId) {
        summaryNote = `${docLabel} and its linked payment were permanently deleted. Parent invoice balance has been recalculated.`
      } else if (linkedReceiptsRemoved > 0 || linkedPaymentsRemoved > 0) {
        summaryNote = `${docLabel} was permanently deleted along with ${linkedPaymentsRemoved} linked payment${linkedPaymentsRemoved === 1 ? '' : 's'} and ${linkedReceiptsRemoved} linked receipt${linkedReceiptsRemoved === 1 ? '' : 's'}.`
      }

      setDeleteTarget(null)
      setDeletePassword('')
      setDeleteConfirmed(false)
      setDeleteError('')
      setNotice(summaryNote)
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Unable to delete this document. Please try again.')
    } finally {
      deletingRef.current = false
      setDeleting(false)
    }
  }
  async function commitSettings() {
    setSaving(true)
    try {
      await saveCompanySettings(db, settings, user.uid)
      cloud.setLocalSettings(settings)
      if (!current.number && !current.originalQuotationId) updateCurrent({ vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive })
      if (current.status === 'Draft') updateCurrent({ signatureName: settings.signatureName, signatureStoragePath: settings.signatureStoragePath, ...(current.companySnapshot ? { companySnapshot: { ...current.companySnapshot, stampStoragePath: settings.stampStoragePath, signatureName: settings.signatureName, signatureStoragePath: settings.signatureStoragePath } } : {}) })
      setShowSettings(false)
      setNotice('Company settings saved.')
    } catch (error) {
      setNotice(toSafeUserError(error, 'Unable to save company settings. Please try again.', 'saveCompanySettings'))
    } finally { setSaving(false) }
  }
  async function commitService() {
    if (!serviceDraft?.name.trim() || !serviceDraft.category.trim()) { setNotice('Enter a service name and category.'); return }
    setSaving(true)
    try {
      const saved = await persistService(db, serviceDraft, user.uid)
      cloud.upsertLocalService(saved)
      setServiceDraft(null)
      setNotice(`${saved.name} saved to the service catalogue.`)
    } catch (error) {
      setNotice(toSafeUserError(error, 'Unable to save this service. Please try again.', 'saveService'))
    } finally { setSaving(false) }
  }
  async function toggleService(service: ServiceRecord) {
    setSaving(true)
    try {
      await setServiceActive(db, service.id, !service.active, user.uid)
      cloud.updateLocalServiceActive(service.id, !service.active)
    } catch (error) {
      setNotice(toSafeUserError(error, 'Unable to update this service. Please try again.', 'toggleService'))
    } finally { setSaving(false) }
  }
  async function removeCompanyStamp() {
    const nextSettings = { ...settings, stampStoragePath: '' }
    setSaving(true)
    try {
      await saveCompanySettings(db, nextSettings, user.uid)
      setSettings(nextSettings)
      cloud.setLocalSettings(nextSettings)
      if (current.status === 'Draft' && current.companySnapshot) updateCurrent({ companySnapshot: { ...current.companySnapshot, stampStoragePath: '' } })
      setNotice('Company stamp removed from new documents. Previously issued documents remain unchanged.')
    } catch (error) {
      setNotice(toSafeUserError(error, 'Unable to update the company stamp. Please try again.', 'removeCompanyStamp'))
    } finally { setSaving(false) }
  }
  async function removeCompanySignature() {
    const nextSettings = { ...settings, signatureStoragePath: '' }
    setSaving(true)
    try {
      await saveCompanySettings(db, nextSettings, user.uid)
      setSettings(nextSettings)
      cloud.setLocalSettings(nextSettings)
      if (current.status === 'Draft') updateCurrent({ signatureStoragePath: '', ...(current.companySnapshot ? { companySnapshot: { ...current.companySnapshot, signatureStoragePath: '' } } : {}) })
      setNotice('Company signature removed from new documents. Previously issued documents remain unchanged.')
    } catch (error) {
      setNotice(toSafeUserError(error, 'Unable to update the company signature. Please try again.', 'removeCompanySignature'))
    } finally { setSaving(false) }
  }
  async function downloadPdf() {
    if (!current.number) { setNotice('Save the document first to assign its permanent number before exporting to PDF.'); return }
    const [exportItems, loadedRelatedInvoiceItems] = await Promise.all([
      ensureDocumentItemsLoaded(current),
      current.kind === 'Receipt' && relatedInvoiceDoc
        ? ensureDocumentItemsLoaded(relatedInvoiceDoc).catch(() => relatedInvoiceDoc.items)
        : Promise.resolve<Item[]>([]),
    ])

    const mapExportItems = (list: Item[]) =>
      list
        .filter(item => item.description.trim())
        .map(item => ({
          id: item.id,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          displayAmount: calculateLineDisplayAmount(item),
        }))

    const pdfReceiptPresentation =
      current.kind === 'Receipt'
        ? buildReceiptPresentationData({
            receiptId: current.id,
            receiptStatus: currentStatus,
            receiptNumber: current.number,
            receiptDate: current.date,
            receiptAmountPaid: current.amountPaid,
            receiptGrandTotal: totals.grandTotal,
            receiptNotes: current.notes,
            receiptReference: current.reference,
            receiptPaymentMethod: current.paymentMethod,
            receiptPaymentId: current.paymentId,
            receiptItems: mapExportItems(exportItems),
            relatedInvoiceId: relatedInvoiceDoc?.id || current.relatedInvoice,
            relatedInvoiceNumber: relatedInvoiceLabel,
            relatedInvoiceGrandTotal: relatedInvoiceDoc
              ? (relatedInvoiceRec?.financials.grandTotal ?? resolveDocumentFinancials(relatedInvoiceDoc).grandTotal)
              : null,
            relatedInvoiceItems: mapExportItems(loadedRelatedInvoiceItems),
            relatedInvoiceCurrentPaid: relatedInvoiceRec?.amountPaid ?? null,
            payments,
            receiptStatusById,
          })
        : null

    const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
    const includeHeaderBuilding = current.kind === 'Invoice' || current.kind === 'Quotation'
    const [pdfSignature, pdfStamp, logoAsset, buildingImage] = await Promise.all([
      preparePdfImage(signatureImage.url).catch(() => null),
      preparePdfImage(stampImage.url).catch(() => null),
      (async () => {
        try {
          const image = new Image()
          image.src = '/company-logo.jpg'
          await image.decode()
          return { image, prepared: await preparePdfImage('/company-logo.jpg') }
        } catch {
          return null
        }
      })(),
      includeHeaderBuilding
        ? (async () => {
            try {
              const image = new Image()
              image.src = HEADER_BUILDING_SRC
              await image.decode()
              return image
            } catch {
              return null
            }
          })()
        : Promise.resolve(null),
    ])

    const pdfItems =
      current.kind === 'Receipt' && pdfReceiptPresentation
        ? pdfReceiptPresentation.invoiceItems.map(item => ({
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            displayAmount: item.displayAmount,
          }))
        : mapExportItems(exportItems).map(item => ({
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            displayAmount: item.displayAmount,
          }))

    renderBusinessDocumentPdf(pdf, {
      kind: current.kind,
      number: current.number,
      dateLabel: dateLabel(current.date),
      dueOrValidDateLabel: dateLabel(current.dueDate),
      relatedInvoiceLabel,
      billToLines: getBillToLinesForPdf(current.customer, current.kind),
      items: pdfItems,
      totals,
      vatRegistered: current.vatRegistered,
      vatRate: current.vatRate,
      amountPaid: currentAmountPaid,
      balanceDue: currentBalanceDue,
      notes: current.notes,
      company: documentCompany,
      signatureName: effectiveSignatureName,
      includeHeaderBuilding,
      formatMoney: money,
      logo: logoAsset?.prepared
        ? { ...logoAsset.prepared, format: 'PNG' }
        : null,
      headerCompositeBuilder:
        includeHeaderBuilding && logoAsset?.image && buildingImage
          ? (widthMm, heightMm, logoHeightMm) =>
              buildPdfHeaderWithBuilding(logoAsset.image, buildingImage, widthMm, heightMm, logoHeightMm)
          : undefined,
      signatureImage: pdfSignature ? { ...pdfSignature, format: 'PNG' } : null,
      stampImage: pdfStamp ? { ...pdfStamp, format: 'PNG' } : null,
      receiptDetails: pdfReceiptPresentation,
    })

    pdf.save(`${current.number}.pdf`)
    if (signatureImage.url && !pdfSignature) {
      setNotice('PDF saved, but your signature host blocked direct PDF embedding. Use a Dropbox link or Print → Save as PDF to include the signature.')
    }
  }
  function sharePdf() {
    if (!current.number) { setNotice('Save the document first to assign its permanent number before sharing.'); return }
    void downloadPdf().then(() => setNotice('PDF downloaded. Attach it to a message to share.'))
  }

  if (!cloud.dashboardReady) return <main className="manager-shell cloud-loading"><p>Loading business records…</p></main>

  return <main className="manager-shell">
    <header className="topbar">
      <div className="header-brand"><BrandLogo /><span className="header-divider" /><div><h1>Business Manager</h1><p>Invoices <i/> Quotations <i/> Receipts <i/> Customers <i/> Services</p></div></div>
      <div className="header-actions"><div className="today"><CalendarDays size={20}/><span>{formattedToday}</span></div><button className="top-button" onClick={() => setShowSettings(true)}><Settings size={17}/> Settings</button><button className="admin-button" aria-label="Sign out of the administrator account" onClick={() => { void signOut(auth).catch(() => setNotice('Could not sign out. Try again.')) }}><span className="avatar">A</span><span>Administrator</span><ChevronDown size={15}/></button></div>
    </header>
    <div className="demo-banner"><span>{cloud.error ? 'NOTICE' : 'STATUS'}</span>{cloud.error ? 'Unable to load your business records. Please check your connection and try again.' : cloud.isFromCache ? 'Refreshing your latest business records…' : 'Your business records are securely synchronized.'}</div>
    <section className="stats-row" aria-label="Business summary">
      <StatCard icon={<FileText/>} title="Invoices" count={liveStats.issuedInvoiceCount} label="Total Value" value={money(liveStats.issuedInvoiceValue)} foot={<><b>Paid:</b> {liveStats.paidInvoiceCount}<em> · </em><strong>Unpaid:</strong> {liveStats.openInvoiceCount}</>} />
      <StatCard gold icon={<FileCheck2/>} title="Quotations" count={liveStats.issuedQuotationCount} label="Total Quoted" value={money(liveStats.quotedValue)} foot={<><b>Accepted:</b> {liveStats.acceptedQuotationCount}<em> · </em>Pending: {liveStats.pendingQuotationCount}</>} />
      <StatCard icon={<ReceiptText/>} title="Receipts" count={liveStats.validReceiptCount} label="Total Received" value={money(liveStats.totalPaymentsReceived)} />
      <StatCard gold title="Outstanding Balance" value={money(liveStats.outstandingBalance)} foot={<>{liveStats.invoicesWithOutstandingCount} unpaid invoices</>} />
    </section>

    <section className="workspace-grid">
      <aside className="panel history-panel">
        <div className="panel-heading dark-heading"><History size={19}/><h2>Document History</h2><button className="icon-button compact-menu" aria-label="More history options"><MoreHorizontal size={18}/></button></div>
        <label className="search-box"><Search size={17}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search number, customer or company..." /></label>
        <div className="filter-row"><select aria-label="Filter by type" value={kindFilter} onChange={event => setKindFilter(event.target.value)}><option>All types</option><option>Invoice</option><option>Quotation</option><option>Receipt</option></select><select aria-label="Filter by status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option>All status</option>{['Draft','Issued','Paid','Partially paid','Unpaid','Overdue','Accepted','Rejected','Expired','Cancelled','Void'].map(status => <option key={status}>{status}</option>)}</select><input className="filter-date" type="date" aria-label="Filter by document date" value={dateFilter} onChange={event => setDateFilter(event.target.value)} /></div>
        <div className="history-list">{paginatedHistory.items.length ? paginatedHistory.items.map(doc => { const rec = reconciliation.byId.get(doc.id); const displayTotal = doc.status === 'Draft' && !doc.itemsLoaded && typeof doc.storedGrandTotal === 'number' ? doc.storedGrandTotal : (rec?.financials.grandTotal ?? resolveDocumentFinancials(doc).grandTotal); return <button key={doc.id} className={`history-item ${doc.id === current.id ? 'selected-history' : ''}`} onClick={() => openHistoryDocument(doc)}><span className="history-icon"><FileText size={21}/></span><span className="history-copy"><strong>{doc.number}</strong><small>{doc.customer.company || doc.customer.name}</small><b>{money(displayTotal)}</b></span><span className="history-side"><time>{dateLabel(doc.date)}</time><StatusPill status={rec?.status ?? doc.status}/></span></button> }) : <div className="empty-history">No documents match these filters.</div>}</div>
        <div className="history-footer"><button aria-label="Previous page" disabled={paginatedHistory.page <= 1} onClick={() => setHistoryPage(p => Math.max(1, p - 1))}>‹</button><span className="page-current">{paginatedHistory.page}</span><span>{paginatedHistory.totalPages}</span><button aria-label="Next page" disabled={paginatedHistory.page >= paginatedHistory.totalPages} onClick={() => setHistoryPage(p => Math.min(paginatedHistory.totalPages, p + 1))}>›</button><button className="directory-link" onClick={() => setShowCustomers(true)}><Users size={15}/> Customers</button></div>
      </aside>

      <section className="panel editor-panel">
        <div className="doc-tabs" role="tablist" aria-label="Document type">{(['Invoice','Quotation','Receipt'] as DocKind[]).map((kind, index) => <button key={kind} role="tab" aria-selected={current.kind === kind} className={current.kind === kind ? 'active-tab' : ''} onClick={() => setKind(kind)}>{index === 0 ? <FileText size={17}/> : index === 1 ? <FileCheck2 size={17}/> : <ReceiptText size={17}/>} {kind}</button>)}</div>
        <div className="editor-section customer-section"><div className="section-title"><Users size={17}/><h3>Customer Details</h3><div className="section-actions"><button className="outline-gold" onClick={() => setCustomerSelect(!customerSelect)} disabled={customerFieldsLocked}><Users size={14}/> Select Customer <ChevronDown size={13}/></button><button className="outline-gold" onClick={saveCustomer} disabled={customerFieldsLocked || saving}><Plus size={15}/> Save Customer</button></div></div>
          {customerSelect && !customerFieldsLocked && <div className="customer-picker">{cloud.customersLoading ? <span>Loading customers…</span> : matchingCustomers.length ? matchingCustomers.map(customer => <button key={customer.id} onClick={() => { updateCurrent({ customer }); setCustomerSelect(false) }}>{customer.name}<small>{customer.company}</small></button>) : <span>No saved customers yet.</span>}</div>}
          <div className="form-grid"><Field label="Customer Name" required value={current.customer.name} placeholder="Customer or contact name" onChange={value => updateCustomerField({ name: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Company / Organization" value={current.customer.company} placeholder="Company name" onChange={value => updateCustomerField({ company: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Phone" value={current.customer.phone} placeholder="+264 ..." onChange={value => updateCustomerField({ phone: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Email" value={current.customer.email} placeholder="name@example.com" onChange={value => updateCustomerField({ email: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Position / Title" value={current.customer.title || ''} placeholder="Optional contact title" onChange={value => updateCustomerField({ title: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Attention / Contact person" value={current.customer.attention} placeholder="Optional attention line" onChange={value => updateCustomerField({ attention: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Physical address" value={current.customer.address} placeholder="Customer address" onChange={value => updateCustomerField({ address: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/></div>
        </div>
        <div className="editor-section document-section"><div className="section-title"><FileText size={18}/><h3>{current.kind} Details</h3><span className="doc-state"><StatusPill status={currentStatus}/></span></div><div className="form-grid form-grid-three"><Field label={`${current.kind} No.`} value={current.number || 'Assigned on save'} onChange={() => undefined} readOnly/><Field label="Document Date" type="date" value={current.date} onChange={value => updateCurrent({ date: value })} disabled={currentLocked}/>{current.kind === 'Receipt' ? <Field label="Related Invoice" value={current.relatedInvoice ? relatedInvoiceLabel : ''} placeholder="Choose an invoice below" onChange={() => undefined} readOnly/> : <Field label={current.kind === 'Quotation' ? 'Valid Until' : 'Due Date'} type="date" value={current.dueDate} onChange={value => updateCurrent({ dueDate: value })} disabled={currentLocked}/>}<Field label="Reference" value={current.reference} placeholder="Optional reference" onChange={value => updateCurrent({ reference: value })} disabled={currentLocked}/></div>
          {current.kind === 'Receipt' && <div className="payment-row"><select aria-label="Invoice for receipt" value={current.relatedInvoice || ''} onChange={event => selectRelatedInvoice(event.target.value)} disabled={currentLocked || saving}><option value="">Choose invoice to pay</option>{eligibleInvoices.map(doc => { const rec = reconciliation.byId.get(doc.id); return <option key={doc.id} value={doc.id}>{doc.number} · {doc.customer.name} · Balance {money(rec?.outstanding ?? 0)}</option> })}</select><button className="outline-gold" onClick={openPaymentModal} disabled={currentLocked || saving}><Plus size={15}/> Record Payment</button></div>}
        </div>
        <div className="editor-section items-section"><div className="section-title"><Coins size={18}/><h3>Service Items</h3>{showServiceControls && <div className="section-actions"><button className="outline-gold" onClick={() => updateCurrent({ items: [...current.items, newItem()] })} disabled={currentLocked}><Plus size={15}/> Add Item</button><select className="catalog-select" aria-label="Add from service catalogue" value="" disabled={currentLocked || cloud.servicesLoading} onChange={event => { const service = activeServices.find(item => item.id === event.target.value); if (service) updateCurrent({ items: [...current.items, { ...newItem(), description: service.description || service.name, category: service.category, unitPrice: service.defaultPrice, vat: service.vatTreatment === 'taxable' }] }) }}><option value="">{cloud.servicesLoading ? 'Loading catalogue…' : '+ From Catalogue'}</option>{activeServices.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}</select><button className="outline-gold" onClick={() => { setServiceDraft({ id: '', name: '', category: 'Other Services', description: '', defaultPrice: 0, vatTreatment: 'taxable', active: true }); setShowServices(true) }}><Settings size={14}/> Catalogue</button></div>}</div>
          <div className="items-table-wrap"><table className="items-table"><thead><tr><th>#</th><th>Description</th><th>Qty</th><th>Unit Price (N$)</th><th>Disc %</th><th>VAT</th><th>Amount (N$)</th><th aria-label="Actions"/></tr></thead><tbody>{loadingItemsDocId === current.id && !current.itemsLoaded ? <tr><td colSpan={8}>Loading service items…</td></tr> : current.items.map((item, index) => <tr key={item.id}><td>{index + 1}</td><td><input aria-label={`Item ${index + 1} description`} value={item.description} placeholder="Service description" onChange={event => updateItem(item.id, { description: event.target.value })} readOnly={current.kind === 'Receipt'} disabled={serviceItemsLocked}/></td><td><input aria-label={`Item ${index + 1} quantity`} type="number" min="0.01" step="0.01" value={item.quantity} onChange={event => updateItem(item.id, { quantity: parseNonNegativeInput(event.target.value) })} readOnly={current.kind === 'Receipt'} disabled={serviceItemsLocked}/></td><td><input aria-label={`Item ${index + 1} unit price`} type="number" min="0" step="0.01" value={item.unitPrice} onChange={event => updateItem(item.id, { unitPrice: parseNonNegativeInput(event.target.value) })} readOnly={current.kind === 'Receipt'} disabled={serviceItemsLocked}/></td><td><input aria-label={`Item ${index + 1} discount`} type="number" min="0" max="100" value={item.discount} onChange={event => updateItem(item.id, { discount: Math.min(100, parseNonNegativeInput(event.target.value)) })} readOnly={current.kind === 'Receipt'} disabled={serviceItemsLocked}/></td><td><input aria-label={`Item ${index + 1} VAT taxable`} type="checkbox" checked={item.vat} onChange={event => updateItem(item.id, { vat: event.target.checked })} disabled={serviceItemsLocked}/></td><td className="amount-cell">{money(calculateLineDisplayAmount(item))}</td><td>{showServiceControls && <button className="delete-item" aria-label={`Remove item ${index + 1}`} onClick={() => removeItem(item.id)} disabled={current.items.length === 1 || serviceItemsLocked}><Trash2 size={15}/></button>}</td></tr>)}</tbody></table></div>
          <div className="form-grid notes-totals"><label className="field notes-field"><span>Notes &amp; Terms</span><textarea rows={3} value={current.notes} placeholder="Payment instructions, terms or other notes" onChange={event => updateCurrent({ notes: event.target.value })} disabled={currentLocked}/></label><div className="totals-box"><div><span>Subtotal</span><strong>{money(totals.subtotal)}</strong></div>{current.vatRegistered && <div><span>VAT ({current.vatRate}%)</span><strong>{money(totals.vatTotal)}</strong></div>}<div className="grand-total"><span>Grand Total</span><strong>{money(totals.grandTotal)}</strong></div>{current.kind === 'Invoice' && <div className="remaining-line"><span>Balance due</span><strong>{money(currentBalanceDue)}</strong></div>}</div></div>
          <div className="editor-bottom-actions">{current.kind !== 'Receipt' && <><button className="secondary-action" onClick={() => saveDoc(false)} disabled={saving || currentLocked}><FileText size={15}/> Save Draft</button><button className="primary-action" onClick={() => saveDoc(true)} disabled={saving || currentLocked}><Check size={16}/> Save &amp; Issue</button></>}{current.kind === 'Quotation' && current.status === 'Issued' && <button className="secondary-action" onClick={markQuoteAccepted} disabled={saving}>Mark Accepted</button>}{current.kind === 'Quotation' && current.status === 'Accepted' && <button className="secondary-action" onClick={() => void convertQuote()}>Convert to Invoice</button>}</div>
        </div>
      </section>

      <section className={`panel preview-panel ${mobilePreview ? 'preview-expanded' : ''}`}>
        <div className="preview-heading"><h2><span className="eye-mark">◉</span> Live Preview – {current.kind}</h2><button className="preview-expand" onClick={() => setMobilePreview(!mobilePreview)} aria-label="Expand preview"><MoreHorizontal size={20}/></button></div>
        {current.kind === 'Receipt' && receiptPresentation ? (
          <article className="paper-preview paper-receipt" id="document-preview">
            <div className="paper-receipt-top-rule" aria-hidden="true" />
            <header className="paper-receipt-header">
              <div className="paper-receipt-brand">
                <div className="paper-receipt-logo" role="img" aria-label="Independence View Loft Tours and Shuttle logo">
                  <img src="/company-logo.jpg" alt="" />
                </div>
                <div className="paper-receipt-company">
                  <strong>{documentCompany.businessName}</strong>
                  <span>
                    {[
                      documentCompany.phone,
                      documentCompany.email,
                      documentCompany.address,
                      documentCompany.registration ? `Reg: ${documentCompany.registration}` : '',
                      documentCompany.vatRegistered && documentCompany.vatNumber ? `VAT: ${documentCompany.vatNumber}` : '',
                    ].filter(Boolean).join(' · ') || 'Company contact details not set'}
                  </span>
                </div>
              </div>
              <div className="paper-receipt-heading">
                <h3>RECEIPT</h3>
                <span>OFFICIAL PAYMENT ACKNOWLEDGEMENT</span>
              </div>
            </header>

            <section className="paper-receipt-confirm" aria-label="Payment confirmation">
              <div className="paper-receipt-confirm-main">
                <span className={`paper-receipt-badge paper-receipt-badge-${receiptPresentation.badgeState}`}>
                  {receiptPresentation.badgeState !== 'pending' && <i aria-hidden="true" />}
                  {receiptPresentation.badgeState === 'paid'
                    ? 'PAID IN FULL'
                    : receiptPresentation.badgeState === 'partial'
                      ? 'PAYMENT RECEIVED · PARTIAL'
                      : 'PENDING PAYMENT'}
                </span>
                <div className="paper-receipt-meta-grid">
                  <div><small>RECEIPT NO.</small><strong>{current.number || 'Assigned on save'}</strong></div>
                  <div><small>RECEIPT DATE</small><strong>{dateLabel(current.date)}</strong></div>
                  <div><small>RELATED INVOICE</small><strong>{receiptPresentation.relatedInvoiceNumber}</strong></div>
                </div>
                <p className="paper-receipt-subtext">{receiptPresentation.statusSubtext}</p>
              </div>
              <div className="paper-receipt-amount-hero">
                <small>AMOUNT RECEIVED</small>
                <strong>{money(receiptPresentation.amountReceived)}</strong>
                <span>
                  {receiptPresentation.outstandingBalance === 0 && receiptPresentation.badgeState !== 'pending'
                    ? `Settled · Balance ${money(0)}`
                    : receiptPresentation.outstandingBalance !== null && receiptPresentation.outstandingBalance > 0
                      ? `Remaining Balance: ${money(receiptPresentation.outstandingBalance)}`
                      : receiptPresentation.paymentStatusLabel}
                </span>
              </div>
            </section>

            <div className="paper-receipt-info-grid">
              <section className="paper-receipt-card">
                <h4>RECEIVED FROM</h4>
                <b>{current.customer.company || current.customer.name || 'Customer / Company'}</b>
                {current.customer.name && current.customer.company && <span>{current.customer.name}</span>}
                {current.customer.title && <span>{current.customer.title}</span>}
                {current.customer.attention && <span>Attn: {current.customer.attention}</span>}
                <span>{current.customer.address || 'Customer address'}</span>
                <span>{current.customer.email || 'Customer email'}</span>
                <span>{current.customer.phone || 'Customer phone'}</span>
              </section>
              <section className="paper-receipt-card">
                <h4>PAYMENT DETAILS</h4>
                <dl className="paper-receipt-dl">
                  <div><dt>Description</dt><dd>{receiptPresentation.paymentDescription}</dd></div>
                  <div><dt>Method</dt><dd>{receiptPresentation.paymentMethod}</dd></div>
                  {receiptPresentation.paymentReference && <div><dt>Reference</dt><dd>{receiptPresentation.paymentReference}</dd></div>}
                  <div><dt>Invoice No</dt><dd>{receiptPresentation.relatedInvoiceNumber}</dd></div>
                  <div><dt>Status</dt><dd>{receiptPresentation.paymentStatusLabel}</dd></div>
                </dl>
              </section>
            </div>

            <div className="paper-receipt-items-head">
              <h4>{receiptPresentation.itemsFromRelatedInvoice ? 'INVOICE ITEMS COVERED' : 'PAYMENT ITEMIZATION'}</h4>
              {receiptPresentation.itemsFromRelatedInvoice && receiptPresentation.hasRelatedInvoice && (
                <span>Services billed under {receiptPresentation.relatedInvoiceNumber}</span>
              )}
            </div>
            <table className="paper-receipt-table">
              <thead>
                <tr><th>#</th><th>Service / Item Description</th><th>Qty</th><th>Unit Price</th><th>Amount</th></tr>
              </thead>
              <tbody>
                {loadingItemsDocId && (loadingItemsDocId === current.id || loadingItemsDocId === relatedInvoiceDoc?.id) ? (
                  <tr><td colSpan={5}>Loading service items…</td></tr>
                ) : receiptPresentation.invoiceItems.length ? (
                  receiptPresentation.invoiceItems.map((item, i) => (
                    <tr key={item.id}>
                      <td>{i + 1}</td>
                      <td>{item.description}</td>
                      <td>{item.quantity}</td>
                      <td>{money(item.unitPrice)}</td>
                      <td>{money(item.displayAmount)}</td>
                    </tr>
                  ))
                ) : (
                  <tr><td colSpan={5}>Select an invoice to view covered service items.</td></tr>
                )}
              </tbody>
            </table>

            <div className="paper-receipt-summary-band">
              <section className="paper-receipt-notes">
                <h4>ACKNOWLEDGEMENT &amp; NOTES</h4>
                <p>{receiptPresentation.notes || 'Thank you for your payment.'}</p>
              </section>
              <section className="paper-receipt-summary" aria-label="Payment summary">
                <h4>PAYMENT SUMMARY</h4>
                <div className="paper-receipt-summary-rows">
                  {receiptPresentation.originalInvoiceAmount !== null && (
                    <div className="paper-receipt-sum-row">
                      <span>Original Invoice Amount</span>
                      <strong>{money(receiptPresentation.originalInvoiceAmount)}</strong>
                    </div>
                  )}
                  {receiptPresentation.previousPaymentsAmount > 0 && (
                    <div className="paper-receipt-sum-row">
                      <span>Previous Payments</span>
                      <strong>{money(receiptPresentation.previousPaymentsAmount)}</strong>
                    </div>
                  )}
                  <div className="paper-receipt-sum-row paper-receipt-sum-received">
                    <span>Current Payment Received</span>
                    <strong>{money(receiptPresentation.amountReceived)}</strong>
                  </div>
                  {receiptPresentation.totalPaidToDate !== null && receiptPresentation.originalInvoiceAmount !== null && (
                    <div className="paper-receipt-sum-row">
                      <span>Total Paid to Date</span>
                      <strong>{money(receiptPresentation.totalPaidToDate)}</strong>
                    </div>
                  )}
                  {receiptPresentation.outstandingBalance !== null && (
                    <div className={`paper-receipt-sum-row ${receiptPresentation.outstandingBalance === 0 ? 'paper-receipt-sum-settled' : 'paper-receipt-sum-balance'}`}>
                      <span>{receiptPresentation.outstandingBalance === 0 ? 'Outstanding Balance' : 'Remaining Balance'}</span>
                      <strong>
                        {receiptPresentation.outstandingBalance === 0
                          ? `${money(0)} (Settled)`
                          : money(receiptPresentation.outstandingBalance)}
                      </strong>
                    </div>
                  )}
                </div>
              </section>
            </div>

            <section className="paper-receipt-signoff">
              <div className="paper-receipt-signoff-head">
                <b>SIGNATURE &amp; COMPANY STAMP</b>
                <span>AUTHORIZED PAYMENT SIGN-OFF</span>
              </div>
              <div className="paper-receipt-signoff-body">
                <div className="paper-receipt-sig-col">
                  <div className="paper-receipt-sig-slot">
                    {signatureImage.url ? (
                      <img className="paper-receipt-sig-img" src={signatureImage.url} alt="Authorized signature" referrerPolicy="no-referrer" onError={signatureImage.onError} onLoad={signatureImage.onLoad} />
                    ) : (
                      <span className="signature-placeholder">Authorized signature</span>
                    )}
                  </div>
                  <span className="signature-name-preview">{effectiveSignatureName || 'Authorized representative'}</span>
                  <span className="paper-receipt-sig-date">Date: {dateLabel(current.date)}</span>
                </div>
                <div className="paper-receipt-stamp-col">
                  {stampImage.url ? (
                    <img className="paper-receipt-stamp-img" src={stampImage.url} alt="Official company stamp" referrerPolicy="no-referrer" onError={stampImage.onError} onLoad={stampImage.onLoad} />
                  ) : (
                    <span className="company-stamp-placeholder">Company stamp</span>
                  )}
                </div>
              </div>
            </section>

            <footer className="paper-footer">{documentCompany.businessName} · Official Payment Receipt</footer>
          </article>
        ) : (
          <article className="paper-preview" id="document-preview"><div className={`paper-brand-banner ${current.kind === 'Invoice' || current.kind === 'Quotation' ? 'paper-brand-banner-building' : ''}`}>{(current.kind === 'Invoice' || current.kind === 'Quotation') && <img className="paper-header-building" src={HEADER_BUILDING_SRC} alt="" aria-hidden="true" />}<div className="paper-brand-large" role="img" aria-label="Independence View Loft Tours and Shuttle logo"><img src="/company-logo.jpg" alt="" /></div><div className="paper-company-strip"><strong>{documentCompany.businessName}</strong><span>{documentCompany.phone || 'Telephone not set'}</span><span>{documentCompany.email || 'Email not set'}</span><span>{documentCompany.address || 'Business address not set'}</span></div></div><div className="paper-parties"><div className="bill-to"><strong>BILL TO</strong><b>{current.customer.company || current.customer.name || 'Customer / Company'}</b><span>{current.customer.name && current.customer.company ? current.customer.name : ''}</span><span>{current.customer.address || 'Customer address'}</span><span>{current.customer.email || 'Customer email'}</span><span>{current.customer.phone || 'Customer phone'}</span></div><div className="paper-title-row"><h3>{current.kind.toUpperCase()}</h3><div className="paper-meta"><span><b>{current.kind} No:</b> {current.number || 'Assigned on save'}</span><span><b>Date:</b> {dateLabel(current.date)}</span><span><b>{current.kind === 'Quotation' ? 'Valid Until' : 'Due Date'}:</b> {dateLabel(current.dueDate)}</span></div></div></div><table className="paper-table"><thead><tr><th>#</th><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>{loadingItemsDocId === current.id && !current.itemsLoaded ? <tr><td colSpan={5}>Loading service items…</td></tr> : current.items.map((item, i) => <tr key={item.id}><td>{i + 1}</td><td>{item.description || 'Service description'}</td><td>{item.quantity}</td><td>{money(item.unitPrice)}</td><td>{money(calculateLineDisplayAmount(item))}</td></tr>)}</tbody></table><div className="paper-total"><div><span>Subtotal</span><b>{money(totals.subtotal)}</b></div>{current.vatRegistered && <div><span>VAT ({current.vatRate}%)</span><b>{money(totals.vatTotal)}</b></div>}<div className="paper-grand"><span>Grand Total</span><b>{money(totals.grandTotal)}</b></div>{current.kind === 'Invoice' && <div><span>Amount paid</span><b>{money(currentAmountPaid)}</b></div>}</div><div className="paper-bottom"><section className="paper-bank-details"><b>BANK DETAILS</b><span>Account Name: {documentCompany.accountName || 'Not set'}</span><span>Bank: {documentCompany.bank || 'Not set'}</span><span>Account No: {documentCompany.accountNumber || 'Not set'}</span><span>Branch: {documentCompany.branch || 'Not set'}</span><span>Branch Code: {documentCompany.branchCode || 'Not set'}</span><span>SWIFT: {documentCompany.swift || 'Not set'}</span></section><section className="paper-signature-card"><b>SIGNATURE &amp; COMPANY STAMP</b><div className="signature-stage">{signatureImage.url ? <img className="signature-image" src={signatureImage.url} alt="Authorized signature" referrerPolicy="no-referrer" onError={signatureImage.onError} onLoad={signatureImage.onLoad}/> : <span className="signature-placeholder">Signature image or handwritten signature</span>}{stampImage.url ? <img className="company-stamp-image" src={stampImage.url} alt="Company stamp over the signature" referrerPolicy="no-referrer" onError={stampImage.onError} onLoad={stampImage.onLoad}/> : <span className="company-stamp-placeholder">Company stamp</span>}</div><span className="signature-name-preview">Signature: {effectiveSignatureName || 'Authorized representative'}</span><span>Date: {dateLabel(current.date)}</span></section></div><section className="paper-notes"><b>Notes &amp; Terms</b><span>{current.notes || documentCompany.paymentTerms}</span></section>{current.kind === 'Quotation' && <div className="acceptance-box"><b>Customer acceptance</b><span>I accept this quotation and the terms above.</span><span>Signature: _________________________________ &nbsp; Date: ______________</span></div>}<footer className="paper-footer">Thank you for your business · {documentCompany.businessName}</footer></article>
        )}
        <div className="preview-actions">{current.kind !== 'Receipt' && <><button className="primary-action" onClick={() => saveDoc(false)} disabled={saving || currentLocked}><FileText size={15}/> Save Draft</button><button className="gold-action" onClick={() => saveDoc(true)} disabled={saving || currentLocked}><Check size={15}/> Save &amp; Issue</button></>}<button className="action-outline" onClick={downloadPdf}><Download size={15}/> PDF</button><button className="action-outline print-action" onClick={() => window.print()}><Printer size={15}/> Print</button><button className="action-outline share-action" onClick={sharePdf}><Share2 size={15}/> Share</button><button className="action-outline" onClick={clearForm}><Trash2 size={15}/> Clear</button>{isActiveAdmin && existingSavedDoc && <button className="action-outline delete-doc-action" onClick={() => openDeleteDialog(existingSavedDoc)} disabled={saving || deleting} title={`Permanently delete ${existingSavedDoc.kind.toLowerCase()} ${existingSavedDoc.number || ''}`}><Trash2 size={15}/> Delete</button>}</div>
      </section>
    </section>
    {notice && <div className="toast-message" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notification"><X size={15}/></button></div>}
    {showServices && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) { setShowServices(false); setServiceDraft(null) } }}><section className="modal-card settings-modal" role="dialog" aria-modal="true" aria-labelledby="services-title"><div className="modal-header"><div><h2 id="services-title">Service Catalogue</h2><p>Manage service names, categories, default prices and VAT treatment.</p></div><button className="icon-button" onClick={() => { setShowServices(false); setServiceDraft(null) }} aria-label="Close services"><X/></button></div><div className="settings-scroll">{serviceDraft && <div className="service-edit-form"><h3>{serviceDraft.id ? 'Edit service' : 'Add service'}</h3><div className="form-grid"><Field label="Service name" value={serviceDraft.name} onChange={value => setServiceDraft(draft => draft ? { ...draft, name: value } : draft)}/><Field label="Category" value={serviceDraft.category} onChange={value => setServiceDraft(draft => draft ? { ...draft, category: value } : draft)}/><Field label="Description" value={serviceDraft.description} onChange={value => setServiceDraft(draft => draft ? { ...draft, description: value } : draft)}/><Field label="Default price (N$)" type="number" value={serviceDraft.defaultPrice} onChange={value => setServiceDraft(draft => draft ? { ...draft, defaultPrice: parseNonNegativeInput(value) } : draft)}/><label className="field"><span>VAT treatment</span><select value={serviceDraft.vatTreatment} onChange={event => setServiceDraft(draft => draft ? { ...draft, vatTreatment: event.target.value === 'exempt' ? 'exempt' : 'taxable' } : draft)}><option value="taxable">Taxable</option><option value="exempt">Exempt</option></select></label></div><div className="service-form-actions"><button className="action-outline" onClick={() => setServiceDraft(null)}>Cancel</button><button className="primary-action" onClick={commitService} disabled={saving}>Save Service</button></div></div>}<div className="service-admin-list">{cloud.servicesLoading ? <p>Loading services…</p> : services.map(service => <div key={service.id} className="service-admin-row"><span><b>{service.name}</b><small>{service.category} · {money(service.defaultPrice)} · {service.vatTreatment}</small></span><button className="outline-gold" onClick={() => setServiceDraft(service)}>Edit</button><button className="action-outline" onClick={() => void toggleService(service)} disabled={saving}>{service.active ? 'Deactivate' : 'Activate'}</button></div>)}</div></div><div className="modal-footer"><button className="outline-gold" onClick={() => setServiceDraft({ id: '', name: '', category: 'Other Services', description: '', defaultPrice: 0, vatTreatment: 'taxable', active: true })}><Plus size={15}/> Add Service</button><button className="primary-action" onClick={() => { setShowServices(false); setServiceDraft(null) }}>Done</button></div></section></div>}
    {showSettings && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowSettings(false) }}><section className="modal-card settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title"><div className="modal-header"><div><h2 id="settings-title">Company Settings</h2><p>These details appear on newly created documents.</p></div><button className="icon-button" onClick={() => setShowSettings(false)} aria-label="Close settings"><X/></button></div><div className="settings-scroll"><h3>Company information</h3><div className="form-grid"><SettingField label="Business name" field="businessName" settings={settings} setSettings={setSettings}/><SettingField label="Trading name" field="tradingName" settings={settings} setSettings={setSettings}/><SettingField label="Physical address" field="address" settings={settings} setSettings={setSettings}/><SettingField label="Postal address" field="postalAddress" settings={settings} setSettings={setSettings}/><SettingField label="Telephone" field="phone" settings={settings} setSettings={setSettings}/><SettingField label="Email" field="email" settings={settings} setSettings={setSettings}/><SettingField label="Website" field="website" settings={settings} setSettings={setSettings}/><SettingField label="Registration number" field="registration" settings={settings} setSettings={setSettings}/><SettingField label="VAT number" field="vatNumber" settings={settings} setSettings={setSettings}/></div><Field label="Company stamp image link (Dropbox, URL, or /company-stamp.png)" type="url" value={settings.stampStoragePath} onChange={value => setSettings({ ...settings, stampStoragePath: value })} placeholder="/company-stamp.png or https://www.dropbox.com/..." disabled={saving}/>{settingsStampImage.url && <div className="stamp-settings-preview"><img src={settingsStampImage.url} alt="Current company stamp" referrerPolicy="no-referrer" onError={settingsStampImage.onError} onLoad={settingsStampImage.onLoad}/><button className="action-outline" onClick={removeCompanyStamp} disabled={saving}>Remove stamp</button></div>}{settingsStampImage.usedFallback && <p className="storage-warning" role="status">The stamp link could not be loaded. The default stamp is shown as a fallback.</p>}{settingsStampImage.error && !settingsStampImage.usedFallback && <p className="storage-warning" role="status">{settingsStampImage.error}</p>}<h3>Signature</h3><div className="form-grid"><Field label="Signatory name" value={settings.signatureName} onChange={value => setSettings({ ...settings, signatureName: value })} placeholder="Authorized representative" disabled={saving}/><Field label="Signature image link (Dropbox or URL)" type="url" value={settings.signatureStoragePath} onChange={value => setSettings({ ...settings, signatureStoragePath: value })} placeholder="https://www.dropbox.com/..." disabled={saving}/></div>{settingsSignatureImage.url && <div className="stamp-settings-preview"><img src={settingsSignatureImage.url} alt="Current signature" referrerPolicy="no-referrer" onError={settingsSignatureImage.onError} onLoad={settingsSignatureImage.onLoad}/><button className="action-outline" onClick={removeCompanySignature} disabled={saving}>Remove signature</button></div>}{settingsSignatureImage.error && settings.signatureStoragePath.trim() && <p className="storage-warning" role="status">{settingsSignatureImage.error}</p>}<h3>Banking information</h3><div className="form-grid"><SettingField label="Account name" field="accountName" settings={settings} setSettings={setSettings}/><SettingField label="Bank" field="bank" settings={settings} setSettings={setSettings}/><SettingField label="Account number" field="accountNumber" settings={settings} setSettings={setSettings}/><SettingField label="Branch" field="branch" settings={settings} setSettings={setSettings}/><SettingField label="Branch code" field="branchCode" settings={settings} setSettings={setSettings}/><SettingField label="SWIFT code" field="swift" settings={settings} setSettings={setSettings}/></div><h3>Tax &amp; payment terms</h3><label className="toggle-row" htmlFor="vat-registered"><input id="vat-registered" type="checkbox" checked={settings.vatRegistered} onChange={event => setSettings({ ...settings, vatRegistered: event.target.checked })}/> VAT registered</label><div className="form-grid"><Field label="VAT rate (%)" type="number" value={settings.vatRate} onChange={value => setSettings({ ...settings, vatRate: Math.min(100, parseNonNegativeInput(value)) })}/><label className="field"><span>Pricing method</span><select value={settings.vatInclusive ? 'inclusive' : 'exclusive'} onChange={event => setSettings({ ...settings, vatInclusive: event.target.value === 'inclusive' })}><option value="exclusive">VAT exclusive</option><option value="inclusive">VAT inclusive</option></select></label><Field label="Default payment terms" value={settings.paymentTerms} onChange={value => setSettings({ ...settings, paymentTerms: value })}/></div><h3>Document numbering</h3><div className="form-grid"><SettingField label="Invoice prefix" field="invoicePrefix" settings={settings} setSettings={setSettings}/><SettingField label="Quotation prefix" field="quotationPrefix" settings={settings} setSettings={setSettings}/><SettingField label="Receipt prefix" field="receiptPrefix" settings={settings} setSettings={setSettings}/><Field label="Invoice starting sequence" type="number" value={settings.invoiceSequence} onChange={value => setSettings({ ...settings, invoiceSequence: Math.max(1, parseNonNegativeInput(value)) })}/><Field label="Quotation starting sequence" type="number" value={settings.quotationSequence} onChange={value => setSettings({ ...settings, quotationSequence: Math.max(1, parseNonNegativeInput(value)) })}/><Field label="Receipt starting sequence" type="number" value={settings.receiptSequence} onChange={value => setSettings({ ...settings, receiptSequence: Math.max(1, parseNonNegativeInput(value)) })}/></div></div><div className="modal-footer"><button className="primary-action" onClick={commitSettings} disabled={saving}>Save Settings</button></div></section></div>}
    {showCustomers && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowCustomers(false) }}><section className="modal-card customer-modal" role="dialog" aria-modal="true" aria-labelledby="customers-title"><div className="modal-header"><div><h2 id="customers-title">Customer Directory</h2><p>{cloud.customersLoading ? 'Loading customers…' : `${customers.length} saved customers`}</p></div><button className="icon-button" onClick={() => setShowCustomers(false)} aria-label="Close directory"><X/></button></div><label className="search-box customer-directory-search"><Search size={16}/><input aria-label="Search customers" value={customerSearch} onChange={event => setCustomerSearch(event.target.value)} placeholder="Search customers by name, company or email…" /></label><div className="customer-directory-list">{cloud.customersLoading ? <p>Loading customers…</p> : matchingCustomers.length ? matchingCustomers.map(customer => { const summary = getCustomerFinancialSummary(customerSummaries, customer); const docCount = summary.docCount; const invoicedCents = summary.invoicedCents; const receivedCents = summary.receivedCents; const outstandingCents = summary.outstandingCents; return <button key={customer.id} onClick={() => { if (!customerFieldsLocked) updateCurrent({ customer }); setShowCustomers(false) }} disabled={customerFieldsLocked}><span className="customer-initial">{customer.name.slice(0, 1).toUpperCase()}</span><span><b>{customer.name}</b><small>{customer.company || 'Individual customer'} · {customer.email || 'No email'} · {docCount} documents</small><small>Invoiced {formatCentsNAD(invoicedCents)} · Received {formatCentsNAD(receivedCents)} · Balance {formatCentsNAD(outstandingCents)}</small></span><ChevronDown size={15}/></button> }) : <p>No customers match this search. Add a customer from the document form.</p>}</div><div className="modal-footer"><button className="primary-action" onClick={() => setShowCustomers(false)}>Done</button></div></section></div>}
    {showPayment && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowPayment(false) }}><section className="modal-card payment-modal" role="dialog" aria-modal="true" aria-labelledby="payment-title"><div className="modal-header"><div><h2 id="payment-title">Record Payment</h2><p>Record an actual payment to create a linked receipt.</p></div><button className="icon-button" onClick={() => setShowPayment(false)} aria-label="Close payment"><X/></button></div><div className="form-grid"><Field label="Amount received (N$)" type="number" value={paymentAmount} onChange={setPaymentAmount}/><label className="field"><span>Payment method</span><select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}><option>Cash</option><option>Bank Transfer</option><option>Card</option></select></label></div><div className="modal-footer"><button className="action-outline" onClick={() => setShowPayment(false)}>Cancel</button><button className="primary-action" onClick={createReceipt} disabled={saving}><ReceiptText size={15}/> Save Payment &amp; Receipt</button></div></section></div>}
    {deleteTarget && deletionImpact && isActiveAdmin && (
      <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) closeDeleteDialog() }}>
        <section className="modal-card delete-modal" role="dialog" aria-modal="true" aria-labelledby="delete-doc-title">
          <div className="modal-header">
            <div>
              <h2 id="delete-doc-title">Permanently Delete {deleteTarget.kind}</h2>
              <p>Administrator authorization is required to permanently remove saved business records.</p>
            </div>
            <button className="icon-button" onClick={closeDeleteDialog} disabled={deleting} aria-label="Close delete confirmation">
              <X />
            </button>
          </div>
          <form onSubmit={confirmPermanentDelete} className="delete-modal-form">
            <div className="delete-warning-box" role="alert">
              <AlertTriangle size={18} />
              <div>
                <strong>This action is permanent and cannot be undone.</strong>
                <span>The selected document and its associated records will be permanently removed.</span>
              </div>
            </div>

            <div className="delete-meta-card">
              <div><span>Document Type</span><strong>{deletionImpact.target.kind}</strong></div>
              <div><span>Document Number</span><strong>{deletionImpact.target.number || 'Draft'}</strong></div>
              <div><span>Customer</span><strong>{deletionImpact.target.customerCompany || deletionImpact.target.customerName || '—'}</strong></div>
              <div><span>Amount</span><strong>{money(deletionImpact.target.grandTotal)}</strong></div>
            </div>

            {deletionImpact.warnings.length > 0 && (
              <div className="delete-impact-list">
                <b>Impact summary</b>
                {deletionImpact.warnings.map((warning, idx) => (
                  <p key={idx}>{warning}</p>
                ))}
                {deletionImpact.linkedReceipts.length > 0 && (
                  <ul>
                    {deletionImpact.linkedReceipts.map(r => (
                      <li key={r.id}>Receipt {r.number} ({money(r.amount)}) — will be permanently deleted</li>
                    ))}
                  </ul>
                )}
                {deletionImpact.affectedInvoice && (
                  <p className="delete-recalc-line">
                    Invoice {deletionImpact.affectedInvoice.number}: Paid {money(deletionImpact.affectedInvoice.previousPaid)} → {money(deletionImpact.affectedInvoice.nextPaid)} · Remaining balance {money(deletionImpact.affectedInvoice.nextOutstanding)} ({deletionImpact.affectedInvoice.nextStatus})
                  </p>
                )}
              </div>
            )}

            <label className="delete-confirm-check">
              <input
                type="checkbox"
                checked={deleteConfirmed}
                disabled={deleting}
                onChange={event => {
                  setDeleteConfirmed(event.target.checked)
                  if (deleteError) setDeleteError('')
                }}
              />
              <span>I understand that deleting <b>{deletionImpact.target.kind} {deletionImpact.target.number || 'Draft'}</b> is permanent and cannot be reversed.</span>
            </label>

            <label className="field">
              <span><Lock size={12} className="delete-lock-icon" />Deletion password <b className="required">*</b></span>
              <input
                type="password"
                autoComplete="off"
                placeholder="Enter deletion password"
                value={deletePassword}
                disabled={deleting}
                onChange={event => {
                  setDeletePassword(event.target.value)
                  if (deleteError) setDeleteError('')
                }}
              />
            </label>

            {deleteError && <p className="delete-error-banner" role="alert">{deleteError}</p>}

            <div className="modal-footer">
              <button type="button" className="action-outline" onClick={closeDeleteDialog} disabled={deleting}>Cancel</button>
              <button
                type="submit"
                className="danger-action"
                disabled={deleting || !deleteConfirmed || !deletePassword}
              >
                <Trash2 size={15} /> {deleting ? 'Deleting…' : 'Delete Permanently'}
              </button>
            </div>
          </form>
        </section>
      </div>
    )}
  </main>
}

const StatCard = memo(function StatCard({ icon, title, count, label, value, foot, gold = false }: { icon?: React.ReactNode; title: string; count?: number; label?: string; value: string; foot?: React.ReactNode; gold?: boolean }) {
  return <article className={`stat-card ${gold ? 'stat-gold' : ''} ${count === undefined ? 'stat-total' : ''}`}><div className="stat-icon">{icon || <Coins size={24}/>}</div><div className="stat-primary"><h2>{title}</h2>{count !== undefined && <strong>{count}</strong>}</div><div className="stat-secondary">{count === undefined ? <span>{title}</span> : label && <span>{label}</span>}<strong>{value}</strong>{foot && <small>{foot}</small>}</div></article>
})
const SettingField = memo(function SettingField({ label, field, settings, setSettings }: { label: string; field: keyof SettingsData; settings: SettingsData; setSettings: (value: SettingsData) => void }) {
  return <Field label={label} value={String(settings[field] ?? '')} onChange={value => setSettings({ ...settings, [field]: field === 'vatRate' ? Number(value) : value })}/>
})
