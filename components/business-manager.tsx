'use client'

import { useEffect, useMemo, useState } from 'react'
import { jsPDF } from 'jspdf'
import { signOut } from 'firebase/auth'
import { useBusinessData, findDuplicateCustomer, recordPayment, saveCompanySettings, saveCustomer as persistCustomer, saveDocument as persistDocument, saveService as persistService, setServiceActive, updateQuotationStatus, useImageLink } from '@/lib/business-data'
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
  validateReceiptCustomerLinkage,
} from '@/lib/receipt-customer'
import {
  CalendarDays, Check, ChevronDown, Clock3, Coins, Download, FileCheck2, FilePlus2,
  FileText, History, Landmark, Mail, MapPin, Menu, MoreHorizontal, Plus, Printer,
  ReceiptText, Search, Settings, Share2, Trash2, Users, X,
} from 'lucide-react'

export type DocKind = 'Invoice' | 'Quotation' | 'Receipt'
export type DocStatus = 'Draft' | 'Issued' | 'Paid' | 'Partially paid' | 'Unpaid' | 'Overdue' | 'Cancelled' | 'Void' | 'Accepted' | 'Rejected' | 'Expired'
export type Customer = { id: string; name: string; company: string; phone: string; email: string; address: string; attention: string; title?: string }
export type Item = { id: string; description: string; quantity: number; unitPrice: number; discount: number; vat: boolean; category?: string }
export type BusinessDoc = { id: string; kind: DocKind; number: string; date: string; dueDate: string; customer: Customer; items: Item[]; notes: string; status: DocStatus; amountPaid: number; reference: string; paymentMethod?: string; relatedInvoice?: string; paymentId?: string; originalQuotationId?: string; companySnapshot?: Partial<SettingsData>; signatureName?: string; signatureStoragePath?: string; vatRegistered: boolean; vatRate: number; vatInclusive: boolean; financialSnapshot?: FinancialSnapshot }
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
  ctx.drawImage(logo, 0, 0, canvas.width, Math.round(logoHeightMm * pxPerMm))
  ctx.restore()
  return canvas.toDataURL('image/jpeg', 0.94)
}
const parseNonNegativeInput = (raw: string) => {
  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

function BrandLogo({ small = false }: { small?: boolean }) {
  return <div className={`brand-crop ${small ? 'brand-crop-small' : ''}`} role="img" aria-label="Independence View Loft Tours and Shuttle logo"><img src="/company-logo.jpg" alt="" /></div>
}
function StatusPill({ status }: { status: DocStatus }) {
  return <span className={`status-pill status-${status.toLowerCase().replaceAll(' ', '-')}`}>{status}</span>
}
function Field({ label, value, onChange, placeholder = '', type = 'text', required = false, readOnly = false, disabled = false }: { label: string; value: string | number; onChange: (value: string) => void; placeholder?: string; type?: string; required?: boolean; readOnly?: boolean; disabled?: boolean }) {
  return <label className="field"><span>{label}{required && <b className="required"> *</b>}</span><input type={type} value={value} placeholder={placeholder} readOnly={readOnly} disabled={disabled} onChange={event => onChange(event.target.value)} /></label>
}

export function BusinessManager() {
  const { db, auth, user } = useRequiredFirebaseServices()
  const cloud = useBusinessData()
  const [docs, setDocs] = useState<BusinessDoc[]>([])
  const [payments, setPayments] = useState<PaymentRecord[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [services, setServices] = useState<ServiceRecord[]>([])
  const [settings, setSettings] = useState<SettingsData>(defaultSettings)
  const [current, setCurrent] = useState<BusinessDoc>(() => ({ id: crypto.randomUUID(), kind: 'Invoice', number: '', date: getLocalDateString(), dueDate: '', customer: emptyCustomer, items: [newItem()], notes: '', status: 'Draft', amountPaid: 0, reference: '', vatRegistered: false, vatRate: 15, vatInclusive: false }))
  const [saving, setSaving] = useState(false)
  const [serviceDraft, setServiceDraft] = useState<ServiceRecord | null>(null)
  const [showServices, setShowServices] = useState(false)
  const [customerSearch, setCustomerSearch] = useState('')
  const [search, setSearch] = useState('')
  const [kindFilter, setKindFilter] = useState('All types')
  const [statusFilter, setStatusFilter] = useState('All status')
  const [dateFilter, setDateFilter] = useState('')
  const [showSettings, setShowSettings] = useState(false)
  const [showCustomers, setShowCustomers] = useState(false)
  const [notice, setNotice] = useState('')
  const [mobilePreview, setMobilePreview] = useState(false)
  const [customerSelect, setCustomerSelect] = useState(false)
  const [showPayment, setShowPayment] = useState(false)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer')

  useEffect(() => {
    if (!cloud.data) return
    setDocs(cloud.data.docs)
    setPayments(cloud.data.payments)
    setCustomers(cloud.data.customers)
    setServices(cloud.data.services)
    if (cloud.data.settings) {
      setSettings(cloud.data.settings)
      setCurrent(value => !value.number && value.status === 'Draft' && !value.originalQuotationId ? { ...value, vatRegistered: cloud.data!.settings!.vatRegistered, vatRate: cloud.data!.settings!.vatRate, vatInclusive: cloud.data!.settings!.vatInclusive } : value)
    }
  }, [cloud.data])
  useEffect(() => {
    if (current.status === 'Draft') return
    const latest = cloud.data?.docs.find(doc => doc.id === current.id)
    if (latest) setCurrent(latest)
  }, [cloud.data, current.id, current.status])

  const todayDate = getLocalDateString()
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

  const history = useMemo(() => docs.filter(doc => {
    const rec = reconciliation.byId.get(doc.id)
    const computedStatus = rec?.status ?? doc.status
    const text = `${doc.number} ${doc.customer.name} ${doc.customer.company}`.toLowerCase()
    return text.includes(search.toLowerCase()) && (kindFilter === 'All types' || doc.kind === kindFilter) && (statusFilter === 'All status' || computedStatus === statusFilter) && (!dateFilter || doc.date === dateFilter)
  }).sort((a, b) => b.date.localeCompare(a.date)), [docs, reconciliation.byId, search, kindFilter, statusFilter, dateFilter])
  const matchingCustomers = useMemo(() => customers.filter(customer => `${customer.name} ${customer.company} ${customer.email}`.toLowerCase().includes(customerSearch.toLowerCase())), [customers, customerSearch])
  const currentLocked = (current.kind === 'Receipt' && current.status !== 'Draft') || docs.some(doc => doc.id === current.id && doc.status !== 'Draft')
  const customerFieldsLocked = isReceiptCustomerReadOnly(current, currentLocked)
  const documentCompany = { ...settings, ...(current.companySnapshot ?? {}) }
  const relatedInvoiceLabel = docs.find(doc => doc.id === current.relatedInvoice)?.number || current.relatedInvoice || '—'
  const effectiveSignatureName = current.signatureName || documentCompany.signatureName || ''
  const effectiveSignaturePath = current.signatureStoragePath || documentCompany.signatureStoragePath || ''
  const signatureImage = useImageLink(effectiveSignaturePath)
  const stampImage = useImageLink(documentCompany.stampStoragePath, '/company-stamp.png')
  const settingsStampImage = useImageLink(settings.stampStoragePath, '/company-stamp.png')
  const settingsSignatureImage = useImageLink(settings.signatureStoragePath)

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
    if (kind === 'Receipt') setCustomerSelect(false)
    setCurrent(value => ({ ...value, id: crypto.randomUUID(), kind, number: '', status: 'Draft', amountPaid: 0, relatedInvoice: '', customer: kind === 'Receipt' ? cloneCustomerSnapshot(emptyCustomer) : value.customer, paymentId: undefined, signatureName: '', signatureStoragePath: undefined, companySnapshot: undefined, financialSnapshot: undefined, originalQuotationId: undefined, vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive, items: value.items.length ? value.items : [newItem()] }))
  }
  function updateItem(id: string, patch: Partial<Item>) { updateCurrent({ items: current.items.map(item => item.id === id ? { ...item, ...patch } : item) }) }
  async function saveDoc(issue: boolean) {
    if (current.kind === 'Receipt') { setNotice('Receipts can only be created after recording an invoice payment.'); return }
    if (docs.some(doc => doc.id === current.id && doc.status !== 'Draft')) { setNotice('Issued records are preserved. Start a new document to make changes.'); return }
    if (!current.customer.name.trim()) { setNotice('Add a customer name before saving.'); return }
    if (current.items.every(item => !item.description.trim())) { setNotice('Add at least one service before saving.'); return }
    setSaving(true)
    try {
      const saved = await persistDocument(db, current, settings, user.uid, issue)
      setCurrent(saved)
      setDocs(previous => previous.some(doc => doc.id === saved.id) ? previous.map(doc => doc.id === saved.id ? saved : doc) : [saved, ...previous])
      await cloud.mutate()
      setNotice(issue ? `${saved.kind} ${saved.number} issued and saved to Firestore.` : `Draft ${saved.number} saved to Firestore.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save this document to Firestore.')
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
      setCustomers(previous => previous.some(item => item.id === saved.id) ? previous.map(item => item.id === saved.id ? saved : item) : [saved, ...previous])
      updateCurrent({ customer: saved })
      await cloud.mutate()
      setNotice(`${saved.name} saved to the Firestore customer directory.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save the customer.')
    } finally { setSaving(false) }
  }
  function openPaymentModal() {
    const invoice = docs.find(doc => doc.id === current.relatedInvoice)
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
      setNotice(error instanceof Error ? error.message : 'Select an eligible invoice before recording a payment.')
    }
  }
  async function createReceipt() {
    if (saving) return
    const amount = Number(paymentAmount)
    if (!current.relatedInvoice) { setNotice('Select the invoice this payment is for.'); return }
    const invoice = docs.find(doc => doc.id === current.relatedInvoice)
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
      setNotice(error instanceof Error ? error.message : 'Enter a valid payment amount.')
      return
    }
    setSaving(true)
    try {
      const receipt = await recordPayment(db, { invoiceId: invoice.id, receiptId: current.id, amount, method: paymentMethod, reference: current.reference, date: getLocalDateString(), description: current.notes || `Payment for ${invoice.number}`, signatureName: effectiveSignatureName, signatureStoragePath: effectiveSignaturePath, expectedCustomer: current.customer }, settings, user.uid)
      setCurrent(receipt); setShowPayment(false); setPaymentAmount('')
      await cloud.mutate()
      setNotice(`Receipt ${receipt.number} and payment saved to Firestore.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not record this payment.')
    } finally { setSaving(false) }
  }
  async function markQuoteAccepted() {
    if (!docs.some(doc => doc.id === current.id)) { setNotice('Save and issue the quotation before accepting it.'); return }
    setSaving(true)
    try {
      await updateQuotationStatus(db, current.id, 'Accepted', user.uid)
      const accepted = { ...current, status: 'Accepted' as const }
      setCurrent(accepted)
      setDocs(previous => previous.map(doc => doc.id === accepted.id ? accepted : doc))
      await cloud.mutate()
      setNotice(`Quotation ${current.number} marked accepted in Firestore.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update quotation status.')
    } finally { setSaving(false) }
  }
  function convertQuote() {
    if (current.kind !== 'Quotation' || current.status !== 'Accepted') { setNotice('Mark this quotation as Accepted before converting it.'); return }
    const existingInvoice = findExistingConvertedInvoice(current.id, docs)
    if (existingInvoice) {
      setNotice(`Quotation ${current.number} has already been converted to invoice ${existingInvoice.number}.`)
      return
    }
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
      items: current.items.map(item => ({ ...item, id: crypto.randomUUID() })),
      vatRegistered: current.vatRegistered,
      vatRate: current.vatRate,
      vatInclusive: current.vatInclusive,
    })
    setNotice('Quotation copied to a new invoice draft. The original quotation is preserved.')
  }
  function clearForm() {
    const kind = current.kind
    setCustomerSelect(false)
    setCurrent({ id: crypto.randomUUID(), kind, number: '', date: getLocalDateString(), dueDate: '', relatedInvoice: '', customer: cloneCustomerSnapshot(emptyCustomer), items: [newItem()], notes: '', status: 'Draft', amountPaid: 0, reference: '', signatureName: '', signatureStoragePath: undefined, vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive })
    setNotice('Started a new document. Firestore assigns its number when saved.')
  }
  async function commitSettings() {
    setSaving(true)
    try {
      await saveCompanySettings(db, settings, user.uid)
      if (!current.number && !current.originalQuotationId) updateCurrent({ vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive })
      if (current.status === 'Draft') updateCurrent({ signatureName: settings.signatureName, signatureStoragePath: settings.signatureStoragePath, ...(current.companySnapshot ? { companySnapshot: { ...current.companySnapshot, stampStoragePath: settings.stampStoragePath, signatureName: settings.signatureName, signatureStoragePath: settings.signatureStoragePath } } : {}) })
      await cloud.mutate()
      setShowSettings(false)
      setNotice('Company settings saved to Firestore.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save company settings.')
    } finally { setSaving(false) }
  }
  async function commitService() {
    if (!serviceDraft?.name.trim() || !serviceDraft.category.trim()) { setNotice('Enter a service name and category.'); return }
    setSaving(true)
    try {
      const saved = await persistService(db, serviceDraft, user.uid)
      setServices(previous => previous.some(item => item.id === saved.id) ? previous.map(item => item.id === saved.id ? saved : item) : [saved, ...previous])
      await cloud.mutate()
      setServiceDraft(null)
      setNotice(`${saved.name} saved to the Firestore service catalogue.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not save this service.')
    } finally { setSaving(false) }
  }
  async function toggleService(service: ServiceRecord) {
    setSaving(true)
    try {
      await setServiceActive(db, service.id, !service.active, user.uid)
      setServices(previous => previous.map(item => item.id === service.id ? { ...item, active: !item.active } : item))
      await cloud.mutate()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update this service.')
    } finally { setSaving(false) }
  }
  async function removeCompanyStamp() {
    const nextSettings = { ...settings, stampStoragePath: '' }
    setSaving(true)
    try {
      await saveCompanySettings(db, nextSettings, user.uid)
      setSettings(nextSettings)
      if (current.status === 'Draft' && current.companySnapshot) updateCurrent({ companySnapshot: { ...current.companySnapshot, stampStoragePath: '' } })
      await cloud.mutate()
      setNotice('Company stamp removed from new documents. Historical documents keep their snapshot.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update the company stamp.')
    } finally { setSaving(false) }
  }
  async function removeCompanySignature() {
    const nextSettings = { ...settings, signatureStoragePath: '' }
    setSaving(true)
    try {
      await saveCompanySettings(db, nextSettings, user.uid)
      setSettings(nextSettings)
      if (current.status === 'Draft') updateCurrent({ signatureStoragePath: '', ...(current.companySnapshot ? { companySnapshot: { ...current.companySnapshot, signatureStoragePath: '' } } : {}) })
      await cloud.mutate()
      setNotice('Company signature removed from new documents. Historical documents keep their snapshot.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update the company signature.')
    } finally { setSaving(false) }
  }
  async function downloadPdf() {
    if (!current.number) { setNotice('Save the document first so Firestore can assign its permanent number before PDF export.'); return }

    const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
    const navy = '#102A4C', gold = '#D49A19'
    const includeHeaderBuilding = current.kind === 'Invoice' || current.kind === 'Quotation'
    const [pdfSignature, pdfStamp] = await Promise.all([preparePdfImage(signatureImage.url).catch(() => null), preparePdfImage(stampImage.url).catch(() => null)])
    pdf.setFillColor(navy); pdf.rect(0, 0, 210, 7, 'F')
    try {
      const logo = new Image()
      logo.src = '/company-logo.jpg'
      await logo.decode()
      let renderedWithBuilding = false
      if (includeHeaderBuilding) {
        try {
          const building = new Image()
          building.src = HEADER_BUILDING_SRC
          await building.decode()
          const headerComposite = buildPdfHeaderWithBuilding(logo, building, 180, 91, 77)
          if (headerComposite) {
            pdf.addImage(headerComposite, 'JPEG', 15, 10, 180, 91)
            renderedWithBuilding = true
          }
        } catch { /* Fall back to the plain logo if the optional header background cannot be decoded. */ }
      }
      if (!renderedWithBuilding) pdf.addImage(logo, 'JPEG', 15, 10, 180, 77)
    } catch { /* Continue with the document if the optional logo asset cannot be decoded. */ }
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(includeHeaderBuilding ? 45 : 70)
    pdf.text([documentCompany.phone, documentCompany.email, documentCompany.address, documentCompany.registration ? `Registration: ${documentCompany.registration}` : '', documentCompany.vatRegistered && documentCompany.vatNumber ? `VAT No: ${documentCompany.vatNumber}` : ''].filter(Boolean).join('  |  '), 15, 93, { maxWidth: 180 })
    pdf.setDrawColor(gold); pdf.setLineWidth(.8); pdf.line(15, 101, 195, 101)
    pdf.setFillColor(247, 247, 245); pdf.setDrawColor(220); pdf.roundedRect(15, 108, 86, 30, 2, 2, 'FD'); pdf.roundedRect(109, 108, 86, 30, 2, 2, 'FD')
    pdf.setTextColor(navy); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.text('BILL TO', 20, 114)
    pdf.setTextColor(35); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8)
    pdf.text(getBillToLinesForPdf(current.customer, current.kind), 20, 120, { maxWidth: 76 })
    pdf.setTextColor(navy); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.text(`${current.kind.toUpperCase()} DETAILS`, 114, 114)
    pdf.setTextColor(35); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8)
    pdf.text(`${current.kind} No:`, 114, 121); pdf.setFont('helvetica', 'bold'); pdf.text(current.number, 153, 121)
    pdf.setFont('helvetica', 'normal'); pdf.text(`Date: ${dateLabel(current.date)}`, 114, 128)
    pdf.text(`${current.kind === 'Quotation' ? 'Valid Until' : current.kind === 'Invoice' ? 'Due Date' : 'Invoice'}: ${current.kind === 'Receipt' ? relatedInvoiceLabel : dateLabel(current.dueDate)}`, 114, 135)
    let y = 146
    pdf.setFillColor(navy); pdf.rect(15, y, 180, 10, 'F'); pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.text('ITEM', 19, y + 7); pdf.text('DESCRIPTION', 34, y + 7); pdf.text('QTY', 123, y + 7); pdf.text('UNIT PRICE', 145, y + 7); pdf.text('NET PRICE', 177, y + 7)
    y += 10; pdf.setTextColor(35); pdf.setFont('helvetica', 'normal')
    current.items.filter(item => item.description.trim()).forEach((item, index) => { if (y > 245) { pdf.addPage(); y = 20 }; pdf.text(String(index + 1), 19, y + 7); pdf.text(item.description.slice(0, 42), 34, y + 7); pdf.text(String(item.quantity), 123, y + 7); pdf.text(money(item.unitPrice), 145, y + 7); pdf.text(money(calculateLineDisplayAmount(item)), 177, y + 7); pdf.setDrawColor(220); pdf.line(15, y + 10, 195, y + 10); y += 12 })
    y += 8; pdf.setFont('helvetica', 'bold'); pdf.setTextColor(70); pdf.setFontSize(9); pdf.text(`SUB TOTAL: ${money(totals.subtotal)}`, 195, y, { align: 'right' }); y += 7
    if (current.vatRegistered) { pdf.text(`VAT (${current.vatRate}%): ${money(totals.vatTotal)}`, 195, y, { align: 'right' }); y += 7 }
    pdf.setFillColor(navy); pdf.roundedRect(122, y, 73, 12, 2, 2, 'F'); pdf.setTextColor(255); pdf.setFontSize(11); pdf.text(`GRAND TOTAL: ${money(totals.grandTotal)}`, 158, y + 8, { align: 'center' }); y += 18
    if (current.kind === 'Invoice') {
      pdf.setTextColor(70); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8)
      pdf.text(`Amount paid: ${money(currentAmountPaid)}`, 195, y, { align: 'right' }); y += 5
      pdf.text(`Balance due: ${money(currentBalanceDue)}`, 195, y, { align: 'right' }); y += 7
    }
    let detailsY = y + 2
    if (detailsY > 220) { pdf.addPage(); detailsY = 28 }
    pdf.setDrawColor(215); pdf.setFillColor(255, 255, 255); pdf.roundedRect(15, detailsY, 86, 48, 2, 2, 'FD'); pdf.roundedRect(109, detailsY, 86, 48, 2, 2, 'FD')
    pdf.setFont('helvetica', 'bold'); pdf.setTextColor(45); pdf.setFontSize(8); pdf.text('BANK DETAILS', 19, detailsY + 7)
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(90); pdf.setFontSize(7)
    const bankLines = [
      documentCompany.accountName ? `Account Name: ${documentCompany.accountName}` : '',
      documentCompany.bank ? `Bank: ${documentCompany.bank}` : '',
      documentCompany.accountNumber ? `Account No: ${documentCompany.accountNumber}` : '',
      documentCompany.branch ? `Branch Name: ${documentCompany.branch}` : '',
      documentCompany.branchCode ? `Branch Code: ${documentCompany.branchCode}` : '',
      documentCompany.swift ? `SWIFT: ${documentCompany.swift}` : '',
    ].filter(Boolean)
    pdf.text(bankLines.length ? bankLines : ['Bank details not set'], 19, detailsY + 13, { maxWidth: 78 })
    pdf.setFont('helvetica', 'bold'); pdf.setTextColor(45); pdf.setFontSize(8); pdf.text('SIGNATURE & COMPANY STAMP', 113, detailsY + 7)
    const signatureY = detailsY + 11
    if (pdfSignature) {
      const scale = Math.min(54 / pdfSignature.width, 18 / pdfSignature.height)
      const drawWidth = pdfSignature.width * scale
      const drawHeight = pdfSignature.height * scale
      pdf.addImage(pdfSignature.dataUrl, 'PNG', 113, signatureY + 18.5 - drawHeight, drawWidth, drawHeight)
    } else {
      pdf.setFont('helvetica', 'normal'); pdf.setTextColor(145); pdf.setFontSize(7); pdf.text('Signature image or handwritten signature', 113, signatureY + 10)
    }
    pdf.setDrawColor(180); pdf.line(113, signatureY + 19, 186, signatureY + 19)
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(70); pdf.setFontSize(7); pdf.text(effectiveSignatureName || 'Authorized representative', 113, signatureY + 25)
    pdf.text(`Date: ${dateLabel(current.date)}`, 113, signatureY + 32)
    if (pdfStamp) {
      const scale = Math.min(59 / pdfStamp.width, 23 / pdfStamp.height)
      pdf.addImage(pdfStamp.dataUrl, 'PNG', 132, signatureY - 2, pdfStamp.width * scale, pdfStamp.height * scale)
    } else {
      pdf.setDrawColor(205); pdf.rect(132, signatureY - 2, 59, 23)
      pdf.setFontSize(7); pdf.setTextColor(110); pdf.text('COMPANY STAMP', 161.5, signatureY + 11, { align: 'center' })
    }
    y = detailsY + 54
    pdf.setFont('helvetica', 'bold'); pdf.setTextColor(45); pdf.setFontSize(8); pdf.text('NOTES & TERMS', 15, y); y += 5
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(90); pdf.setFontSize(7)
    const noteLines = pdf.splitTextToSize(current.notes || documentCompany.paymentTerms, 180)
    if (y + noteLines.length * 4 > 275) { pdf.addPage(); y = 30 }
    pdf.text(noteLines, 15, y); y += noteLines.length * 4 + 7
    if (current.kind === 'Quotation') {
      if (y + 23 > 275) { pdf.addPage(); y = 30 }
      pdf.setFont('helvetica', 'bold'); pdf.setTextColor(45); pdf.setFontSize(8); pdf.text('CUSTOMER ACCEPTANCE', 15, y)
      pdf.setFont('helvetica', 'normal'); pdf.text('I accept this quotation and the terms above.', 15, y + 7)
      pdf.text('Signature: ______________________________     Date: ______________', 15, y + 16)
    }
    pdf.setDrawColor(gold); pdf.line(15, 282, 195, 282); pdf.setFontSize(8); pdf.text(documentCompany.businessName, 105, 288, { align: 'center' })
    pdf.save(`${current.number}.pdf`)
    if (signatureImage.url && !pdfSignature) {
      setNotice('PDF saved, but your signature host blocked direct PDF embedding. Use a Dropbox link or Print → Save as PDF to include the signature.')
    }
  }
  function sharePdf() {
    if (!current.number) { setNotice('Save the document first to assign its permanent number before sharing.'); return }
    void downloadPdf().then(() => setNotice('PDF downloaded. Attach it to a message to share.'))
  }

  if (cloud.isLoading && !cloud.data) return <main className="manager-shell cloud-loading"><p>Loading secure business records from Firebase…</p></main>

  return <main className="manager-shell">
    <header className="topbar">
      <div className="header-brand"><BrandLogo /><span className="header-divider" /><div><h1>Business Manager</h1><p>Invoices <i/> Quotations <i/> Receipts <i/> Customers <i/> Services</p></div></div>
      <div className="header-actions"><div className="today"><CalendarDays size={20}/><span>{new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</span></div><button className="top-button" onClick={() => setShowSettings(true)}><Settings size={17}/> Settings</button><button className="admin-button" aria-label="Sign out of the administrator account" onClick={() => { void signOut(auth).catch(() => setNotice('Could not sign out. Try again.')) }}><span className="avatar">A</span><span>Administrator</span><ChevronDown size={15}/></button></div>
    </header>
    <div className="demo-banner"><span>FIRESTORE</span>{cloud.error ? 'Cloud data could not be loaded. Check Firestore and its security rules.' : 'Business records sync to the Independence View Loft Firebase project.'}</div>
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
        <div className="history-list">{history.length ? history.map(doc => { const rec = reconciliation.byId.get(doc.id); return <button key={doc.id} className={`history-item ${doc.id === current.id ? 'selected-history' : ''}`} onClick={() => { setCurrent({ ...doc }); setMobilePreview(false) }}><span className="history-icon"><FileText size={21}/></span><span className="history-copy"><strong>{doc.number}</strong><small>{doc.customer.company || doc.customer.name}</small><b>{money(rec?.financials.grandTotal ?? resolveDocumentFinancials(doc).grandTotal)}</b></span><span className="history-side"><time>{dateLabel(doc.date)}</time><StatusPill status={rec?.status ?? doc.status}/></span></button> }) : <div className="empty-history">No documents match these filters.</div>}</div>
        <div className="history-footer"><button aria-label="Previous page">‹</button><span className="page-current">1</span><span>{Math.max(1, Math.ceil(history.length / 6))}</span><button aria-label="Next page">›</button><button className="directory-link" onClick={() => setShowCustomers(true)}><Users size={15}/> Customers</button></div>
      </aside>

      <section className="panel editor-panel">
        <div className="doc-tabs" role="tablist" aria-label="Document type">{(['Invoice','Quotation','Receipt'] as DocKind[]).map((kind, index) => <button key={kind} role="tab" aria-selected={current.kind === kind} className={current.kind === kind ? 'active-tab' : ''} onClick={() => setKind(kind)}>{index === 0 ? <FileText size={17}/> : index === 1 ? <FileCheck2 size={17}/> : <ReceiptText size={17}/>} {kind}</button>)}</div>
        <div className="editor-section customer-section"><div className="section-title"><Users size={17}/><h3>Customer Details</h3><div className="section-actions"><button className="outline-gold" onClick={() => setCustomerSelect(!customerSelect)} disabled={customerFieldsLocked}><Users size={14}/> Select Customer <ChevronDown size={13}/></button><button className="outline-gold" onClick={saveCustomer} disabled={customerFieldsLocked || saving}><Plus size={15}/> Save Customer</button></div></div>
          {customerSelect && !customerFieldsLocked && <div className="customer-picker">{matchingCustomers.length ? matchingCustomers.map(customer => <button key={customer.id} onClick={() => { updateCurrent({ customer }); setCustomerSelect(false) }}>{customer.name}<small>{customer.company}</small></button>) : <span>No saved customers yet.</span>}</div>}
          <div className="form-grid"><Field label="Customer Name" required value={current.customer.name} placeholder="Customer or contact name" onChange={value => updateCustomerField({ name: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Company / Organization" value={current.customer.company} placeholder="Company name" onChange={value => updateCustomerField({ company: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Phone" value={current.customer.phone} placeholder="+264 ..." onChange={value => updateCustomerField({ phone: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Email" value={current.customer.email} placeholder="name@example.com" onChange={value => updateCustomerField({ email: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Position / Title" value={current.customer.title || ''} placeholder="Optional contact title" onChange={value => updateCustomerField({ title: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Attention / Contact person" value={current.customer.attention} placeholder="Optional attention line" onChange={value => updateCustomerField({ attention: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/><Field label="Physical address" value={current.customer.address} placeholder="Customer address" onChange={value => updateCustomerField({ address: value })} readOnly={current.kind === 'Receipt'} disabled={currentLocked}/></div>
        </div>
        <div className="editor-section document-section"><div className="section-title"><FileText size={18}/><h3>{current.kind} Details</h3><span className="doc-state"><StatusPill status={currentStatus}/></span></div><div className="form-grid form-grid-three"><Field label={`${current.kind} No.`} value={current.number || 'Assigned on save'} onChange={() => undefined} readOnly/><Field label="Document Date" type="date" value={current.date} onChange={value => updateCurrent({ date: value })} disabled={currentLocked}/>{current.kind === 'Receipt' ? <Field label="Related Invoice" value={current.relatedInvoice ? relatedInvoiceLabel : ''} placeholder="Choose an invoice below" onChange={() => undefined} readOnly/> : <Field label={current.kind === 'Quotation' ? 'Valid Until' : 'Due Date'} type="date" value={current.dueDate} onChange={value => updateCurrent({ dueDate: value })} disabled={currentLocked}/>}<Field label="Reference" value={current.reference} placeholder="Optional reference" onChange={value => updateCurrent({ reference: value })} disabled={currentLocked}/></div>
          {current.kind === 'Receipt' && <div className="payment-row"><select aria-label="Invoice for receipt" value={current.relatedInvoice || ''} onChange={event => selectRelatedInvoice(event.target.value)} disabled={currentLocked || saving}><option value="">Choose invoice to pay</option>{docs.filter(doc => { const rec = reconciliation.byId.get(doc.id); return doc.kind === 'Invoice' && rec?.isActiveIssued && rec.outstandingCents > 0 }).map(doc => { const rec = reconciliation.byId.get(doc.id); return <option key={doc.id} value={doc.id}>{doc.number} · {doc.customer.name} · Balance {money(rec?.outstanding ?? 0)}</option> })}</select><button className="outline-gold" onClick={openPaymentModal} disabled={currentLocked || saving}><Plus size={15}/> Record Payment</button></div>}
        </div>
        <div className="editor-section items-section"><div className="section-title"><Coins size={18}/><h3>Service Items</h3><div className="section-actions"><button className="outline-gold" onClick={() => updateCurrent({ items: [...current.items, newItem()] })} disabled={currentLocked}><Plus size={15}/> Add Item</button><select className="catalog-select" aria-label="Add from service catalogue" value="" disabled={currentLocked} onChange={event => { const service = services.find(item => item.id === event.target.value); if (service) updateCurrent({ items: [...current.items, { ...newItem(), description: service.description || service.name, category: service.category, unitPrice: service.defaultPrice, vat: service.vatTreatment === 'taxable' }] }) }}><option value="">+ From Catalogue</option>{services.filter(service => service.active).map(service => <option key={service.id} value={service.id}>{service.name}</option>)}</select><button className="outline-gold" onClick={() => { setServiceDraft({ id: '', name: '', category: 'Other Services', description: '', defaultPrice: 0, vatTreatment: 'taxable', active: true }); setShowServices(true) }}><Settings size={14}/> Catalogue</button></div></div>
          <div className="items-table-wrap"><table className="items-table"><thead><tr><th>#</th><th>Description</th><th>Qty</th><th>Unit Price (N$)</th><th>Disc %</th><th>VAT</th><th>Amount (N$)</th><th aria-label="Actions"/></tr></thead><tbody>{current.items.map((item, index) => <tr key={item.id}><td>{index + 1}</td><td><input aria-label={`Item ${index + 1} description`} value={item.description} placeholder="Service description" onChange={event => updateItem(item.id, { description: event.target.value })} disabled={currentLocked}/></td><td><input aria-label={`Item ${index + 1} quantity`} type="number" min="0.01" step="0.01" value={item.quantity} onChange={event => updateItem(item.id, { quantity: parseNonNegativeInput(event.target.value) })} disabled={currentLocked}/></td><td><input aria-label={`Item ${index + 1} unit price`} type="number" min="0" step="0.01" value={item.unitPrice} onChange={event => updateItem(item.id, { unitPrice: parseNonNegativeInput(event.target.value) })} disabled={currentLocked}/></td><td><input aria-label={`Item ${index + 1} discount`} type="number" min="0" max="100" value={item.discount} onChange={event => updateItem(item.id, { discount: Math.min(100, parseNonNegativeInput(event.target.value)) })} disabled={currentLocked}/></td><td><input aria-label={`Item ${index + 1} VAT taxable`} type="checkbox" checked={item.vat} onChange={event => updateItem(item.id, { vat: event.target.checked })} disabled={currentLocked}/></td><td className="amount-cell">{money(calculateLineDisplayAmount(item))}</td><td><button className="delete-item" aria-label={`Remove item ${index + 1}`} onClick={() => updateCurrent({ items: current.items.filter(row => row.id !== item.id) })} disabled={current.items.length === 1 || currentLocked}><Trash2 size={15}/></button></td></tr>)}</tbody></table></div>
          <div className="form-grid notes-totals"><label className="field notes-field"><span>Notes &amp; Terms</span><textarea rows={3} value={current.notes} placeholder="Payment instructions, terms or other notes" onChange={event => updateCurrent({ notes: event.target.value })} disabled={currentLocked}/></label><div className="totals-box"><div><span>Subtotal</span><strong>{money(totals.subtotal)}</strong></div>{current.vatRegistered && <div><span>VAT ({current.vatRate}%)</span><strong>{money(totals.vatTotal)}</strong></div>}<div className="grand-total"><span>Grand Total</span><strong>{money(totals.grandTotal)}</strong></div>{current.kind === 'Invoice' && <div className="remaining-line"><span>Balance due</span><strong>{money(currentBalanceDue)}</strong></div>}</div></div>
          <div className="editor-bottom-actions">{current.kind !== 'Receipt' && <><button className="secondary-action" onClick={() => saveDoc(false)} disabled={saving || currentLocked}><FileText size={15}/> Save Draft</button><button className="primary-action" onClick={() => saveDoc(true)} disabled={saving || currentLocked}><Check size={16}/> Save &amp; Issue</button></>}{current.kind === 'Quotation' && current.status === 'Issued' && <button className="secondary-action" onClick={markQuoteAccepted} disabled={saving}>Mark Accepted</button>}{current.kind === 'Quotation' && current.status === 'Accepted' && <button className="secondary-action" onClick={convertQuote}>Convert to Invoice</button>}</div>
        </div>
      </section>

      <section className={`panel preview-panel ${mobilePreview ? 'preview-expanded' : ''}`}>
        <div className="preview-heading"><h2><span className="eye-mark">◉</span> Live Preview – {current.kind}</h2><button className="preview-expand" onClick={() => setMobilePreview(!mobilePreview)} aria-label="Expand preview"><MoreHorizontal size={20}/></button></div>
        <article className="paper-preview" id="document-preview"><div className={`paper-brand-banner ${current.kind === 'Invoice' || current.kind === 'Quotation' ? 'paper-brand-banner-building' : ''}`}>{(current.kind === 'Invoice' || current.kind === 'Quotation') && <img className="paper-header-building" src={HEADER_BUILDING_SRC} alt="" aria-hidden="true" />}<div className="paper-brand-large" role="img" aria-label="Independence View Loft Tours and Shuttle logo"><img src="/company-logo.jpg" alt="" /></div><div className="paper-company-strip"><strong>{documentCompany.businessName}</strong><span>{documentCompany.phone || 'Telephone not set'}</span><span>{documentCompany.email || 'Email not set'}</span><span>{documentCompany.address || 'Business address not set'}</span></div></div><div className="paper-parties"><div className="bill-to"><strong>BILL TO</strong><b>{current.customer.company || current.customer.name || 'Customer / Company'}</b><span>{current.customer.name && current.customer.company ? current.customer.name : ''}</span>{current.kind === 'Receipt' && current.customer.title && <span>{current.customer.title}</span>}{current.kind === 'Receipt' && current.customer.attention && <span>Attn: {current.customer.attention}</span>}<span>{current.customer.address || 'Customer address'}</span><span>{current.customer.email || 'Customer email'}</span><span>{current.customer.phone || 'Customer phone'}</span>{current.kind === 'Receipt' && <span>Related invoice: {relatedInvoiceLabel}</span>}</div><div className="paper-title-row"><h3>{current.kind.toUpperCase()}</h3><div className="paper-meta"><span><b>{current.kind} No:</b> {current.number || 'Assigned on save'}</span><span><b>Date:</b> {dateLabel(current.date)}</span>{current.kind !== 'Receipt' && <span><b>{current.kind === 'Quotation' ? 'Valid Until' : 'Due Date'}:</b> {dateLabel(current.dueDate)}</span>}</div></div></div><table className="paper-table"><thead><tr><th>#</th><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>{current.items.map((item, i) => <tr key={item.id}><td>{i + 1}</td><td>{item.description || 'Service description'}</td><td>{item.quantity}</td><td>{money(item.unitPrice)}</td><td>{money(calculateLineDisplayAmount(item))}</td></tr>)}</tbody></table><div className="paper-total"><div><span>Subtotal</span><b>{money(totals.subtotal)}</b></div>{current.vatRegistered && <div><span>VAT ({current.vatRate}%)</span><b>{money(totals.vatTotal)}</b></div>}<div className="paper-grand"><span>Grand Total</span><b>{money(totals.grandTotal)}</b></div>{current.kind === 'Invoice' && <div><span>Amount paid</span><b>{money(currentAmountPaid)}</b></div>}</div><div className="paper-bottom"><section className="paper-bank-details"><b>BANK DETAILS</b><span>Account Name: {documentCompany.accountName || 'Not set'}</span><span>Bank: {documentCompany.bank || 'Not set'}</span><span>Account No: {documentCompany.accountNumber || 'Not set'}</span><span>Branch: {documentCompany.branch || 'Not set'}</span><span>Branch Code: {documentCompany.branchCode || 'Not set'}</span><span>SWIFT: {documentCompany.swift || 'Not set'}</span>{current.kind === 'Receipt' && <span>Payment Method: {current.paymentMethod || 'Not set'}</span>}</section><section className="paper-signature-card"><b>SIGNATURE &amp; COMPANY STAMP</b><div className="signature-stage">{signatureImage.url ? <img className="signature-image" src={signatureImage.url} alt="Authorized signature" referrerPolicy="no-referrer" onError={signatureImage.onError} onLoad={signatureImage.onLoad}/> : <span className="signature-placeholder">Signature image or handwritten signature</span>}{stampImage.url ? <img className="company-stamp-image" src={stampImage.url} alt="Company stamp over the signature" referrerPolicy="no-referrer" onError={stampImage.onError} onLoad={stampImage.onLoad}/> : <span className="company-stamp-placeholder">Company stamp</span>}</div><span className="signature-name-preview">Signature: {effectiveSignatureName || 'Authorized representative'}</span><span>Date: {dateLabel(current.date)}</span></section></div><section className="paper-notes"><b>Notes &amp; Terms</b><span>{current.notes || documentCompany.paymentTerms}</span></section>{current.kind === 'Quotation' && <div className="acceptance-box"><b>Customer acceptance</b><span>I accept this quotation and the terms above.</span><span>Signature: _________________________________ &nbsp; Date: ______________</span></div>}<footer className="paper-footer">Thank you for your business · {documentCompany.businessName}</footer></article>
        <div className="preview-actions">{current.kind !== 'Receipt' && <><button className="primary-action" onClick={() => saveDoc(false)} disabled={saving || currentLocked}><FileText size={15}/> Save Draft</button><button className="gold-action" onClick={() => saveDoc(true)} disabled={saving || currentLocked}><Check size={15}/> Save &amp; Issue</button></>}<button className="action-outline" onClick={downloadPdf}><Download size={15}/> PDF</button><button className="action-outline print-action" onClick={() => window.print()}><Printer size={15}/> Print</button><button className="action-outline share-action" onClick={sharePdf}><Share2 size={15}/> Share</button><button className="action-outline" onClick={clearForm}><Trash2 size={15}/> Clear</button></div>
      </section>
    </section>
    {notice && <div className="toast-message" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notification"><X size={15}/></button></div>}
    {showServices && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) { setShowServices(false); setServiceDraft(null) } }}><section className="modal-card settings-modal" role="dialog" aria-modal="true" aria-labelledby="services-title"><div className="modal-header"><div><h2 id="services-title">Service Catalogue</h2><p>Manage service names, categories, default prices and VAT treatment.</p></div><button className="icon-button" onClick={() => { setShowServices(false); setServiceDraft(null) }} aria-label="Close services"><X/></button></div><div className="settings-scroll">{serviceDraft && <div className="service-edit-form"><h3>{serviceDraft.id ? 'Edit service' : 'Add service'}</h3><div className="form-grid"><Field label="Service name" value={serviceDraft.name} onChange={value => setServiceDraft(draft => draft ? { ...draft, name: value } : draft)}/><Field label="Category" value={serviceDraft.category} onChange={value => setServiceDraft(draft => draft ? { ...draft, category: value } : draft)}/><Field label="Description" value={serviceDraft.description} onChange={value => setServiceDraft(draft => draft ? { ...draft, description: value } : draft)}/><Field label="Default price (N$)" type="number" value={serviceDraft.defaultPrice} onChange={value => setServiceDraft(draft => draft ? { ...draft, defaultPrice: parseNonNegativeInput(value) } : draft)}/><label className="field"><span>VAT treatment</span><select value={serviceDraft.vatTreatment} onChange={event => setServiceDraft(draft => draft ? { ...draft, vatTreatment: event.target.value === 'exempt' ? 'exempt' : 'taxable' } : draft)}><option value="taxable">Taxable</option><option value="exempt">Exempt</option></select></label></div><div className="service-form-actions"><button className="action-outline" onClick={() => setServiceDraft(null)}>Cancel</button><button className="primary-action" onClick={commitService} disabled={saving}>Save Service</button></div></div>}<div className="service-admin-list">{services.map(service => <div key={service.id} className="service-admin-row"><span><b>{service.name}</b><small>{service.category} · {money(service.defaultPrice)} · {service.vatTreatment}</small></span><button className="outline-gold" onClick={() => setServiceDraft(service)}>Edit</button><button className="action-outline" onClick={() => void toggleService(service)} disabled={saving}>{service.active ? 'Deactivate' : 'Activate'}</button></div>)}</div></div><div className="modal-footer"><button className="outline-gold" onClick={() => setServiceDraft({ id: '', name: '', category: 'Other Services', description: '', defaultPrice: 0, vatTreatment: 'taxable', active: true })}><Plus size={15}/> Add Service</button><button className="primary-action" onClick={() => { setShowServices(false); setServiceDraft(null) }}>Done</button></div></section></div>}
    {showSettings && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowSettings(false) }}><section className="modal-card settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title"><div className="modal-header"><div><h2 id="settings-title">Company Settings</h2><p>These details appear on newly created documents.</p></div><button className="icon-button" onClick={() => setShowSettings(false)} aria-label="Close settings"><X/></button></div><div className="settings-scroll"><h3>Company information</h3><div className="form-grid"><SettingField label="Business name" field="businessName" settings={settings} setSettings={setSettings}/><SettingField label="Trading name" field="tradingName" settings={settings} setSettings={setSettings}/><SettingField label="Physical address" field="address" settings={settings} setSettings={setSettings}/><SettingField label="Postal address" field="postalAddress" settings={settings} setSettings={setSettings}/><SettingField label="Telephone" field="phone" settings={settings} setSettings={setSettings}/><SettingField label="Email" field="email" settings={settings} setSettings={setSettings}/><SettingField label="Website" field="website" settings={settings} setSettings={setSettings}/><SettingField label="Registration number" field="registration" settings={settings} setSettings={setSettings}/><SettingField label="VAT number" field="vatNumber" settings={settings} setSettings={setSettings}/></div><Field label="Company stamp image link (Dropbox, URL, or /company-stamp.png)" type="url" value={settings.stampStoragePath} onChange={value => setSettings({ ...settings, stampStoragePath: value })} placeholder="/company-stamp.png or https://www.dropbox.com/..." disabled={saving}/>{settingsStampImage.url && <div className="stamp-settings-preview"><img src={settingsStampImage.url} alt="Current company stamp" referrerPolicy="no-referrer" onError={settingsStampImage.onError} onLoad={settingsStampImage.onLoad}/><button className="action-outline" onClick={removeCompanyStamp} disabled={saving}>Remove stamp</button></div>}{settingsStampImage.usedFallback && <p className="storage-warning" role="status">The stamp link could not be loaded. The default stamp is shown as a fallback.</p>}{settingsStampImage.error && !settingsStampImage.usedFallback && <p className="storage-warning" role="status">{settingsStampImage.error}</p>}<h3>Signature</h3><div className="form-grid"><Field label="Signatory name" value={settings.signatureName} onChange={value => setSettings({ ...settings, signatureName: value })} placeholder="Authorized representative" disabled={saving}/><Field label="Signature image link (Dropbox or URL)" type="url" value={settings.signatureStoragePath} onChange={value => setSettings({ ...settings, signatureStoragePath: value })} placeholder="https://www.dropbox.com/..." disabled={saving}/></div>{settingsSignatureImage.url && <div className="stamp-settings-preview"><img src={settingsSignatureImage.url} alt="Current signature" referrerPolicy="no-referrer" onError={settingsSignatureImage.onError} onLoad={settingsSignatureImage.onLoad}/><button className="action-outline" onClick={removeCompanySignature} disabled={saving}>Remove signature</button></div>}{settingsSignatureImage.error && settings.signatureStoragePath.trim() && <p className="storage-warning" role="status">{settingsSignatureImage.error}</p>}<h3>Banking information</h3><div className="form-grid"><SettingField label="Account name" field="accountName" settings={settings} setSettings={setSettings}/><SettingField label="Bank" field="bank" settings={settings} setSettings={setSettings}/><SettingField label="Account number" field="accountNumber" settings={settings} setSettings={setSettings}/><SettingField label="Branch" field="branch" settings={settings} setSettings={setSettings}/><SettingField label="Branch code" field="branchCode" settings={settings} setSettings={setSettings}/><SettingField label="SWIFT code" field="swift" settings={settings} setSettings={setSettings}/></div><h3>Tax &amp; payment terms</h3><label className="toggle-row" htmlFor="vat-registered"><input id="vat-registered" type="checkbox" checked={settings.vatRegistered} onChange={event => setSettings({ ...settings, vatRegistered: event.target.checked })}/> VAT registered</label><div className="form-grid"><Field label="VAT rate (%)" type="number" value={settings.vatRate} onChange={value => setSettings({ ...settings, vatRate: Math.min(100, parseNonNegativeInput(value)) })}/><label className="field"><span>Pricing method</span><select value={settings.vatInclusive ? 'inclusive' : 'exclusive'} onChange={event => setSettings({ ...settings, vatInclusive: event.target.value === 'inclusive' })}><option value="exclusive">VAT exclusive</option><option value="inclusive">VAT inclusive</option></select></label><Field label="Default payment terms" value={settings.paymentTerms} onChange={value => setSettings({ ...settings, paymentTerms: value })}/></div><h3>Document numbering</h3><div className="form-grid"><SettingField label="Invoice prefix" field="invoicePrefix" settings={settings} setSettings={setSettings}/><SettingField label="Quotation prefix" field="quotationPrefix" settings={settings} setSettings={setSettings}/><SettingField label="Receipt prefix" field="receiptPrefix" settings={settings} setSettings={setSettings}/><Field label="Invoice starting sequence" type="number" value={settings.invoiceSequence} onChange={value => setSettings({ ...settings, invoiceSequence: Math.max(1, parseNonNegativeInput(value)) })}/><Field label="Quotation starting sequence" type="number" value={settings.quotationSequence} onChange={value => setSettings({ ...settings, quotationSequence: Math.max(1, parseNonNegativeInput(value)) })}/><Field label="Receipt starting sequence" type="number" value={settings.receiptSequence} onChange={value => setSettings({ ...settings, receiptSequence: Math.max(1, parseNonNegativeInput(value)) })}/></div><p className="local-note">Settings and documents are stored only in this browser. Add no real banking data to shared devices.</p></div><div className="modal-footer"><button className="primary-action" onClick={commitSettings} disabled={saving}>Save Settings</button></div></section></div>}
    {showCustomers && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowCustomers(false) }}><section className="modal-card customer-modal" role="dialog" aria-modal="true" aria-labelledby="customers-title"><div className="modal-header"><div><h2 id="customers-title">Customer Directory</h2><p>{customers.length} customers in the Firestore directory</p></div><button className="icon-button" onClick={() => setShowCustomers(false)} aria-label="Close directory"><X/></button></div><label className="search-box customer-directory-search"><Search size={16}/><input aria-label="Search customers" value={customerSearch} onChange={event => setCustomerSearch(event.target.value)} placeholder="Search customers by name, company or email…" /></label><div className="customer-directory-list">{matchingCustomers.length ? matchingCustomers.map(customer => { const customerDocs = docs.filter(doc => doc.customer.id ? doc.customer.id === customer.id : doc.customer.name === customer.name); const customerInvoices = customerDocs.map(doc => reconciliation.byId.get(doc.id)).filter((rec): rec is NonNullable<typeof rec> => Boolean(rec && rec.kind === 'Invoice' && rec.isActiveIssued)); const invoicedCents = customerInvoices.reduce((sum, rec) => sum + rec.financials.grandTotalCents, 0); const receivedCents = customerInvoices.reduce((sum, rec) => sum + rec.amountPaidCents, 0); const outstandingCents = customerInvoices.reduce((sum, rec) => sum + rec.outstandingCents, 0); return <button key={customer.id} onClick={() => { if (!customerFieldsLocked) updateCurrent({ customer }); setShowCustomers(false) }} disabled={customerFieldsLocked}><span className="customer-initial">{customer.name.slice(0, 1).toUpperCase()}</span><span><b>{customer.name}</b><small>{customer.company || 'Individual customer'} · {customer.email || 'No email'} · {customerDocs.length} documents</small><small>Invoiced {formatCentsNAD(invoicedCents)} · Received {formatCentsNAD(receivedCents)} · Balance {formatCentsNAD(outstandingCents)}</small></span><ChevronDown size={15}/></button> }) : <p>No customers match this search. Add a customer from the document form.</p>}</div><div className="modal-footer"><button className="primary-action" onClick={() => setShowCustomers(false)}>Done</button></div></section></div>}
    {showPayment && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowPayment(false) }}><section className="modal-card payment-modal" role="dialog" aria-modal="true" aria-labelledby="payment-title"><div className="modal-header"><div><h2 id="payment-title">Record Payment</h2><p>Record an actual payment to create a linked receipt.</p></div><button className="icon-button" onClick={() => setShowPayment(false)} aria-label="Close payment"><X/></button></div><div className="form-grid"><Field label="Amount received (N$)" type="number" value={paymentAmount} onChange={setPaymentAmount}/><label className="field"><span>Payment method</span><select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}><option>Cash</option><option>Bank Transfer</option><option>Card</option></select></label></div><div className="modal-footer"><button className="action-outline" onClick={() => setShowPayment(false)}>Cancel</button><button className="primary-action" onClick={createReceipt} disabled={saving}><ReceiptText size={15}/> Save Payment &amp; Receipt</button></div></section></div>}
  </main>
}

function StatCard({ icon, title, count, label, value, foot, gold = false }: { icon?: React.ReactNode; title: string; count?: number; label?: string; value: string; foot?: React.ReactNode; gold?: boolean }) {
  return <article className={`stat-card ${gold ? 'stat-gold' : ''} ${count === undefined ? 'stat-total' : ''}`}><div className="stat-icon">{icon || <Coins size={24}/>}</div><div className="stat-primary"><h2>{title}</h2>{count !== undefined && <strong>{count}</strong>}</div><div className="stat-secondary">{count === undefined ? <span>{title}</span> : label && <span>{label}</span>}<strong>{value}</strong>{foot && <small>{foot}</small>}</div></article>
}
function SettingField({ label, field, settings, setSettings }: { label: string; field: keyof SettingsData; settings: SettingsData; setSettings: (value: SettingsData) => void }) {
  return <Field label={label} value={String(settings[field] ?? '')} onChange={value => setSettings({ ...settings, [field]: field === 'vatRate' ? Number(value) : value })}/>
}
