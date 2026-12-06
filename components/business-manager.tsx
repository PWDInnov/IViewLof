'use client'

import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { jsPDF } from 'jspdf'
import { signOut } from 'firebase/auth'
import { useBusinessData, findDuplicateCustomer, recordPayment, saveCompanySettings, saveCustomer as persistCustomer, saveDocument as persistDocument, saveService as persistService, setServiceActive, updateQuotationStatus, uploadPrivateImage, firebaseStorageErrorMessage, useStorageImage } from '@/lib/business-data'
import { useRequiredFirebaseServices } from '@/lib/firebase-context'
import {
  CalendarDays, Check, ChevronDown, Clock3, Coins, Download, FileCheck2, FilePlus2,
  FileText, History, Landmark, Mail, MapPin, Menu, MoreHorizontal, Plus, Printer,
  ReceiptText, Search, Settings, Share2, Trash2, Users, X,
} from 'lucide-react'

export type DocKind = 'Invoice' | 'Quotation' | 'Receipt'
export type DocStatus = 'Draft' | 'Issued' | 'Paid' | 'Partially paid' | 'Unpaid' | 'Overdue' | 'Cancelled' | 'Void' | 'Accepted' | 'Rejected' | 'Expired'
export type Customer = { id: string; name: string; company: string; phone: string; email: string; address: string; attention: string; title?: string }
export type Item = { id: string; description: string; quantity: number; unitPrice: number; discount: number; vat: boolean; category?: string }
export type BusinessDoc = { id: string; kind: DocKind; number: string; date: string; dueDate: string; customer: Customer; items: Item[]; notes: string; status: DocStatus; amountPaid: number; reference: string; paymentMethod?: string; relatedInvoice?: string; originalQuotationId?: string; companySnapshot?: Partial<SettingsData>; signatureName?: string; signatureStoragePath?: string; vatRegistered: boolean; vatRate: number; vatInclusive: boolean }
export type ServiceRecord = { id: string; name: string; category: string; description: string; defaultPrice: number; vatTreatment: 'taxable' | 'exempt'; active: boolean }
export type SettingsData = { businessName: string; tradingName: string; address: string; postalAddress: string; phone: string; email: string; website: string; registration: string; vatNumber: string; accountName: string; bank: string; accountNumber: string; branch: string; branchCode: string; swift: string; vatRegistered: boolean; vatRate: number; vatInclusive: boolean; paymentTerms: string; invoicePrefix: string; quotationPrefix: string; receiptPrefix: string; invoiceSequence: number; quotationSequence: number; receiptSequence: number; stampStoragePath: string }

