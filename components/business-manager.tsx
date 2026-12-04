'use client'

import { useEffect, useMemo, useState } from 'react'
import { jsPDF } from 'jspdf'
import {
  CalendarDays, Check, ChevronDown, Clock3, Coins, Download, FileCheck2, FilePlus2,
  FileText, History, Landmark, Mail, MapPin, Menu, MoreHorizontal, Plus, Printer,
  ReceiptText, Search, Settings, Share2, Trash2, Users, X,
} from 'lucide-react'

type DocKind = 'Invoice' | 'Quotation' | 'Receipt'
type DocStatus = 'Draft' | 'Issued' | 'Paid' | 'Partially paid' | 'Unpaid' | 'Overdue' | 'Cancelled' | 'Void' | 'Accepted' | 'Rejected' | 'Expired'
type Customer = { id: string; name: string; company: string; phone: string; email: string; address: string; attention: string; title?: string }
type Item = { id: string; description: string; quantity: number; unitPrice: number; discount: number; vat: boolean }
type BusinessDoc = { id: string; kind: DocKind; number: string; date: string; dueDate: string; customer: Customer; items: Item[]; notes: string; status: DocStatus; amountPaid: number; reference: string; paymentMethod?: string; relatedInvoice?: string; vatRegistered: boolean; vatRate: number; vatInclusive: boolean }
type SettingsData = { businessName: string; tradingName: string; address: string; postalAddress: string; phone: string; email: string; website: string; registration: string; vatNumber: string; accountName: string; bank: string; accountNumber: string; branch: string; branchCode: string; swift: string; vatRegistered: boolean; vatRate: number; vatInclusive: boolean; paymentTerms: string; invoicePrefix: string; quotationPrefix: string; receiptPrefix: string; invoiceSequence: number; quotationSequence: number; receiptSequence: number }

const STORE = 'independence-business-manager-v1'
const today = new Date().toISOString().slice(0, 10)
const emptyCustomer: Customer = { id: '', name: '', company: '', phone: '', email: '', address: '', attention: '' }
const defaultSettings: SettingsData = { businessName: 'Independence View Loft Tours and Shuttle', tradingName: 'Independence View Loft', address: '', postalAddress: '', phone: '', email: '', website: '', registration: '', vatNumber: '', accountName: '', bank: '', accountNumber: '', branch: '', branchCode: '', swift: '', vatRegistered: false, vatRate: 15, vatInclusive: false, paymentTerms: 'Payment due within 7 days.', invoicePrefix: 'INV', quotationPrefix: 'QTN', receiptPrefix: 'RCP', invoiceSequence: 1, quotationSequence: 1, receiptSequence: 1 }
const serviceCatalog = ['Accommodation / Airbnb', 'Airport Transfers', 'Shuttle Services', 'Vehicle Hire', 'Fleet Transportation', 'Tourism and Excursions', 'Other Services']
const newItem = (): Item => ({ id: crypto.randomUUID(), description: '', quantity: 1, unitPrice: 0, discount: 0, vat: true })
const money = (n: number) => `N$ ${n.toLocaleString('en-NA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const dateLabel = (value: string) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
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
const nextDocumentNumber = (kind: DocKind, docs: BusinessDoc[], settings: SettingsData) => {
  const prefix = kind === 'Invoice' ? settings.invoicePrefix : kind === 'Quotation' ? settings.quotationPrefix : settings.receiptPrefix
  const start = kind === 'Invoice' ? settings.invoiceSequence : kind === 'Quotation' ? settings.quotationSequence : settings.receiptSequence
  const highest = docs.filter(doc => doc.kind === kind).reduce((max, doc) => Math.max(max, Number(doc.number.match(/(\d+)$/)?.[1] ?? 0)), 0)
  return `${prefix}-${today.slice(0, 4)}-${String(Math.max(start, highest + 1)).padStart(4, '0')}`
}
const seedData = () => {
  const customers: Customer[] = [
    { id: 'c1', name: 'Namibia Travel Co.', company: 'Namibia Travel Co.', phone: '+264 81 000 0001', email: 'travel@example.com', address: 'Windhoek, Namibia', attention: '' },
    { id: 'c2', name: 'Sahara Energy Resources', company: 'Sahara Energy Resources DMCC', phone: '+264 81 000 0002', email: 'accounts@example.com', address: 'Windhoek, Namibia', attention: '' },
    { id: 'c3', name: 'Kalahari Adventures', company: 'Kalahari Adventures', phone: '+264 81 000 0003', email: 'hello@example.com', address: 'Windhoek, Namibia', attention: '' },
  ]
  const record = (kind: DocKind, number: string, date: string, customer: Customer, amount: number, status: DocStatus, paid = 0): BusinessDoc => ({ id: crypto.randomUUID(), kind, number, date, dueDate: date, customer, items: [{ id: crypto.randomUUID(), description: kind === 'Receipt' ? 'Payment received' : 'Airport transfer', quantity: 1, unitPrice: amount, discount: 0, vat: false }], notes: '', status, amountPaid: paid, reference: '', vatRegistered: false, vatRate: 15, vatInclusive: false })
  return { customers, docs: [record('Invoice', 'INV-2026-0024', '2026-12-02', customers[0], 7800, 'Paid', 7800), record('Quotation', 'QTN-2026-0018', '2026-12-01', customers[2], 12500, 'Accepted'), record('Invoice', 'INV-2026-0023', '2026-11-29', customers[1], 5250, 'Partially paid', 2500), record('Receipt', 'RCP-2026-0016', '2026-11-29', customers[1], 2500, 'Issued'), record('Quotation', 'QTN-2026-0017', '2026-11-27', customers[0], 6900, 'Issued')] }
}

function BrandLogo({ small = false }: { small?: boolean }) {
  return <div className={`brand-crop ${small ? 'brand-crop-small' : ''}`} role="img" aria-label="Independence View Loft Tours and Shuttle logo"><img src="/dashboard-reference.png" alt="" /></div>
}
function StatusPill({ status }: { status: DocStatus }) {
  return <span className={`status-pill status-${status.toLowerCase().replaceAll(' ', '-')}`}>{status}</span>
}
function Field({ label, value, onChange, placeholder = '', type = 'text', required = false }: { label: string; value: string | number; onChange: (value: string) => void; placeholder?: string; type?: string; required?: boolean }) {
  return <label className="field"><span>{label}{required && <b className="required"> *</b>}</span><input type={type} value={value} placeholder={placeholder} onChange={event => onChange(event.target.value)} /></label>
}

export function BusinessManager() {
  const [docs, setDocs] = useState<BusinessDoc[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [settings, setSettings] = useState<SettingsData>(defaultSettings)
  const [current, setCurrent] = useState<BusinessDoc>(() => ({ id: crypto.randomUUID(), kind: 'Invoice', number: 'INV-2026-0001', date: today, dueDate: '', customer: emptyCustomer, items: [newItem()], notes: '', status: 'Draft', amountPaid: 0, reference: '', vatRegistered: false, vatRate: 15, vatInclusive: false }))
  const [loaded, setLoaded] = useState(false)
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
    try {
      const saved = localStorage.getItem(STORE)
      if (saved) {
        const parsed = JSON.parse(saved)
        const savedDocs = parsed.docs ?? []
        const savedSettings = { ...defaultSettings, ...parsed.settings }
        setDocs(savedDocs); setCustomers(parsed.customers ?? []); setSettings(savedSettings)
        setCurrent(value => ({ ...value, number: nextDocumentNumber(value.kind, savedDocs, savedSettings), vatRegistered: savedSettings.vatRegistered, vatRate: savedSettings.vatRate, vatInclusive: savedSettings.vatInclusive }))
      } else {
        const seed = seedData(); setDocs(seed.docs); setCustomers(seed.customers)
        setCurrent(value => ({ ...value, number: nextDocumentNumber(value.kind, seed.docs, defaultSettings) }))
      }
    } catch { const seed = seedData(); setDocs(seed.docs); setCustomers(seed.customers); setCurrent(value => ({ ...value, number: nextDocumentNumber(value.kind, seed.docs, defaultSettings) })) }
    setLoaded(true)
  }, [])
  useEffect(() => { if (loaded) localStorage.setItem(STORE, JSON.stringify({ docs, customers, settings })) }, [docs, customers, settings, loaded])

  const totals = useMemo(() => calculate(current.items, current.vatRegistered, current.vatRate, current.vatInclusive), [current.items, current.vatRegistered, current.vatRate, current.vatInclusive])
  const history = useMemo(() => docs.filter(doc => {
    const text = `${doc.number} ${doc.customer.name} ${doc.customer.company}`.toLowerCase()
    return text.includes(search.toLowerCase()) && (kindFilter === 'All types' || doc.kind === kindFilter) && (statusFilter === 'All status' || docStatus(doc) === statusFilter) && (!dateFilter || doc.date === dateFilter)
  }).sort((a, b) => b.date.localeCompare(a.date)), [docs, search, kindFilter, statusFilter])
  const liveStats = useMemo(() => {
    const validInvoices = docs.filter(doc => doc.kind === 'Invoice' && !['Cancelled', 'Void'].includes(doc.status))
    const validQuotes = docs.filter(doc => doc.kind === 'Quotation' && !['Cancelled', 'Void'].includes(doc.status))
    const validReceipts = docs.filter(doc => doc.kind === 'Receipt' && doc.status !== 'Void')
    const amount = (doc: BusinessDoc) => calculate(doc.items, doc.vatRegistered, doc.vatRate, doc.vatInclusive).total
    return { invoices: validInvoices, quotes: validQuotes, receipts: validReceipts, invoiceValue: validInvoices.reduce((sum, doc) => sum + amount(doc), 0), quotedValue: validQuotes.reduce((sum, doc) => sum + amount(doc), 0), received: validInvoices.reduce((sum, doc) => sum + doc.amountPaid, 0), outstanding: validInvoices.reduce((sum, doc) => sum + Math.max(0, amount(doc) - doc.amountPaid), 0) }
  }, [docs])
  const currentStatus = docStatus(current)

  function updateCurrent(patch: Partial<BusinessDoc>) { setCurrent(value => ({ ...value, ...patch })) }
  function setKind(kind: DocKind) {
    setCurrent(value => ({ ...value, id: crypto.randomUUID(), kind, number: nextDocumentNumber(kind, docs, settings), status: 'Draft', amountPaid: 0, relatedInvoice: '', vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive, items: value.items.length ? value.items : [newItem()] }))
  }
  function updateItem(id: string, patch: Partial<Item>) { updateCurrent({ items: current.items.map(item => item.id === id ? { ...item, ...patch } : item) }) }
  function saveDoc(issue: boolean) {
    if (docs.some(doc => doc.id === current.id && doc.status !== 'Draft')) { setNotice('Issued records are preserved. Choose Clear Form to start a separate document.'); return }
    if (!current.customer.name.trim()) { setNotice('Add a customer name before saving.'); return }
    if (current.kind !== 'Receipt' && current.items.every(item => !item.description.trim())) { setNotice('Add at least one service before saving.'); return }
    const status: DocStatus = issue ? (current.kind === 'Invoice' ? (current.amountPaid >= totals.total && totals.total > 0 ? 'Paid' : current.amountPaid > 0 ? 'Partially paid' : 'Issued') : 'Issued') : 'Draft'
    const record = { ...current, status }
    setDocs(previous => previous.some(doc => doc.id === record.id) ? previous.map(doc => doc.id === record.id ? record : doc) : [record, ...previous])
    updateCurrent({ status }); setNotice(issue ? `${current.kind} ${current.number} issued and saved on this device.` : 'Draft saved on this device.')
  }
  function saveCustomer() {
    if (!current.customer.name.trim()) { setNotice('Enter a customer name first.'); return }
    const customer = { ...current.customer, id: current.customer.id || crypto.randomUUID() }
    setCustomers(previous => previous.some(item => item.id === customer.id) ? previous.map(item => item.id === customer.id ? customer : item) : [customer, ...previous])
    updateCurrent({ customer }); setNotice(`${customer.name} saved to the customer directory.`)
  }
  function createReceipt() {
    const amount = Number(paymentAmount)
    if (!Number.isFinite(amount) || amount <= 0) { setNotice('Enter a payment amount greater than zero.'); return }
    if (!current.relatedInvoice) { setNotice('Select the invoice this payment is for.'); return }
    const invoice = docs.find(doc => doc.id === current.relatedInvoice)
    if (!invoice) { setNotice('The selected invoice could not be found.'); return }
    const due = calculate(invoice.items, invoice.vatRegistered, invoice.vatRate, invoice.vatInclusive).total - invoice.amountPaid
    if (amount > due) { setNotice(`Payment exceeds the remaining invoice balance of ${money(due)}.`); return }
    const receipt: BusinessDoc = { ...current, kind: 'Receipt', number: nextDocumentNumber('Receipt', docs, settings), date: today, customer: invoice.customer, items: [{ id: crypto.randomUUID(), description: `Payment for ${invoice.number}`, quantity: 1, unitPrice: amount, discount: 0, vat: false }], amountPaid: amount, status: 'Issued', paymentMethod, relatedInvoice: invoice.number, vatRegistered: false }
    setDocs(previous => [receipt, ...previous.map(doc => doc.id === invoice.id ? { ...doc, amountPaid: doc.amountPaid + amount } : doc)])
    setCurrent(receipt); setShowPayment(false); setNotice(`Receipt ${receipt.number} recorded against ${invoice.number}.`)
  }
  function markQuoteAccepted() {
    const accepted = { ...(docs.find(doc => doc.id === current.id) ?? current), status: 'Accepted' as const }
    setCurrent(accepted)
    setDocs(previous => previous.some(doc => doc.id === current.id) ? previous.map(doc => doc.id === current.id ? accepted : doc) : [accepted, ...previous])
    setNotice('Quotation marked accepted and saved on this device.')
  }
  function convertQuote() {
    if (current.kind !== 'Quotation' || current.status !== 'Accepted') { setNotice('Mark this quotation as Accepted before converting it.'); return }
    setCurrent({ ...current, id: crypto.randomUUID(), kind: 'Invoice', number: nextDocumentNumber('Invoice', docs, settings), date: today, dueDate: '', status: 'Draft', amountPaid: 0, reference: current.number })
    setNotice('Quotation copied to a new invoice draft. The original quotation is preserved.')
  }
  function clearForm() {
    const kind = current.kind
    setCurrent({ id: crypto.randomUUID(), kind, number: nextDocumentNumber(kind, docs, settings), date: today, dueDate: '', customer: emptyCustomer, items: [newItem()], notes: '', status: 'Draft', amountPaid: 0, reference: '', vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive })
    setNotice('Started a new document.')
  }
  async function downloadPdf() {
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
    const navy = '#102A4C', gold = '#D49A19'
    pdf.setFillColor(navy); pdf.rect(0, 0, 210, 7, 'F')
    try {
      const logo = new Image()
      logo.src = '/dashboard-reference.png'
      await logo.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 450; canvas.height = 200
      const context = canvas.getContext('2d')
      context?.drawImage(logo, 50, 4, 225, 100, 0, 0, 450, 200)
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 15, 10, 48, 21)
    } catch { /* Continue with the document if the optional logo asset cannot be decoded. */ }
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.setTextColor(navy)
    pdf.text(settings.businessName.toUpperCase(), 69, 19, { maxWidth: 125 })
    pdf.setFontSize(9); pdf.setTextColor(70)
    pdf.text([settings.address || 'Business address not set', settings.phone || 'Telephone not set', settings.email || 'Email not set', settings.vatRegistered && settings.vatNumber ? `VAT No: ${settings.vatNumber}` : ''].filter(Boolean), 69, 25)
    pdf.setFillColor(gold); pdf.rect(15, 52, 180, 11, 'F'); pdf.setTextColor(255); pdf.setFontSize(16)
    pdf.text(current.kind.toUpperCase(), 19, 60)
    pdf.setTextColor(30); pdf.setFontSize(10); pdf.setFont('helvetica', 'bold')
    pdf.text(`${current.kind} No:`, 15, 73); pdf.setFont('helvetica', 'normal'); pdf.text(current.number, 46, 73)
    pdf.setFont('helvetica', 'bold'); pdf.text('Date:', 15, 80); pdf.setFont('helvetica', 'normal'); pdf.text(dateLabel(current.date), 46, 80)
    pdf.setFont('helvetica', 'bold'); pdf.text(current.kind === 'Quotation' ? 'Valid until:' : current.kind === 'Invoice' ? 'Due date:' : 'Related invoice:', 15, 87)
    pdf.setFont('helvetica', 'normal'); pdf.text(current.kind === 'Quotation' ? dateLabel(current.dueDate) : current.kind === 'Invoice' ? dateLabel(current.dueDate) : current.relatedInvoice || '—', 46, 87)
    pdf.setFont('helvetica', 'bold'); pdf.text('BILL TO', 115, 73); pdf.setFont('helvetica', 'normal')
    pdf.text([current.customer.name || 'Customer name', current.customer.company, current.customer.address, current.customer.email].filter(Boolean), 115, 79)
    let y = 111
    pdf.setFillColor(navy); pdf.rect(15, y, 180, 10, 'F'); pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.text('DESCRIPTION', 19, y + 7); pdf.text('QTY', 130, y + 7); pdf.text('UNIT PRICE', 147, y + 7); pdf.text('AMOUNT', 177, y + 7)
    y += 10; pdf.setTextColor(35); pdf.setFont('helvetica', 'normal')
    current.items.filter(item => item.description).forEach(item => { if (y > 245) { pdf.addPage(); y = 20 }; const amount = lineNet(item); pdf.text(item.description.slice(0, 58), 19, y + 7); pdf.text(String(item.quantity), 130, y + 7); pdf.text(money(item.unitPrice), 147, y + 7); pdf.text(money(amount), 177, y + 7); pdf.setDrawColor(220); pdf.line(15, y + 10, 195, y + 10); y += 12 })
    y += 8; pdf.setFont('helvetica', 'bold'); pdf.text(`Subtotal: ${money(totals.subtotal)}`, 140, y, { align: 'right' }); y += 7
    if (current.vatRegistered) { pdf.text(`VAT (${current.vatRate}%): ${money(totals.vat)}`, 140, y, { align: 'right' }); y += 7 }
    pdf.setFillColor(navy); pdf.rect(122, y, 73, 12, 'F'); pdf.setTextColor(255); pdf.setFontSize(12); pdf.text(`TOTAL  ${money(totals.total)}`, 158, y + 8, { align: 'center' }); y += 23
    pdf.setTextColor(35); pdf.setFontSize(10); pdf.setFont('helvetica', 'bold'); pdf.text('PAYMENT & NOTES', 15, y); pdf.setFont('helvetica', 'normal'); y += 7
    pdf.text([settings.bank ? `Bank: ${settings.bank}` : '', settings.accountName ? `Account name: ${settings.accountName}` : '', settings.accountNumber ? `Account number: ${settings.accountNumber}` : '', current.kind === 'Receipt' ? `Payment method: ${current.paymentMethod || 'Not selected'}` : '', current.notes || settings.paymentTerms].filter(Boolean), 15, y)
    if (current.kind === 'Quotation') {
      y += 23
      if (y > 260) { pdf.addPage(); y = 25 }
      pdf.setFont('helvetica', 'bold'); pdf.text('CUSTOMER ACCEPTANCE', 15, y)
      pdf.setFont('helvetica', 'normal'); pdf.text('I accept this quotation and the terms above.', 15, y + 7)
      pdf.text('Signature: ______________________________     Date: ______________', 15, y + 16)
    }
    pdf.setDrawColor(gold); pdf.line(15, 282, 195, 282); pdf.setFontSize(8); pdf.text(settings.businessName, 105, 288, { align: 'center' })
    pdf.save(`${current.number}.pdf`)
  }
  function sharePdf() {
    void downloadPdf().then(() => setNotice('PDF downloaded. Attach it to a message to share.'))
  }

  return <main className="manager-shell">
    <header className="topbar">
      <div className="header-brand"><BrandLogo /><span className="header-divider" /><div><h1>Business Manager</h1><p>Invoices <i/> Quotations <i/> Receipts <i/> Customers <i/> Services</p></div></div>
      <div className="header-actions"><div className="today"><CalendarDays size={20}/><span>{new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</span></div><button className="top-button" onClick={() => setShowSettings(true)}><Settings size={17}/> Settings</button><button className="admin-button" onClick={() => setShowCustomers(true)}><span className="avatar">A</span><span>Administrator</span><ChevronDown size={15}/></button></div>
    </header>
    <div className="demo-banner"><span>DEMO DATA</span> Sample records are shown for layout preview. Saved documents stay in this browser only.</div>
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
        <div className="editor-section customer-section"><div className="section-title"><Users size={17}/><h3>Customer Details</h3><div className="section-actions"><button className="outline-gold" onClick={() => setCustomerSelect(!customerSelect)}><Users size={14}/> Select Customer <ChevronDown size={13}/></button><button className="outline-gold" onClick={saveCustomer}><Plus size={15}/> Save Customer</button></div></div>
          {customerSelect && <div className="customer-picker">{customers.length ? customers.map(customer => <button key={customer.id} onClick={() => { updateCurrent({ customer }); setCustomerSelect(false) }}>{customer.name}<small>{customer.company}</small></button>) : <span>No saved customers yet.</span>}</div>}
          <div className="form-grid"><Field label="Customer Name" required value={current.customer.name} placeholder="Customer or contact name" onChange={value => updateCurrent({ customer: { ...current.customer, name: value } })}/><Field label="Company / Organization" value={current.customer.company} placeholder="Company name" onChange={value => updateCurrent({ customer: { ...current.customer, company: value } })}/><Field label="Phone" value={current.customer.phone} placeholder="+264 ..." onChange={value => updateCurrent({ customer: { ...current.customer, phone: value } })}/><Field label="Email" value={current.customer.email} placeholder="name@example.com" onChange={value => updateCurrent({ customer: { ...current.customer, email: value } })}/><Field label="Position / Title" value={current.customer.title || ''} placeholder="Optional contact title" onChange={value => updateCurrent({ customer: { ...current.customer, title: value } })}/><Field label="Attention / Contact person" value={current.customer.attention} placeholder="Optional attention line" onChange={value => updateCurrent({ customer: { ...current.customer, attention: value } })}/><Field label="Physical address" value={current.customer.address} placeholder="Customer address" onChange={value => updateCurrent({ customer: { ...current.customer, address: value } })}/></div>
        </div>
        <div className="editor-section document-section"><div className="section-title"><FileText size={18}/><h3>{current.kind} Details</h3><span className="doc-state"><StatusPill status={currentStatus}/></span></div><div className="form-grid form-grid-three"><Field label={`${current.kind} No.`} value={current.number} onChange={value => updateCurrent({ number: value })}/><Field label="Document Date" type="date" value={current.date} onChange={value => updateCurrent({ date: value })}/>{current.kind === 'Receipt' ? <Field label="Related Invoice" value={current.relatedInvoice || ''} placeholder="Select an invoice below" onChange={value => updateCurrent({ relatedInvoice: value })}/> : <Field label={current.kind === 'Quotation' ? 'Valid Until' : 'Due Date'} type="date" value={current.dueDate} onChange={value => updateCurrent({ dueDate: value })}/>}<Field label="Reference" value={current.reference} placeholder="Optional reference" onChange={value => updateCurrent({ reference: value })}/></div>
          {current.kind === 'Receipt' && <div className="payment-row"><select aria-label="Invoice for receipt" value={current.relatedInvoice || ''} onChange={event => updateCurrent({ relatedInvoice: event.target.value })}><option value="">Choose invoice to pay</option>{docs.filter(doc => doc.kind === 'Invoice').map(doc => <option key={doc.id} value={doc.id}>{doc.number} · {doc.customer.name} · Balance {money(calculate(doc.items, doc.vatRegistered, doc.vatRate, doc.vatInclusive).total - doc.amountPaid)}</option>)}</select><button className="outline-gold" onClick={() => setShowPayment(true)}><Plus size={15}/> Record Payment</button></div>}
        </div>
        <div className="editor-section items-section"><div className="section-title"><Coins size={18}/><h3>Service Items</h3><div className="section-actions"><button className="outline-gold" onClick={() => updateCurrent({ items: [...current.items, newItem()] })}><Plus size={15}/> Add Item</button><select className="catalog-select" aria-label="Add from service catalogue" value="" onChange={event => { if (event.target.value) updateCurrent({ items: [...current.items, { ...newItem(), description: event.target.value }] }) }}><option value="">+ From Catalogue</option>{serviceCatalog.map(item => <option key={item}>{item}</option>)}</select></div></div>
          <div className="items-table-wrap"><table className="items-table"><thead><tr><th>#</th><th>Description</th><th>Qty</th><th>Unit Price (N$)</th><th>Disc %</th><th>VAT</th><th>Amount (N$)</th><th aria-label="Actions"/></tr></thead><tbody>{current.items.map((item, index) => <tr key={item.id}><td>{index + 1}</td><td><input aria-label={`Item ${index + 1} description`} value={item.description} placeholder="Service description" onChange={event => updateItem(item.id, { description: event.target.value })}/></td><td><input aria-label={`Item ${index + 1} quantity`} type="number" min="0.01" step="0.01" value={item.quantity} onChange={event => updateItem(item.id, { quantity: Number(event.target.value) })}/></td><td><input aria-label={`Item ${index + 1} unit price`} type="number" min="0" step="0.01" value={item.unitPrice} onChange={event => updateItem(item.id, { unitPrice: Number(event.target.value) })}/></td><td><input aria-label={`Item ${index + 1} discount`} type="number" min="0" max="100" value={item.discount} onChange={event => updateItem(item.id, { discount: Math.min(100, Math.max(0, Number(event.target.value))) })}/></td><td><input aria-label={`Item ${index + 1} VAT taxable`} type="checkbox" checked={item.vat} onChange={event => updateItem(item.id, { vat: event.target.checked })}/></td><td className="amount-cell">{money(lineNet(item))}</td><td><button className="delete-item" aria-label={`Remove item ${index + 1}`} onClick={() => updateCurrent({ items: current.items.filter(row => row.id !== item.id) })} disabled={current.items.length === 1}><Trash2 size={15}/></button></td></tr>)}</tbody></table></div>
          <div className="form-grid notes-totals"><label className="field notes-field"><span>Notes &amp; Terms</span><textarea rows={3} value={current.notes} placeholder="Payment instructions, terms or other notes" onChange={event => updateCurrent({ notes: event.target.value })}/></label><div className="totals-box"><div><span>Subtotal</span><strong>{money(totals.subtotal)}</strong></div>{current.vatRegistered && <div><span>VAT ({current.vatRate}%)</span><strong>{money(totals.vat)}</strong></div>}<div className="grand-total"><span>Grand Total</span><strong>{money(totals.total)}</strong></div>{current.kind === 'Invoice' && <div className="remaining-line"><span>Balance due</span><strong>{money(Math.max(0, totals.total - current.amountPaid))}</strong></div>}</div></div>
          <div className="editor-bottom-actions"><button className="secondary-action" onClick={() => saveDoc(false)}><FileText size={15}/> Save Draft</button><button className="primary-action" onClick={() => saveDoc(true)}><Check size={16}/> Save &amp; Issue</button>{current.kind === 'Quotation' && <button className="secondary-action" onClick={markQuoteAccepted}>Mark Accepted</button>}{current.kind === 'Quotation' && current.status === 'Accepted' && <button className="secondary-action" onClick={convertQuote}>Convert to Invoice</button>}</div>
        </div>
      </section>

      <section className={`panel preview-panel ${mobilePreview ? 'preview-expanded' : ''}`}>
        <div className="preview-heading"><h2><span className="eye-mark">◉</span> Live Preview – {current.kind}</h2><button className="preview-expand" onClick={() => setMobilePreview(!mobilePreview)} aria-label="Expand preview"><MoreHorizontal size={20}/></button></div>
        <article className="paper-preview" id="document-preview"><div className="paper-top"><BrandLogo small/><div className="company-contact"><strong>{settings.businessName}</strong><span>{settings.phone || 'Telephone not set'}</span><span>{settings.email || 'Email not set'}</span><span>{settings.website || 'Website not set'}</span><span>{settings.address || 'Business address not set'}</span></div></div><div className="paper-title-row"><h3>{current.kind.toUpperCase()}</h3><div className="paper-meta"><span><b>{current.kind} No:</b> {current.number}</span><span><b>Date:</b> {dateLabel(current.date)}</span>{current.kind !== 'Receipt' && <span><b>{current.kind === 'Quotation' ? 'Valid Until' : 'Due Date'}:</b> {dateLabel(current.dueDate)}</span>}</div></div><div className="bill-to"><strong>Bill To:</strong><b>{current.customer.company || current.customer.name || 'Customer / Company'}</b><span>{current.customer.name && current.customer.company ? current.customer.name : ''}</span><span>{current.customer.address || 'Customer address'}</span><span>{current.customer.email || 'Customer email'}</span><span>{current.customer.phone || 'Customer phone'}</span>{current.kind === 'Receipt' && <span>Related invoice: {current.relatedInvoice || '—'}</span>}</div><table className="paper-table"><thead><tr><th>#</th><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>{current.items.map((item, i) => <tr key={item.id}><td>{i + 1}</td><td>{item.description || 'Service description'}</td><td>{item.quantity}</td><td>{money(item.unitPrice)}</td><td>{money(lineNet(item))}</td></tr>)}</tbody></table><div className="paper-total"><div><span>Subtotal</span><b>{money(totals.subtotal)}</b></div>{current.vatRegistered && <div><span>VAT ({current.vatRate}%)</span><b>{money(totals.vat)}</b></div>}<div className="paper-grand"><span>Grand Total</span><b>{money(totals.total)}</b></div>{current.kind === 'Invoice' && <div><span>Amount paid</span><b>{money(current.amountPaid)}</b></div>}</div><div className="paper-bottom"><section><b>Payment Instructions</b><span>{settings.accountName || 'Account name not set'}</span><span>{settings.bank || 'Bank details not set'}</span><span>{settings.accountNumber || 'Add banking details in Settings'}</span><span>Payment method: Cash | Bank Transfer | Card</span></section><section><b>Notes &amp; Terms</b><span>{current.notes || settings.paymentTerms}</span></section></div>{current.kind === 'Quotation' && <div className="acceptance-box"><b>Customer acceptance</b><span>I accept this quotation and the terms above.</span><span>Signature: _________________________________ &nbsp; Date: ______________</span></div>}<footer className="paper-footer">Thank you for your business · {settings.businessName}</footer></article>
        <div className="preview-actions"><button className="primary-action" onClick={() => saveDoc(false)}><FileText size={15}/> Save Draft</button><button className="gold-action" onClick={() => saveDoc(true)}><Check size={15}/> Save &amp; Issue</button><button className="action-outline" onClick={downloadPdf}><Download size={15}/> PDF</button><button className="action-outline print-action" onClick={() => window.print()}><Printer size={15}/> Print</button><button className="action-outline share-action" onClick={sharePdf}><Share2 size={15}/> Share</button><button className="action-outline" onClick={clearForm}><Trash2 size={15}/> Clear</button></div>
      </section>
    </section>
    {notice && <div className="toast-message" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notification"><X size={15}/></button></div>}
    {showSettings && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowSettings(false) }}><section className="modal-card settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title"><div className="modal-header"><div><h2 id="settings-title">Company Settings</h2><p>These details appear on newly created documents.</p></div><button className="icon-button" onClick={() => setShowSettings(false)} aria-label="Close settings"><X/></button></div><div className="settings-scroll"><h3>Company information</h3><div className="form-grid"><SettingField label="Business name" field="businessName" settings={settings} setSettings={setSettings}/><SettingField label="Trading name" field="tradingName" settings={settings} setSettings={setSettings}/><SettingField label="Physical address" field="address" settings={settings} setSettings={setSettings}/><SettingField label="Postal address" field="postalAddress" settings={settings} setSettings={setSettings}/><SettingField label="Telephone" field="phone" settings={settings} setSettings={setSettings}/><SettingField label="Email" field="email" settings={settings} setSettings={setSettings}/><SettingField label="Website" field="website" settings={settings} setSettings={setSettings}/><SettingField label="Registration number" field="registration" settings={settings} setSettings={setSettings}/><SettingField label="VAT number" field="vatNumber" settings={settings} setSettings={setSettings}/></div><h3>Banking information</h3><div className="form-grid"><SettingField label="Account name" field="accountName" settings={settings} setSettings={setSettings}/><SettingField label="Bank" field="bank" settings={settings} setSettings={setSettings}/><SettingField label="Account number" field="accountNumber" settings={settings} setSettings={setSettings}/><SettingField label="Branch" field="branch" settings={settings} setSettings={setSettings}/><SettingField label="Branch code" field="branchCode" settings={settings} setSettings={setSettings}/><SettingField label="SWIFT code" field="swift" settings={settings} setSettings={setSettings}/></div><h3>Tax &amp; payment terms</h3><label className="toggle-row" htmlFor="vat-registered"><input id="vat-registered" type="checkbox" checked={settings.vatRegistered} onChange={event => setSettings({ ...settings, vatRegistered: event.target.checked })}/> VAT registered</label><div className="form-grid"><Field label="VAT rate (%)" type="number" value={settings.vatRate} onChange={value => setSettings({ ...settings, vatRate: Math.max(0, Number(value)) })}/><label className="field"><span>Pricing method</span><select value={settings.vatInclusive ? 'inclusive' : 'exclusive'} onChange={event => setSettings({ ...settings, vatInclusive: event.target.value === 'inclusive' })}><option value="exclusive">VAT exclusive</option><option value="inclusive">VAT inclusive</option></select></label><Field label="Default payment terms" value={settings.paymentTerms} onChange={value => setSettings({ ...settings, paymentTerms: value })}/></div><h3>Document numbering</h3><div className="form-grid"><SettingField label="Invoice prefix" field="invoicePrefix" settings={settings} setSettings={setSettings}/><SettingField label="Quotation prefix" field="quotationPrefix" settings={settings} setSettings={setSettings}/><SettingField label="Receipt prefix" field="receiptPrefix" settings={settings} setSettings={setSettings}/><Field label="Invoice starting sequence" type="number" value={settings.invoiceSequence} onChange={value => setSettings({ ...settings, invoiceSequence: Math.max(1, Number(value)) })}/><Field label="Quotation starting sequence" type="number" value={settings.quotationSequence} onChange={value => setSettings({ ...settings, quotationSequence: Math.max(1, Number(value)) })}/><Field label="Receipt starting sequence" type="number" value={settings.receiptSequence} onChange={value => setSettings({ ...settings, receiptSequence: Math.max(1, Number(value)) })}/></div><p className="local-note">Settings and documents are stored only in this browser. Add no real banking data to shared devices.</p></div><div className="modal-footer"><button className="primary-action" onClick={() => { if (current.status === 'Draft') updateCurrent({ vatRegistered: settings.vatRegistered, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive }); setShowSettings(false); setNotice('Company settings saved on this device.') }}>Save Settings</button></div></section></div>}
    {showCustomers && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowCustomers(false) }}><section className="modal-card customer-modal" role="dialog" aria-modal="true" aria-labelledby="customers-title"><div className="modal-header"><div><h2 id="customers-title">Customer Directory</h2><p>{customers.length} saved customers on this device</p></div><button className="icon-button" onClick={() => setShowCustomers(false)} aria-label="Close directory"><X/></button></div><div className="customer-directory-list">{customers.length ? customers.map(customer => { const customerDocs = docs.filter(doc => doc.customer.id === customer.id || doc.customer.name === customer.name); const customerInvoices = customerDocs.filter(doc => doc.kind === 'Invoice' && !['Cancelled', 'Void'].includes(doc.status)); const invoiced = customerInvoices.reduce((sum, doc) => sum + calculate(doc.items, doc.vatRegistered, doc.vatRate, doc.vatInclusive).total, 0); const received = customerInvoices.reduce((sum, doc) => sum + doc.amountPaid, 0); return <button key={customer.id} onClick={() => { updateCurrent({ customer }); setShowCustomers(false) }}><span className="customer-initial">{customer.name.slice(0, 1).toUpperCase()}</span><span><b>{customer.name}</b><small>{customer.company || 'Individual customer'} · {customer.email || 'No email'} · {customerDocs.length} documents</small><small>Invoiced {money(invoiced)} · Received {money(received)} · Balance {money(Math.max(0, invoiced - received))}</small></span><ChevronDown size={15}/></button> }) : <p>No customers saved yet. Enter customer details and choose “Save Customer”.</p>}</div><div className="modal-footer"><button className="primary-action" onClick={() => setShowCustomers(false)}>Done</button></div></section></div>}
    {showPayment && <div className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) setShowPayment(false) }}><section className="modal-card payment-modal" role="dialog" aria-modal="true" aria-labelledby="payment-title"><div className="modal-header"><div><h2 id="payment-title">Record Payment</h2><p>Record an actual payment to create a linked receipt.</p></div><button className="icon-button" onClick={() => setShowPayment(false)} aria-label="Close payment"><X/></button></div><div className="form-grid"><Field label="Amount received (N$)" type="number" value={paymentAmount} onChange={setPaymentAmount}/><label className="field"><span>Payment method</span><select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}><option>Cash</option><option>Bank Transfer</option><option>Card</option></select></label></div><div className="modal-footer"><button className="action-outline" onClick={() => setShowPayment(false)}>Cancel</button><button className="primary-action" onClick={createReceipt}><ReceiptText size={15}/> Save Payment &amp; Receipt</button></div></section></div>}
  </main>
}

function StatCard({ icon, title, count, label, value, foot, gold = false }: { icon?: React.ReactNode; title: string; count?: number; label?: string; value: string; foot?: React.ReactNode; gold?: boolean }) {
  return <article className={`stat-card ${gold ? 'stat-gold' : ''} ${count === undefined ? 'stat-total' : ''}`}><div className="stat-icon">{icon || <Coins size={24}/>}</div><div className="stat-primary"><h2>{title}</h2>{count !== undefined && <strong>{count}</strong>}</div><div className="stat-secondary">{count === undefined ? <span>{title}</span> : label && <span>{label}</span>}<strong>{value}</strong>{foot && <small>{foot}</small>}</div></article>
}
function SettingField({ label, field, settings, setSettings }: { label: string; field: keyof SettingsData; settings: SettingsData; setSettings: (value: SettingsData) => void }) {
  return <Field label={label} value={String(settings[field] ?? '')} onChange={value => setSettings({ ...settings, [field]: field === 'vatRate' ? Number(value) : value })}/>
}