const today = new Date().toISOString().slice(0, 10)
const emptyCustomer: Customer = { id: '', name: '', company: '', phone: '', email: '', address: '', attention: '' }
const defaultSettings: SettingsData = { businessName: 'Independence View Loft Tours and Shuttle', tradingName: 'Independence View Loft', address: '', postalAddress: '', phone: '', email: '', website: '', registration: '', vatNumber: '', accountName: '', bank: '', accountNumber: '', branch: '', branchCode: '', swift: '', vatRegistered: false, vatRate: 15, vatInclusive: false, paymentTerms: 'Payment due within 7 days.', invoicePrefix: 'INV', quotationPrefix: 'QTN', receiptPrefix: 'RCP', invoiceSequence: 1, quotationSequence: 1, receiptSequence: 1, stampStoragePath: '/company-stamp.png' }
const newItem = (): Item => ({ id: crypto.randomUUID(), description: '', quantity: 1, unitPrice: 0, discount: 0, vat: true })
const money = (n: number) => `N$ ${n.toLocaleString('en-NA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dateLabel = (value: string) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
const decodeImage = async (url?: string) => {
  if (!url) return null
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}
const storageImageFormat = (path?: string) => path?.toLowerCase().endsWith('.png') ? 'PNG' as const : 'JPEG' as const
const safeNum = (value: number) => Number.isFinite(value) ? value : 0
const lineNet = (item: Item) => Math.round(Math.max(0, safeNum(item.quantity) * safeNum(item.unitPrice) * (1 - safeNum(item.discount) / 100)) * 100) / 100
const calculate = (items: Item[], registered: boolean, rate: number, inclusive: boolean) => {
  const gross = items.reduce((sum, item) => sum + lineNet(item), 0)
  const taxable = registered ? items.filter(item => item.vat).reduce((sum, item) => sum + lineNet(item), 0) : 0
  const tax = registered ? taxable * (inclusive ? rate / (100 + rate) : rate / 100) : 0
  const roundedTax = Math.round(tax * 100) / 100
  return { subtotal: Math.round((gross - (inclusive ? roundedTax : 0)) * 100) / 100, vat: roundedTax, total: Math.round((gross + (inclusive ? 0 : roundedTax)) * 100) / 100 }
}
const docStatus = (doc: BusinessDoc): DocStatus => {
  if (doc.kind !== 'Invoice' || doc.status === 'Draft' || doc.status === 'Cancelled' || doc.status === 'Void') return doc.status
  const total = calculate(doc.items, doc.vatRegistered, doc.vatRate, doc.vatInclusive).total
  if (doc.amountPaid >= total && total > 0) return 'Paid'
  if (doc.amountPaid > 0) return 'Partially paid'
  if (doc.dueDate && doc.dueDate < today) return 'Overdue'
  return doc.status === 'Issued' ? 'Issued' : 'Unpaid'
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
  const { db, auth, storage, user } = useRequiredFirebaseServices()
  const cloud = useBusinessData()
  const [docs, setDocs] = useState<BusinessDoc[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [services, setServices] = useState<ServiceRecord[]>([])
  const [settings, setSettings] = useState<SettingsData>(defaultSettings)
  const [current, setCurrent] = useState<BusinessDoc>(() => ({ id: crypto.randomUUID(), kind: 'Invoice', number: '', date: today, dueDate: '', customer: emptyCustomer, items: [newItem()], notes: '', status: 'Draft', amountPaid: 0, reference: '', vatRegistered: false, vatRate: 15, vatInclusive: false }))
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
    setCustomers(cloud.data.customers)
    setServices(cloud.data.services)
    if (cloud.data.settings) {
      setSettings(cloud.data.settings)
      setCurrent(value => !value.number && value.status === 'Draft' ? { ...value, vatRegistered: cloud.data!.settings!.vatRegistered, vatRate: cloud.data!.settings!.vatRate, vatInclusive: cloud.data!.settings!.vatInclusive } : value)
    }
  }, [cloud.data])
  useEffect(() => {
    if (current.status === 'Draft') return
    const latest = cloud.data?.docs.find(doc => doc.id === current.id)
    if (latest) setCurrent(latest)
  }, [cloud.data, current.id, current.status])

  const totals = useMemo(() => calculate(current.items, current.vatRegistered, current.vatRate, current.vatInclusive), [current.items, current.vatRegistered, current.vatRate, current.vatInclusive])
  const history = useMemo(() => docs.filter(doc => {
    const text = `${doc.number} ${doc.customer.name} ${doc.customer.company}`.toLowerCase()
    return text.includes(search.toLowerCase()) && (kindFilter === 'All types' || doc.kind === kindFilter) && (statusFilter === 'All status' || docStatus(doc) === statusFilter) && (!dateFilter || doc.date === dateFilter)
  }).sort((a, b) => b.date.localeCompare(a.date)), [docs, search, kindFilter, statusFilter])
  const matchingCustomers = useMemo(() => customers.filter(customer => `${customer.name} ${customer.company} ${customer.email}`.toLowerCase().includes(customerSearch.toLowerCase())), [customers, customerSearch])
  const liveStats = useMemo(() => {
    const validInvoices = docs.filter(doc => doc.kind === 'Invoice' && !['Cancelled', 'Void'].includes(doc.status))
    const validQuotes = docs.filter(doc => doc.kind === 'Quotation' && !['Cancelled', 'Void'].includes(doc.status))
    const validReceipts = docs.filter(doc => doc.kind === 'Receipt' && doc.status !== 'Void')
    const amount = (doc: BusinessDoc) => calculate(doc.items, doc.vatRegistered, doc.vatRate, doc.vatInclusive).total
    return { invoices: validInvoices, quotes: validQuotes, receipts: validReceipts, invoiceValue: validInvoices.reduce((sum, doc) => sum + amount(doc), 0), quotedValue: validQuotes.reduce((sum, doc) => sum + amount(doc), 0), received: validInvoices.reduce((sum, doc) => sum + doc.amountPaid, 0), outstanding: validInvoices.reduce((sum, doc) => sum + Math.max(0, amount(doc) - doc.amountPaid), 0) }
  }, [docs])
  const currentLocked = (current.kind === 'Receipt' && current.status !== 'Draft') || docs.some(doc => doc.id === current.id && doc.status !== 'Draft')
  const currentStatus = docStatus(current)
  const documentCompany = { ...settings, ...(current.companySnapshot ?? {}) }
  const relatedInvoiceLabel = docs.find(doc => doc.id === current.relatedInvoice)?.number || current.relatedInvoice || '—'
  const signatureImage = useStorageImage(current.signatureStoragePath)
  const stampImage = useStorageImage(documentCompany.stampStoragePath, '/company-stamp.png')
  const settingsStampImage = useStorageImage(settings.stampStoragePath, '/company-stamp.png')

  function updateCurrent(patch: Partial<BusinessDoc>) { setCurrent(value => ({ ...value, ...patch })) }
  function setKind(kind: DocKind) {
    setCurrent(value => ({ ...value, id: crypto.randomUUID(), kind, number: '', status: 'Draft', amountPaid: 0, relatedInvoice: '', signatureName: '', signatureStoragePath: undefined, companySnapshot: undefined, originalQuotationId: undefined, vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive, items: value.items.length ? value.items : [newItem()] }))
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
  async function createReceipt() {
    const amount = Number(paymentAmount)
    if (!Number.isFinite(amount) || amount <= 0) { setNotice('Enter a payment amount greater than zero.'); return }
    if (!current.relatedInvoice) { setNotice('Select the invoice this payment is for.'); return }
    const invoice = docs.find(doc => doc.id === current.relatedInvoice)
    if (!invoice) { setNotice('The selected invoice could not be found.'); return }
    setSaving(true)
    try {
      const receipt = await recordPayment(db, { invoiceId: invoice.id, receiptId: current.id, amount, method: paymentMethod, reference: current.reference, date: today, description: current.notes || `Payment for ${invoice.number}`, signatureName: current.signatureName, signatureStoragePath: current.signatureStoragePath }, settings, user.uid)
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
    setCurrent({ ...current, id: crypto.randomUUID(), kind: 'Invoice', number: '', date: today, dueDate: '', status: 'Draft', amountPaid: 0, reference: current.number, originalQuotationId: current.id, signatureName: '', signatureStoragePath: undefined, companySnapshot: undefined, vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive })
    setNotice('Quotation copied to a new invoice draft. The original quotation is preserved.')
  }
  function clearForm() {
    const kind = current.kind
    setCurrent({ id: crypto.randomUUID(), kind, number: '', date: today, dueDate: '', customer: emptyCustomer, items: [newItem()], notes: '', status: 'Draft', amountPaid: 0, reference: '', vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive })
    setNotice('Started a new document. Firestore assigns its number when saved.')
  }
  async function commitSettings() {
    setSaving(true)
    try {
      await saveCompanySettings(db, settings, user.uid)
      if (!current.number) updateCurrent({ vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive })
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
  async function uploadSignature(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file || currentLocked) return
    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/jpeg' ? 'jpg' : ''
    if (!extension) { setNotice('Choose a PNG or JPEG signature image.'); return }
    setSaving(true)
    try {
      const path = `documents/${current.id}/signatures/${user.uid}/${crypto.randomUUID()}.${extension}`
      await uploadPrivateImage(storage, path, file, user.uid)
      updateCurrent({ signatureStoragePath: path })
      setNotice('Signature uploaded securely. Save the document to attach it to this record.')
    } catch (error) {
      setNotice(firebaseStorageErrorMessage(error))
    } finally { setSaving(false) }
  }
  async function uploadCompanyStamp(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/jpeg' ? 'jpg' : ''
    if (!extension) { setNotice('Choose a PNG or JPEG company stamp image.'); return }
    setSaving(true)
    try {
      const path = `company-assets/stamps/${user.uid}/${crypto.randomUUID()}.${extension}`
      await uploadPrivateImage(storage, path, file, user.uid)
      const nextSettings = { ...settings, stampStoragePath: path }
      await saveCompanySettings(db, nextSettings, user.uid)
      setSettings(nextSettings)
      if (current.status === 'Draft') updateCurrent({ companySnapshot: nextSettings })
      await cloud.mutate()
      setNotice('Company stamp uploaded securely and saved in Firestore.')
    } catch (error) {
      setNotice(firebaseStorageErrorMessage(error))
    } finally { setSaving(false) }
  }
  async function removeCompanyStamp() {
    const nextSettings = { ...settings, stampStoragePath: '' }
    setSaving(true)
    try {
      await saveCompanySettings(db, nextSettings, user.uid)
      setSettings(nextSettings)
      if (current.status === 'Draft') updateCurrent({ companySnapshot: nextSettings })
      await cloud.mutate()
      setNotice('Company stamp removed from new documents. Historical documents keep their snapshot.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update the company stamp.')
    } finally { setSaving(false) }
  }
  async function downloadPdf() {
    if (!current.number) { setNotice('Save the document first so Firestore can assign its permanent number before PDF export.'); return }

    const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
    const navy = '#102A4C', gold = '#D49A19'
    const [pdfSignature, pdfStamp] = await Promise.all([decodeImage(signatureImage.url).catch(() => null), decodeImage(stampImage.url).catch(() => null)])
    pdf.setFillColor(navy); pdf.rect(0, 0, 210, 7, 'F')
    try {
      const logo = new Image()
      logo.src = '/company-logo.jpg'
      await logo.decode()
      pdf.addImage(logo, 'JPEG', 15, 10, 180, 77)
    } catch { /* Continue with the document if the optional logo asset cannot be decoded. */ }
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(70)
    pdf.text([documentCompany.phone, documentCompany.email, documentCompany.address, documentCompany.registration ? `Registration: ${documentCompany.registration}` : '', documentCompany.vatRegistered && documentCompany.vatNumber ? `VAT No: ${documentCompany.vatNumber}` : ''].filter(Boolean).join('  |  '), 15, 93, { maxWidth: 180 })
    pdf.setDrawColor(gold); pdf.setLineWidth(.8); pdf.line(15, 101, 195, 101)
    pdf.setFillColor(247, 247, 245); pdf.setDrawColor(220); pdf.roundedRect(15, 108, 86, 30, 2, 2, 'FD'); pdf.roundedRect(109, 108, 86, 30, 2, 2, 'FD')
    pdf.setTextColor(navy); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.text('BILL TO', 20, 114)
    pdf.setTextColor(35); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8)
    pdf.text([current.customer.company || current.customer.name || 'Customer / Company', current.customer.name && current.customer.company ? current.customer.name : '', current.customer.address, current.customer.email].filter(Boolean), 20, 120, { maxWidth: 76 })
    pdf.setTextColor(navy); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.text(`${current.kind.toUpperCase()} DETAILS`, 114, 114)
    pdf.setTextColor(35); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8)
    pdf.text(`${current.kind} No:`, 114, 121); pdf.setFont('helvetica', 'bold'); pdf.text(current.number, 153, 121)
    pdf.setFont('helvetica', 'normal'); pdf.text(`Date: ${dateLabel(current.date)}`, 114, 128)
    pdf.text(`${current.kind === 'Quotation' ? 'Valid Until' : current.kind === 'Invoice' ? 'Due Date' : 'Invoice'}: ${current.kind === 'Receipt' ? relatedInvoiceLabel : dateLabel(current.dueDate)}`, 114, 135)
    let y = 146
    pdf.setFillColor(navy); pdf.rect(15, y, 180, 10, 'F'); pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.text('ITEM', 19, y + 7); pdf.text('DESCRIPTION', 34, y + 7); pdf.text('QTY', 123, y + 7); pdf.text('UNIT PRICE', 145, y + 7); pdf.text('NET PRICE', 177, y + 7)
    y += 10; pdf.setTextColor(35); pdf.setFont('helvetica', 'normal')
    current.items.filter(item => item.description).forEach((item, index) => { if (y > 245) { pdf.addPage(); y = 20 }; pdf.text(String(index + 1), 19, y + 7); pdf.text(item.description.slice(0, 42), 34, y + 7); pdf.text(String(item.quantity), 123, y + 7); pdf.text(money(item.unitPrice), 145, y + 7); pdf.text(money(lineNet(item)), 177, y + 7); pdf.setDrawColor(220); pdf.line(15, y + 10, 195, y + 10); y += 12 })
    y += 8; pdf.setFont('helvetica', 'bold'); pdf.setTextColor(70); pdf.setFontSize(9); pdf.text(`SUB TOTAL: ${money(totals.subtotal)}`, 195, y, { align: 'right' }); y += 7
    if (current.vatRegistered) { pdf.text(`VAT (${current.vatRate}%): ${money(totals.vat)}`, 195, y, { align: 'right' }); y += 7 }
    pdf.setFillColor(navy); pdf.roundedRect(122, y, 73, 12, 2, 2, 'F'); pdf.setTextColor(255); pdf.setFontSize(11); pdf.text(`GRAND TOTAL: ${money(totals.total)}`, 158, y + 8, { align: 'center' }); y += 18
    if (current.kind === 'Invoice') {
      pdf.setTextColor(70); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8)
      pdf.text(`Amount paid: ${money(current.amountPaid)}`, 195, y, { align: 'right' }); y += 5
      pdf.text(`Balance due: ${money(Math.max(0, totals.total - current.amountPaid))}`, 195, y, { align: 'right' }); y += 7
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
      const dimensions = pdf.getImageProperties(pdfSignature)
      const scale = Math.min(48 / dimensions.width, 18 / dimensions.height, 1)
      pdf.addImage(pdfSignature, storageImageFormat(current.signatureStoragePath), 113, signatureY, dimensions.width * scale, dimensions.height * scale)
    } else {
      pdf.setFont('helvetica', 'normal'); pdf.setTextColor(145); pdf.setFontSize(7); pdf.text('Signature image or handwritten signature', 113, signatureY + 10)
    }
    pdf.setDrawColor(180); pdf.line(113, signatureY + 19, 186, signatureY + 19)
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(70); pdf.setFontSize(7); pdf.text(current.signatureName || 'Authorized representative', 113, signatureY + 25)
    pdf.text(`Date: ${dateLabel(current.date)}`, 113, signatureY + 32)
    if (pdfStamp) {
      const dimensions = pdf.getImageProperties(pdfStamp)
      const scale = Math.min(59 / dimensions.width, 23 / dimensions.height, 1)
      pdf.addImage(pdfStamp, stampImage.usedFallback ? 'PNG' : storageImageFormat(documentCompany.stampStoragePath), 132, signatureY - 2, dimensions.width * scale, dimensions.height * scale)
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
      <StatCard icon={<FileText/>} title="Invoices" count={liveStats.invoices.length} label="Total Value" value={money(liveStats.invoiceValue)} foot={<><b>Paid:</b> {liveStats.invoices.filter(doc => docStatus(doc) === 'Paid').length}<em> · </em><strong>Unpaid:</strong> {liveStats.invoices.filter(doc => !['Paid', 'Cancelled', 'Void'].includes(docStatus(doc))).length}</>} />
      <StatCard gold icon={<FileCheck2/>} title="Quotations" count={liveStats.quotes.length} label="Total Quoted" value={money(liveStats.quotedValue)} foot={<><b>Accepted:</b> {liveStats.quotes.filter(doc => doc.status === 'Accepted').length}<em> · </em>Pending: {liveStats.quotes.filter(doc => ['Issued', 'Draft'].includes(doc.status)).length}</>} />
      <StatCard icon={<ReceiptText/>} title="Receipts" count={liveStats.receipts.length} label="Total Received" value={money(liveStats.received)} />
      <StatCard gold title="Outstanding Balance" value={money(liveStats.outstanding)} foot={<>{liveStats.invoices.filter(doc => calculate(doc.items, doc.vatRegistered, doc.vatRate, doc.vatInclusive).total > doc.amountPaid).length} unpaid invoices</>} />
    </section>

    <section className="workspace-grid">
      <aside className="panel history-panel">
        <div className="panel-heading dark-heading"><History size={19}/><h2>Document History</h2><button className="icon-button compact-menu" aria-label="More history options"><MoreHorizontal size={18}/></button></div>
        <label className="search-box"><Search size={17}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search number, customer or company..." /></label>
        <div className="filter-row"><select aria-label="Filter by type" value={kindFilter} onChange={event => setKindFilter(event.target.value)}><option>All types</option><option>Invoice</option><option>Quotation</option><option>Receipt</option></select><select aria-label="Filter by status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option>All status</option>{['Draft','Issued','Paid','Partially paid','Unpaid','Overdue','Accepted','Rejected','Expired','Cancelled','Void'].map(status => <option key={status}>{status}</option>)}</select><input className="filter-date" type="date" aria-label="Filter by document date" value={dateFilter} onChange={event => setDateFilter(event.target.value)} /></div>
        <div className="history-list">{history.length ? history.map(doc => <button key={doc.id} className={`history-item ${doc.id === current.id ? 'selected-history' : ''}`} onClick={() => { setCurrent({ ...doc }); setMobilePreview(false) }}><span className="history-icon"><FileText size={21}/></span><span className="history-copy"><strong>{doc.number}</strong><small>{doc.customer.company || doc.customer.name}</small><b>{money(calculate(doc.items, doc.vatRegistered, doc.vatRate, doc.vatInclusive).total)}</b></span><span className="history-side"><time>{dateLabel(doc.date)}</time><StatusPill status={docStatus(doc)}/></span></button>) : <div className="empty-history">No documents match these filters.</div>}</div>
        <div className="history-footer"><button aria-label="Previous page">‹</button><span className="page-current">1</span><span>{Math.max(1, Math.ceil(history.length / 6))}</span><button aria-label="Next page">›</button><button className="directory-link" onClick={() => setShowCustomers(true)}><Users size={15}/> Customers</button></div>
      </aside>

      <section className="panel editor-panel">
        <div className="doc-tabs" role="tablist" aria-label="Document type">{(['Invoice','Quotation','Receipt'] as DocKind[]).map((kind, index) => <button key={kind} role="tab" aria-selected={current.kind === kind} className={current.kind === kind ? 'active-tab' : ''} onClick={() => setKind(kind)}>{index === 0 ? <FileText size={17}/> : index === 1 ? <FileCheck2 size={17}/> : <ReceiptText size={17}/>} {kind}</button>)}</div>
        <div className="editor-section customer-section"><div className="section-title"><Users size={17}/><h3>Customer Details</h3><div className="section-actions"><button className="outline-gold" onClick={() => setCustomerSelect(!customerSelect)} disabled={currentLocked}><Users size={14}/> Select Customer <ChevronDown size={13}/></button><button className="outline-gold" onClick={saveCustomer} disabled={currentLocked || saving}><Plus size={15}/> Save Customer</button></div></div>
          {customerSelect && !currentLocked && <div className="customer-picker">{matchingCustomers.length ? matchingCustomers.map(customer => <button key={customer.id} onClick={() => { updateCurrent({ customer }); setCustomerSelect(false) }}>{customer.name}<small>{customer.company}</small></button>) : <span>No saved customers yet.</span>}</div>}
          <div className="form-grid"><Field label="Customer Name" required value={current.customer.name} placeholder="Customer or contact name" onChange={value => updateCurrent({ customer: { ...current.customer, name: value } })} disabled={currentLocked}/><Field label="Company / Organization" value={current.customer.company} placeholder="Company name" onChange={value => updateCurrent({ customer: { ...current.customer, company: value } })} disabled={currentLocked}/><Field label="Phone" value={current.customer.phone} placeholder="+264 ..." onChange={value => updateCurrent({ customer: { ...current.customer, phone: value } })} disabled={currentLocked}/><Field label="Email" value={current.customer.email} placeholder="name@example.com" onChange={value => updateCurrent({ customer: { ...current.customer, email: value } })} disabled={currentLocked}/><Field label="Position / Title" value={current.customer.title || ''} placeholder="Optional contact title" onChange={value => updateCurrent({ customer: { ...current.customer, title: value } })} disabled={currentLocked}/><Field label="Attention / Contact person" value={current.customer.attention} placeholder="Optional attention line" onChange={value => updateCurrent({ customer: { ...current.customer, attention: value } })} disabled={currentLocked}/><Field label="Physical address" value={current.customer.address} placeholder="Customer address" onChange={value => updateCurrent({ customer: { ...current.customer, address: value } })} disabled={currentLocked}/></div>
        </div>
        <div className="editor-section document-section"><div className="section-title"><FileText size={18}/><h3>{current.kind} Details</h3><span className="doc-state"><StatusPill status={currentStatus}/></span></div><div className="form-grid form-grid-three"><Field label={`${current.kind} No.`} value={current.number || 'Assigned on save'} onChange={() => undefined} readOnly/><Field label="Document Date" type="date" value={current.date} onChange={value => updateCurrent({ date: value })} disabled={currentLocked}/>{current.kind === 'Receipt' ? <Field label="Related Invoice" value={current.relatedInvoice ? relatedInvoiceLabel : ''} placeholder="Choose an invoice below" onChange={() => undefined} readOnly/> : <Field label={current.kind === 'Quotation' ? 'Valid Until' : 'Due Date'} type="date" value={current.dueDate} onChange={value => updateCurrent({ dueDate: value })} disabled={currentLocked}/>}<Field label="Reference" value={current.reference} placeholder="Optional reference" onChange={value => updateCurrent({ reference: value })} disabled={currentLocked}/></div>
          {current.kind === 'Receipt' && <div className="payment-row"><select aria-label="Invoice for receipt" value={current.relatedInvoice || ''} onChange={event => updateCurrent({ relatedInvoice: event.target.value })} disabled={currentLocked || saving}><option value="">Choose invoice to pay</option>{docs.filter(doc => doc.kind === 'Invoice').map(doc => <option key={doc.id} value={doc.id}>{doc.number} · {doc.customer.name} · Balance {money(calculate(doc.items, doc.vatRegistered, doc.vatRate, doc.vatInclusive).total - doc.amountPaid)}</option>)}</select><button className="outline-gold" onClick={() => setShowPayment(true)} disabled={currentLocked || saving}><Plus size={15}/> Record Payment</button></div>}
        </div>
        <div className="editor-section items-section"><div className="section-title"><Coins size={18}/><h3>Service Items</h3><div className="section-actions"><button className="outline-gold" onClick={() => updateCurrent({ items: [...current.items, newItem()] })} disabled={currentLocked}><Plus size={15}/> Add Item</button><select className="catalog-select" aria-label="Add from service catalogue" value="" disabled={currentLocked} onChange={event => { const service = services.find(item => item.id === event.target.value); if (service) updateCurrent({ items: [...current.items, { ...newItem(), description: service.description || service.name, category: service.category, unitPrice: service.defaultPrice, vat: service.vatTreatment === 'taxable' }] }) }}><option value="">+ From Catalogue</option>{services.filter(service => service.active).map(service => <option key={service.id} value={service.id}>{service.name}</option>)}</select><button className="outline-gold" onClick={() => { setServiceDraft({ id: '', name: '', category: 'Other Services', description: '', defaultPrice: 0, vatTreatment: 'taxable', active: true }); setShowServices(true) }}><Settings size={14}/> Catalogue</button></div></div>
          <div className="items-table-wrap"><table className="items-table"><thead><tr><th>#</th><th>Description</th><th>Qty</th><th>Unit Price (N$)</th><th>Disc %</th><th>VAT</th><th>Amount (N$)</th><th aria-label="Actions"/></tr></thead><tbody>{current.items.map((item, index) => <tr key={item.id}><td>{index + 1}</td><td><input aria-label={`Item ${index + 1} description`} value={item.description} placeholder="Service description" onChange={event => updateItem(item.id, { description: event.target.value })} disabled={currentLocked}/></td><td><input aria-label={`Item ${index + 1} quantity`} type="number" min="0.01" step="0.01" value={item.quantity} onChange={event => updateItem(item.id, { quantity: Number(event.target.value) })} disabled={currentLocked}/></td><td><input aria-label={`Item ${index + 1} unit price`} type="number" min="0" step="0.01" value={item.unitPrice} onChange={event => updateItem(item.id, { unitPrice: Number(event.target.value) })} disabled={currentLocked}/></td><td><input aria-label={`Item ${index + 1} discount`} type="number" min="0" max="100" value={item.discount} onChange={event => updateItem(item.id, { discount: Math.min(100, Math.max(0, Number(event.target.value))) })} disabled={currentLocked}/></td><td><input aria-label={`Item ${index + 1} VAT taxable`} type="checkbox" checked={item.vat} onChange={event => updateItem(item.id, { vat: event.target.checked })} disabled={currentLocked}/></td><td className="amount-cell">{money(lineNet(item))}</td><td><button className="delete-item" aria-label={`Remove item ${index + 1}`} onClick={() => updateCurrent({ items: current.items.filter(row => row.id !== item.id) })} disabled={current.items.length === 1 || currentLocked}><Trash2 size={15}/></button></td></tr>)}</tbody></table></div>
          <div className="form-grid notes-totals"><label className="field notes-field"><span>Notes &amp; Terms</span><textarea rows={3} value={current.notes} placeholder="Payment instructions, terms or other notes" onChange={event => updateCurrent({ notes: event.target.value })} disabled={currentLocked}/></label><div className="totals-box"><div><span>Subtotal</span><strong>{money(totals.subtotal)}</strong></div>{current.vatRegistered && <div><span>VAT ({current.vatRate}%)</span><strong>{money(totals.vat)}</strong></div>}<div className="grand-total"><span>Grand Total</span><strong>{money(totals.total)}</strong></div>{current.kind === 'Invoice' && <div className="remaining-line"><span>Balance due</span><strong>{money(Math.max(0, totals.total - current.amountPaid))}</strong></div>}</div></div>
          <div className="signature-editor"><Field label="Signatory name" value={current.signatureName || ''} onChange={value => updateCurrent({ signatureName: value })} placeholder="Authorized representative" disabled={currentLocked}/><label className="field signature-file-field"><span>Signature image (PNG/JPEG, max 2 MB)</span><input aria-label="Upload signature image" type="file" accept="image/png,image/jpeg" onChange={uploadSignature} disabled={currentLocked || saving}/></label>{signatureImage.error && current.signatureStoragePath ? <small className="storage-warning" role="status">The saved signature image could not be loaded. Re-upload it or check Firebase Storage access.</small> : current.signatureStoragePath && <small>Signature image loaded. Save the document to preserve it with this record.</small>}{stampImage.error && !stampImage.usedFallback && <small className="storage-warning" role="status">The saved company stamp could not be loaded. Check Firebase Storage access or re-upload the stamp in Settings.</small>}</div>
          <div className="editor-bottom-actions">{current.kind !== 'Receipt' && <><button className="secondary-action" onClick={() => saveDoc(false)} disabled={saving || currentLocked}><FileText size={15}/> Save Draft</button><button className="primary-action" onClick={() => saveDoc(true)} disabled={saving || currentLocked}><Check size={16}/> Save &amp; Issue</button></>}{current.kind === 'Quotation' && current.status === 'Issued' && <button className="secondary-action" onClick={markQuoteAccepted} disabled={saving}>Mark Accepted</button>}{current.kind === 'Quotation' && current.status === 'Accepted' && <button className="secondary-action" onClick={convertQuote}>Convert to Invoice</button>}</div>
        </div>
      </section>

      <section className={`panel preview-panel ${mobilePreview ? 'preview-expanded' : ''}`}>
        <div className="preview-heading"><h2><span className="eye-mark">◉</span> Live Preview – {current.kind}</h2><button className="preview-expand" onClick={() => setMobilePreview(!mobilePreview)} aria-label="Expand preview"><MoreHorizontal size={20}/></button></div>
        <article className="paper-preview" id="document-preview"><div className="paper-brand-banner"><div className="brand-crop paper-brand-large" role="img" aria-label="Independence View Loft Tours and Shuttle logo"><img src="/company-logo.jpg" alt="" /></div><div className="paper-company-strip"><strong>{documentCompany.businessName}</strong><span>{documentCompany.phone || 'Telephone not set'}</span><span>{documentCompany.email || 'Email not set'}</span><span>{documentCompany.address || 'Business address not set'}</span></div></div><div className="paper-parties"><div className="bill-to"><strong>BILL TO</strong><b>{current.customer.company || current.customer.name || 'Customer / Company'}</b><span>{current.customer.name && current.customer.company ? current.customer.name : ''}</span><span>{current.customer.address || 'Customer address'}</span><span>{current.customer.email || 'Customer email'}</span><span>{current.customer.phone || 'Customer phone'}</span>{current.kind === 'Receipt' && <span>Related invoice: {relatedInvoiceLabel}</span>}</div><div className="paper-title-row"><h3>{current.kind.toUpperCase()}</h3><div className="paper-meta"><span><b>{current.kind} No:</b> {current.number || 'Assigned on save'}</span><span><b>Date:</b> {dateLabel(current.date)}</span>{current.kind !== 'Receipt' && <span><b>{current.kind === 'Quotation' ? 'Valid Until' : 'Due Date'}:</b> {dateLabel(current.dueDate)}</span>}</div></div></div><table className="paper-table"><thead><tr><th>#</th><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>{current.items.map((item, i) => <tr key={item.id}><td>{i + 1}</td><td>{item.description || 'Service description'}</td><td>{item.quantity}</td><td>{money(item.unitPrice)}</td><td>{money(lineNet(item))}</td></tr>)}</tbody></table><div className="paper-total"><div><span>Subtotal</span><b>{money(totals.subtotal)}</b></div>{current.vatRegistered && <div><span>VAT ({current.vatRate}%)</span><b>{money(totals.vat)}</b></div>}<div className="paper-grand"><span>Grand Total</span><b>{money(totals.total)}</b></div>{current.kind === 'Invoice' && <div><span>Amount paid</span><b>{money(current.amountPaid)}</b></div>}</div><div className="paper-bottom"><section className="paper-bank-details"><b>BANK DETAILS</b><span>Account Name: {documentCompany.accountName || 'Not set'}</span><span>Bank: {documentCompany.bank || 'Not set'}</span><span>Account No: {documentCompany.accountNumber || 'Not set'}</span><span>Branch: {documentCompany.branch || 'Not set'}</span><span>Branch Code: {documentCompany.branchCode || 'Not set'}</span><span>SWIFT: {documentCompany.swift || 'Not set'}</span>{current.kind === 'Receipt' && <span>Payment Method: {current.paymentMethod || 'Not set'}</span>}</section><section className="paper-signature-card"><b>SIGNATURE &amp; COMPANY STAMP</b><div className="signature-stage">{signatureImage.url ? <img className="signature-image" src={signatureImage.url} alt="Uploaded authorized signature"/> : <span className="signature-placeholder">Signature image or handwritten signature</span>}{stampImage.url ? <img className="company-stamp-image" src={stampImage.url} alt="Company stamp over the signature"/> : <span className="company-stamp-placeholder">Company stamp</span>}</div><span className="signature-name-preview">Signature: {current.signatureName || 'Authorized representative'}</span><span>Date: {dateLabel(current.date)}</span></section></div><section className="paper-notes"><b>Notes &amp; Terms</b><span>{current.notes || documentCompany.paymentTerms}</span></section>{current.kind === 'Quotation' && <div className="acceptance-box"><b>Customer acceptance</b><span>I accept this quotation and the terms above.</span><span>Signature: _________________________________ &nbsp; Date: ______________</span></div>}<footer className="paper-footer">Thank you for your business · {settings.businessName}</footer></article>
        <div className="preview-actions">{current.kind !== 'Receipt' && <><button className="primary-action" onClick={() => saveDoc(false)} disabled={saving || currentLocked}><FileText size={15}/> Save Draft</button><button className="gold-action" onClick={() => saveDoc(true)} disabled={saving || currentLocked}><Check size={15}/> Save &amp; Issue</button></>}<button className="action-outline" onClick={downloadPdf}><Download size={15}/> PDF</button><button className="action-outline print-action" onClick={() => window.print()}><Printer size={15}/> Print</button><button className="action-outline share-action" onClick={sharePdf}><Share2 size={15}/> Share</button><button className="action-outline" onClick={clearForm}><Trash2 size={15}/> Clear</button></div>
      </section>
    </section>
    {notice && <div className="toast-message" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notification"><X size={15}/></button></div>}
    {showServices && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) { setShowServices(false); setServiceDraft(null) } }}><section className="modal-card settings-modal" role="dialog" aria-modal="true" aria-labelledby="services-title"><div className="modal-header"><div><h2 id="services-title">Service Catalogue</h2><p>Manage service names, categories, default prices and VAT treatment.</p></div><button className="icon-button" onClick={() => { setShowServices(false); setServiceDraft(null) }} aria-label="Close services"><X/></button></div><div className="settings-scroll">{serviceDraft && <div className="service-edit-form"><h3>{serviceDraft.id ? 'Edit service' : 'Add service'}</h3><div className="form-grid"><Field label="Service name" value={serviceDraft.name} onChange={value => setServiceDraft(draft => draft ? { ...draft, name: value } : draft)}/><Field label="Category" value={serviceDraft.category} onChange={value => setServiceDraft(draft => draft ? { ...draft, category: value } : draft)}/><Field label="Description" value={serviceDraft.description} onChange={value => setServiceDraft(draft => draft ? { ...draft, description: value } : draft)}/><Field label="Default price (N$)" type="number" value={serviceDraft.defaultPrice} onChange={value => setServiceDraft(draft => draft ? { ...draft, defaultPrice: Math.max(0, Number(value)) } : draft)}/><label className="field"><span>VAT treatment</span><select value={serviceDraft.vatTreatment} onChange={event => setServiceDraft(draft => draft ? { ...draft, vatTreatment: event.target.value === 'exempt' ? 'exempt' : 'taxable' } : draft)}><option value="taxable">Taxable</option><option value="exempt">Exempt</option></select></label></div><div className="service-form-actions"><button className="action-outline" onClick={() => setServiceDraft(null)}>Cancel</button><button className="primary-action" onClick={commitService} disabled={saving}>Save Service</button></div></div>}<div className="service-admin-list">{services.map(service => <div key={service.id} className="service-admin-row"><span><b>{service.name}</b><small>{service.category} · {money(service.defaultPrice)} · {service.vatTreatment}</small></span><button className="outline-gold" onClick={() => setServiceDraft(service)}>Edit</button><button className="action-outline" onClick={() => void toggleService(service)} disabled={saving}>{service.active ? 'Deactivate' : 'Activate'}</button></div>)}</div></div><div className="modal-footer"><button className="outline-gold" onClick={() => setServiceDraft({ id: '', name: '', category: 'Other Services', description: '', defaultPrice: 0, vatTreatment: 'taxable', active: true })}><Plus size={15}/> Add Service</button><button className="primary-action" onClick={() => { setShowServices(false); setServiceDraft(null) }}>Done</button></div></section></div>}
    {showSettings && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowSettings(false) }}><section className="modal-card settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title"><div className="modal-header"><div><h2 id="settings-title">Company Settings</h2><p>These details appear on newly created documents.</p></div><button className="icon-button" onClick={() => setShowSettings(false)} aria-label="Close settings"><X/></button></div><div className="settings-scroll"><h3>Company information</h3><div className="form-grid"><SettingField label="Business name" field="businessName" settings={settings} setSettings={setSettings}/><SettingField label="Trading name" field="tradingName" settings={settings} setSettings={setSettings}/><SettingField label="Physical address" field="address" settings={settings} setSettings={setSettings}/><SettingField label="Postal address" field="postalAddress" settings={settings} setSettings={setSettings}/><SettingField label="Telephone" field="phone" settings={settings} setSettings={setSettings}/><SettingField label="Email" field="email" settings={settings} setSettings={setSettings}/><SettingField label="Website" field="website" settings={settings} setSettings={setSettings}/><SettingField label="Registration number" field="registration" settings={settings} setSettings={setSettings}/><SettingField label="VAT number" field="vatNumber" settings={settings} setSettings={setSettings}/></div><label className="field stamp-upload-field"><span>Company stamp image (PNG or JPEG, max 2 MB)</span><input type="file" accept="image/png,image/jpeg" onChange={uploadCompanyStamp} disabled={saving}/></label>{settingsStampImage.url && <div className="stamp-settings-preview"><img src={settingsStampImage.url} alt="Current company stamp"/><button className="action-outline" onClick={removeCompanyStamp} disabled={saving}>Remove stamp</button></div>}{settingsStampImage.usedFallback && <p className="storage-warning" role="status">Firebase Storage could not load the saved stamp. The supplied stamp is shown as a fallback; check Storage Rules or upload it again.</p>}{settingsStampImage.error && !settingsStampImage.usedFallback && <p className="storage-warning" role="status">The saved stamp cannot be read. Check Firebase Storage rules or upload it again.</p>}<h3>Banking information</h3><div className="form-grid"><SettingField label="Account name" field="accountName" settings={settings} setSettings={setSettings}/><SettingField label="Bank" field="bank" settings={settings} setSettings={setSettings}/><SettingField label="Account number" field="accountNumber" settings={settings} setSettings={setSettings}/><SettingField label="Branch" field="branch" settings={settings} setSettings={setSettings}/><SettingField label="Branch code" field="branchCode" settings={settings} setSettings={setSettings}/><SettingField label="SWIFT code" field="swift" settings={settings} setSettings={setSettings}/></div><h3>Tax &amp; payment terms</h3><label className="toggle-row" htmlFor="vat-registered"><input id="vat-registered" type="checkbox" checked={settings.vatRegistered} onChange={event => setSettings({ ...settings, vatRegistered: event.target.checked })}/> VAT registered</label><div className="form-grid"><Field label="VAT rate (%)" type="number" value={settings.vatRate} onChange={value => setSettings({ ...settings, vatRate: Math.max(0, Number(value)) })}/><label className="field"><span>Pricing method</span><select value={settings.vatInclusive ? 'inclusive' : 'exclusive'} onChange={event => setSettings({ ...settings, vatInclusive: event.target.value === 'inclusive' })}><option value="exclusive">VAT exclusive</option><option value="inclusive">VAT inclusive</option></select></label><Field label="Default payment terms" value={settings.paymentTerms} onChange={value => setSettings({ ...settings, paymentTerms: value })}/></div><h3>Document numbering</h3><div className="form-grid"><SettingField label="Invoice prefix" field="invoicePrefix" settings={settings} setSettings={setSettings}/><SettingField label="Quotation prefix" field="quotationPrefix" settings={settings} setSettings={setSettings}/><SettingField label="Receipt prefix" field="receiptPrefix" settings={settings} setSettings={setSettings}/><Field label="Invoice starting sequence" type="number" value={settings.invoiceSequence} onChange={value => setSettings({ ...settings, invoiceSequence: Math.max(1, Number(value)) })}/><Field label="Quotation starting sequence" type="number" value={settings.quotationSequence} onChange={value => setSettings({ ...settings, quotationSequence: Math.max(1, Number(value)) })}/><Field label="Receipt starting sequence" type="number" value={settings.receiptSequence} onChange={value => setSettings({ ...settings, receiptSequence: Math.max(1, Number(value)) })}/></div><p className="local-note">Settings and documents are stored only in this browser. Add no real banking data to shared devices.</p></div><div className="modal-footer"><button className="primary-action" onClick={commitSettings} disabled={saving}>Save Settings</button></div></section></div>}
    {showCustomers && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowCustomers(false) }}><section className="modal-card customer-modal" role="dialog" aria-modal="true" aria-labelledby="customers-title"><div className="modal-header"><div><h2 id="customers-title">Customer Directory</h2><p>{customers.length} customers in the Firestore directory</p></div><button className="icon-button" onClick={() => setShowCustomers(false)} aria-label="Close directory"><X/></button></div><label className="search-box customer-directory-search"><Search size={16}/><input aria-label="Search customers" value={customerSearch} onChange={event => setCustomerSearch(event.target.value)} placeholder="Search customers by name, company or email…" /></label><div className="customer-directory-list">{matchingCustomers.length ? matchingCustomers.map(customer => { const customerDocs = docs.filter(doc => doc.customer.id === customer.id || doc.customer.name === customer.name); const customerInvoices = customerDocs.filter(doc => doc.kind === 'Invoice' && !['Cancelled', 'Void'].includes(doc.status)); const invoiced = customerInvoices.reduce((sum, doc) => sum + calculate(doc.items, doc.vatRegistered, doc.vatRate, doc.vatInclusive).total, 0); const received = customerInvoices.reduce((sum, doc) => sum + doc.amountPaid, 0); return <button key={customer.id} onClick={() => { if (!currentLocked) updateCurrent({ customer }); setShowCustomers(false) }} disabled={currentLocked}><span className="customer-initial">{customer.name.slice(0, 1).toUpperCase()}</span><span><b>{customer.name}</b><small>{customer.company || 'Individual customer'} · {customer.email || 'No email'} · {customerDocs.length} documents</small><small>Invoiced {money(invoiced)} · Received {money(received)} · Balance {money(Math.max(0, invoiced - received))}</small></span><ChevronDown size={15}/></button> }) : <p>No customers match this search. Add a customer from the document form.</p>}</div><div className="modal-footer"><button className="primary-action" onClick={() => setShowCustomers(false)}>Done</button></div></section></div>}
    {showPayment && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowPayment(false) }}><section className="modal-card payment-modal" role="dialog" aria-modal="true" aria-labelledby="payment-title"><div className="modal-header"><div><h2 id="payment-title">Record Payment</h2><p>Record an actual payment to create a linked receipt.</p></div><button className="icon-button" onClick={() => setShowPayment(false)} aria-label="Close payment"><X/></button></div><div className="form-grid"><Field label="Amount received (N$)" type="number" value={paymentAmount} onChange={setPaymentAmount}/><label className="field"><span>Payment method</span><select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}><option>Cash</option><option>Bank Transfer</option><option>Card</option></select></label></div><div className="modal-footer"><button className="action-outline" onClick={() => setShowPayment(false)}>Cancel</button><button className="primary-action" onClick={createReceipt}><ReceiptText size={15}/> Save Payment &amp; Receipt</button></div></section></div>}
  </main>
}

function StatCard({ icon, title, count, label, value, foot, gold = false }: { icon?: React.ReactNode; title: string; count?: number; label?: string; value: string; foot?: React.ReactNode; gold?: boolean }) {
  return <article className={`stat-card ${gold ? 'stat-gold' : ''} ${count === undefined ? 'stat-total' : ''}`}><div className="stat-icon">{icon || <Coins size={24}/>}</div><div className="stat-primary"><h2>{title}</h2>{count !== undefined && <strong>{count}</strong>}</div><div className="stat-secondary">{count === undefined ? <span>{title}</span> : label && <span>{label}</span>}<strong>{value}</strong>{foot && <small>{foot}</small>}</div></article>
}
function SettingField({ label, field, settings, setSettings }: { label: string; field: keyof SettingsData; settings: SettingsData; setSettings: (value: SettingsData) => void }) {
  return <Field label={label} value={String(settings[field] ?? '')} onChange={value => setSettings({ ...settings, [field]: field === 'vatRate' ? Number(value) : value })}/>
}
