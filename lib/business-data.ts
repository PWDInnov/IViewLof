'use client'

import { useEffect, useState } from 'react'
import {
  collection, doc, getDoc, getDocs, onSnapshot, query, runTransaction, serverTimestamp,
  where, type DocumentData, type Firestore,
} from 'firebase/firestore'
import useSWR from 'swr'
import type { BusinessDoc, Customer, Item, ServiceRecord, SettingsData } from '@/components/business-manager'
import { useRequiredFirebaseServices } from '@/lib/firebase-context'
import {
  calculateDocumentFinancials,
  calculateInvoiceStatusAndBalance,
  fromCents,
  getLocalDateString,
  isPaymentRecordValid,
  isReceiptStatusValid,
  roundCurrency,
  toCents,
  validateLineItems,
  validatePaymentSubmission,
  validateVatConfiguration,
  type FinancialSnapshot,
  type PaymentRecord,
} from '@/lib/financial-engine'
import { customerSnapshotsMatch, hasValidCustomerSnapshot } from '@/lib/receipt-customer'

export type BusinessState = {
  docs: BusinessDoc[]
  payments: PaymentRecord[]
  customers: Customer[]
  services: ServiceRecord[]
  settings: SettingsData | null
}

const serviceDefaults = [
  { name: 'Accommodation / Airbnb', category: 'Accommodation / Airbnb' },
  { name: 'Airport Transfers', category: 'Airport Transfers' },
  { name: 'Shuttle Services', category: 'Shuttle Services' },
  { name: 'Vehicle Hire', category: 'Vehicle Hire' },
  { name: 'Fleet Transportation', category: 'Fleet Transportation' },
  { name: 'Tourism and Excursions', category: 'Tourism and Excursions' },
  { name: 'Other Services', category: 'Other Services' },
]

const normalizedName = (value: string) => value.trim().toLocaleLowerCase().replace(/\s+/g, ' ')
const documentType = (kind: BusinessDoc['kind']) => kind.toLowerCase()
const documentKind = (kind: unknown): BusinessDoc['kind'] => kind === 'quotation' ? 'Quotation' : kind === 'receipt' ? 'Receipt' : 'Invoice'
const firestoreStatus = (status: BusinessDoc['status']) => status.toLowerCase().replaceAll(' ', '_')
const displayStatus = (status: unknown): BusinessDoc['status'] => {
  const normalized = String(status ?? 'draft').toLowerCase().replaceAll('_', ' ')
  const values: BusinessDoc['status'][] = ['Draft', 'Issued', 'Paid', 'Partially paid', 'Unpaid', 'Overdue', 'Cancelled', 'Void', 'Accepted', 'Rejected', 'Expired']
  return values.find(value => value.toLowerCase() === normalized) ?? 'Draft'
}
const dateValue = (value: unknown) => {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') return value.toDate().toISOString().slice(0, 10)
  return ''
}
const customerSnapshot = (customer: Customer) => ({
  customerName: customer.name,
  companyName: customer.company,
  position: customer.title ?? '',
  phone: customer.phone,
  email: customer.email,
  address: customer.address,
  attention: customer.attention,
})
const companySnapshot = (settings: SettingsData) => ({
  companyName: settings.businessName,
  tradingName: settings.tradingName,
  physicalAddress: settings.address,
  postalAddress: settings.postalAddress,
  telephone: settings.phone,
  email: settings.email,
  website: settings.website,
  registrationNumber: settings.registration,
  vatRegistered: settings.vatRegistered,
  vatNumber: settings.vatNumber,
  vatRate: settings.vatRate,
  vatCalculationMethod: settings.vatInclusive ? 'inclusive' : 'exclusive',
  currency: 'NAD',
  currencySymbol: 'N$',
  bankName: settings.bank,
  accountName: settings.accountName,
  accountNumber: settings.accountNumber,
  branchName: settings.branch,
  branchCode: settings.branchCode,
  swiftCode: settings.swift,
  defaultPaymentTerms: settings.paymentTerms,
  invoicePrefix: settings.invoicePrefix,
  quotationPrefix: settings.quotationPrefix,
  receiptPrefix: settings.receiptPrefix,
  invoiceSequence: settings.invoiceSequence,
  quotationSequence: settings.quotationSequence,
  receiptSequence: settings.receiptSequence,
  stampStoragePath: settings.stampStoragePath,
  signatureName: settings.signatureName,
  signatureStoragePath: settings.signatureStoragePath,
})
const mapCustomer = (id: string, data: DocumentData): Customer => ({
  id,
  name: String(data.customerName ?? ''),
  company: String(data.companyName ?? ''),
  title: String(data.position ?? ''),
  phone: String(data.phone ?? ''),
  email: String(data.email ?? ''),
  address: String(data.address ?? ''),
  attention: String(data.attention ?? ''),
})
const mapService = (id: string, data: DocumentData): ServiceRecord => ({
  id,
  name: String(data.serviceName ?? ''),
  category: String(data.category ?? ''),
  description: String(data.description ?? ''),
  defaultPrice: roundCurrency(Number(data.defaultPrice ?? 0)),
  vatTreatment: data.vatTreatment === 'exempt' ? 'exempt' : 'taxable',
  active: data.active !== false,
})
const mapSettings = (data: DocumentData): SettingsData => ({
  businessName: String(data.companyName ?? 'Independence View Loft Tours and Shuttle'),
  tradingName: String(data.tradingName ?? 'Independence View Loft'),
  address: String(data.physicalAddress ?? ''),
  postalAddress: String(data.postalAddress ?? ''),
  phone: String(data.telephone ?? ''),
  email: String(data.email ?? ''),
  website: String(data.website ?? ''),
  registration: String(data.registrationNumber ?? ''),
  vatNumber: String(data.vatNumber ?? ''),
  accountName: String(data.accountName ?? ''),
  bank: String(data.bankName ?? ''),
  accountNumber: String(data.accountNumber ?? ''),
  branch: String(data.branchName ?? ''),
  branchCode: String(data.branchCode ?? ''),
  swift: String(data.swiftCode ?? ''),
  vatRegistered: data.vatRegistered === true,
  vatRate: typeof data.vatRate === 'number' && Number.isFinite(data.vatRate) ? data.vatRate : 15,
  vatInclusive: data.vatCalculationMethod === 'inclusive',
  paymentTerms: String(data.defaultPaymentTerms ?? 'Payment due within 7 days.'),
  invoicePrefix: String(data.invoicePrefix ?? 'INV'),
  quotationPrefix: String(data.quotationPrefix ?? 'QTN'),
  receiptPrefix: String(data.receiptPrefix ?? 'RCP'),
  invoiceSequence: Number(data.invoiceSequence ?? 1),
  quotationSequence: Number(data.quotationSequence ?? 1),
  receiptSequence: Number(data.receiptSequence ?? 1),
  stampStoragePath: String(data.stampStoragePath ?? '/company-stamp.png'),
  signatureName: String(data.signatureName ?? ''),
  signatureStoragePath: String(data.signatureStoragePath ?? ''),
})
const mapPayment = (id: string, data: DocumentData): PaymentRecord => ({
  id,
  paymentNumber: String(data.paymentNumber ?? ''),
  invoiceId: String(data.invoiceId ?? ''),
  invoiceNumber: String(data.invoiceNumber ?? ''),
  customerId: typeof data.customerId === 'string' ? data.customerId : undefined,
  customerName: typeof data.customerName === 'string' ? data.customerName : undefined,
  amountReceived: roundCurrency(Number(data.amountReceived ?? 0)),
  paymentMethod: String(data.paymentMethod ?? ''),
  paymentReference: String(data.paymentReference ?? ''),
  paymentDate: dateValue(data.paymentDate),
  description: String(data.description ?? ''),
  status: String(data.status ?? 'recorded'),
})

function mapItem(id: string, data: DocumentData): Item {
  return {
    id,
    description: String(data.description ?? ''),
    category: typeof data.category === 'string' ? data.category : undefined,
    quantity: Number.isFinite(Number(data.quantity)) ? Number(data.quantity) : 0,
    unitPrice: roundCurrency(Number(data.unitPrice ?? 0)),
    discount: Number.isFinite(Number(data.discount)) ? Number(data.discount) : 0,
    vat: data.vatTreatment !== 'exempt',
  }
}

async function mapDocument(db: Firestore, id: string, data: DocumentData): Promise<BusinessDoc> {
  const itemIds = Array.isArray(data.itemIds) ? data.itemIds.map(String) : []
  const itemSnapshots = await Promise.all(itemIds.map(itemId => getDoc(doc(db, 'documents', id, 'items', itemId))))
  const customerData = (data.customerSnapshot ?? {}) as DocumentData
  const companyData = (data.companySnapshot ?? undefined) as DocumentData | undefined
  const kind = documentKind(data.documentType)
  const status = displayStatus(data.status)

  const vatRegistered =
    kind === 'Receipt'
      ? false
      : typeof data.vatRegistered === 'boolean'
        ? data.vatRegistered
        : companyData?.vatRegistered === true

  const vatRate =
    kind === 'Receipt'
      ? 0
      : typeof data.vatRate === 'number' && Number.isFinite(data.vatRate)
        ? data.vatRate
        : typeof companyData?.vatRate === 'number' && Number.isFinite(companyData.vatRate)
          ? companyData.vatRate
          : 0

  const vatInclusive =
    kind === 'Receipt'
      ? false
      : typeof data.vatCalculationMethod === 'string'
        ? data.vatCalculationMethod === 'inclusive'
        : companyData?.vatCalculationMethod === 'inclusive'

  const financialSnapshot: FinancialSnapshot | undefined =
    status !== 'Draft' &&
    typeof data.subtotal === 'number' &&
    Number.isFinite(data.subtotal) &&
    typeof data.vatTotal === 'number' &&
    Number.isFinite(data.vatTotal) &&
    typeof data.grandTotal === 'number' &&
    Number.isFinite(data.grandTotal)
      ? {
          subtotal: roundCurrency(data.subtotal),
          discountTotal: typeof data.discountTotal === 'number' && Number.isFinite(data.discountTotal) ? roundCurrency(data.discountTotal) : 0,
          taxableAmount: typeof data.taxableAmount === 'number' && Number.isFinite(data.taxableAmount) ? roundCurrency(data.taxableAmount) : undefined,
          vatTotal: roundCurrency(data.vatTotal),
          grandTotal: roundCurrency(data.grandTotal),
        }
      : undefined

  return {
    id,
    kind,
    number: String(data.documentNumber ?? ''),
    date: dateValue(data.issueDate),
    dueDate: dateValue(data.documentType === 'quotation' ? data.expiryDate : data.dueDate),
    customer: {
      id: String(data.customerId ?? ''),
      name: String(customerData.customerName ?? ''),
      company: String(customerData.companyName ?? ''),
      title: String(customerData.position ?? ''),
      phone: String(customerData.phone ?? ''),
      email: String(customerData.email ?? ''),
      address: String(customerData.address ?? ''),
      attention: String(customerData.attention ?? ''),
    },
    items: itemSnapshots.filter(snapshot => snapshot.exists()).map(snapshot => mapItem(snapshot.id, snapshot.data() ?? {})),
    notes: String(data.notes ?? data.terms ?? ''),
    status,
    amountPaid: roundCurrency(Number(data.amountPaid ?? 0)),
    reference: String(data.referenceNumber ?? ''),
    paymentMethod: typeof data.paymentMethod === 'string' ? data.paymentMethod : undefined,
    relatedInvoice: typeof data.relatedInvoiceId === 'string' ? data.relatedInvoiceId : undefined,
    paymentId: typeof data.paymentId === 'string' ? data.paymentId : kind === 'Receipt' ? id : undefined,
    originalQuotationId: typeof data.originalQuotationId === 'string' ? data.originalQuotationId : undefined,
    companySnapshot: companyData ? mapSettings(companyData) : undefined,
    signatureName: typeof data.signatureName === 'string' ? data.signatureName : '',
    signatureStoragePath: typeof data.signatureStoragePath === 'string' ? data.signatureStoragePath : undefined,
    vatRegistered,
    vatRate,
    vatInclusive,
    financialSnapshot,
  }
}

async function ensureDefaultServices(db: Firestore, userId: string) {
  const refs = serviceDefaults.map(service => doc(db, 'services', service.category.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')))
  await runTransaction(db, async transaction => {
    const snapshots = await Promise.all(refs.map(ref => transaction.get(ref)))
    snapshots.forEach((snapshot, index) => {
      if (!snapshot.exists()) transaction.set(refs[index], {
        serviceName: serviceDefaults[index].name,
        category: serviceDefaults[index].category,
        description: '',
        defaultPrice: 0,
        vatTreatment: 'taxable',
        active: true,
        createdBy: userId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    })
  })
}

export async function loadBusinessData(db: Firestore, userId: string): Promise<BusinessState> {
  await ensureDefaultServices(db, userId)
  const [settingsSnapshot, customersSnapshot, servicesSnapshot, documentsSnapshot, paymentsSnapshot] = await Promise.all([
    getDoc(doc(db, 'company_settings', 'main')),
    getDocs(collection(db, 'customers')),
    getDocs(collection(db, 'services')),
    getDocs(collection(db, 'documents')),
    getDocs(collection(db, 'payments')),
  ])
  const docs = await Promise.all(documentsSnapshot.docs.map(snapshot => mapDocument(db, snapshot.id, snapshot.data())))
  docs.sort((a, b) => b.date.localeCompare(a.date))
  const payments = paymentsSnapshot.docs.map(snapshot => mapPayment(snapshot.id, snapshot.data()))
  return {
    docs,
    payments,
    customers: customersSnapshot.docs.map(snapshot => mapCustomer(snapshot.id, snapshot.data())),
    services: servicesSnapshot.docs.map(snapshot => mapService(snapshot.id, snapshot.data())),
    settings: settingsSnapshot.exists() ? mapSettings(settingsSnapshot.data()) : null,
  }
}

export function useBusinessData() {
  const { db, user } = useRequiredFirebaseServices()
  const key = ['independence-business-data', user.uid]
  const [streamError, setStreamError] = useState<Error | null>(null)
  const state = useSWR<BusinessState>(key, () => loadBusinessData(db, user.uid), { revalidateOnFocus: true, revalidateOnReconnect: true })

  useEffect(() => {
    const update = (partial: Partial<BusinessState>) => {
      setStreamError(null)
      void state.mutate(current => current ? { ...current, ...partial } : current, { revalidate: false })
    }
    const stopSettings = onSnapshot(doc(db, 'company_settings', 'main'), snapshot => update({ settings: snapshot.exists() ? mapSettings(snapshot.data()) : null }), setStreamError)
    const stopCustomers = onSnapshot(collection(db, 'customers'), snapshot => update({ customers: snapshot.docs.map(item => mapCustomer(item.id, item.data())) }), setStreamError)
    const stopServices = onSnapshot(collection(db, 'services'), snapshot => update({ services: snapshot.docs.map(item => mapService(item.id, item.data())) }), setStreamError)
    const stopPayments = onSnapshot(collection(db, 'payments'), snapshot => update({ payments: snapshot.docs.map(item => mapPayment(item.id, item.data())) }), setStreamError)
    const stopDocuments = onSnapshot(collection(db, 'documents'), snapshot => {
      void Promise.all(snapshot.docs.map(item => mapDocument(db, item.id, item.data()))).then(docs => {
        docs.sort((a, b) => b.date.localeCompare(a.date))
        update({ docs })
      }).catch(setStreamError)
    }, setStreamError)
    return () => { stopSettings(); stopCustomers(); stopServices(); stopPayments(); stopDocuments() }
  }, [db, state.mutate])

  return { ...state, error: state.error ?? streamError }
}

const SAFE_LOCAL_ASSET_PATTERN = /^\/[a-zA-Z0-9/_\-.]+$/

export function resolveExternalImageUrl(rawValue: string | undefined): { url?: string; error?: string } {
  const trimmed = (rawValue ?? '').trim()
  if (!trimmed) return { url: undefined }

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.includes('..') || !SAFE_LOCAL_ASSET_PATTERN.test(trimmed)) {
      return { error: 'Enter a valid HTTPS image link (for example from Dropbox or Google Drive).' }
    }
    return { url: trimmed }
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { error: 'Enter a valid HTTPS image link (for example from Dropbox or Google Drive).' }
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return { error: 'Only secure HTTPS image links are supported.' }
  }

  const host = parsed.hostname.toLowerCase()

  if (host === 'dropbox.com' || host === 'www.dropbox.com') {
    parsed.hostname = 'dl.dropboxusercontent.com'
    parsed.searchParams.delete('dl')
    parsed.searchParams.set('raw', '1')
    return { url: parsed.toString() }
  }

  if (host === 'dl.dropboxusercontent.com') {
    if (parsed.searchParams.get('dl') === '1') {
      parsed.searchParams.delete('dl')
      parsed.searchParams.set('raw', '1')
    }
    return { url: parsed.toString() }
  }

  if (host === 'drive.google.com') {
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)
    const idParam = parsed.searchParams.get('id')
    const fileId = fileMatch?.[1] ?? (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam) ? idParam : undefined)
    if (fileId) {
      return { url: `https://lh3.googleusercontent.com/d/${fileId}` }
    }
  }

  if (host === 'github.com') {
    const blobMatch = parsed.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/)
    if (blobMatch) {
      return { url: `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}` }
    }
  }

  return { url: parsed.toString() }
}

export function useImageLink(source: string | undefined, fallbackPath?: string) {
  const resolved = resolveExternalImageUrl(source)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  const trimmedSource = (source ?? '').trim()
  const hasInvalidSource = Boolean(trimmedSource && resolved.error)
  const didFailLoad = Boolean(resolved.url && failedUrl === resolved.url)

  const shouldFallback = Boolean(fallbackPath && (hasInvalidSource || didFailLoad))
  const url = shouldFallback ? fallbackPath : didFailLoad ? undefined : resolved.url
  const error = hasInvalidSource
    ? resolved.error
    : didFailLoad
      ? 'Could not load this image link. Confirm the link is publicly shared and points to a PNG or JPEG image.'
      : undefined

  return {
    url,
    error,
    usedFallback: shouldFallback,
    onError: () => {
      if (resolved.url) setFailedUrl(resolved.url)
    },
    onLoad: () => {
      if (failedUrl) setFailedUrl(null)
    },
  }
}

export class DuplicateCustomerError extends Error {
  constructor(readonly duplicate: Customer) { super('A customer with a similar name already exists.') }
}

export async function findDuplicateCustomer(db: Firestore, customer: Customer) {
  const key = normalizedName(customer.name)
  if (!key) return null
  const matches = await getDocs(query(collection(db, 'customers'), where('normalizedName', '==', key)))
  const duplicate = matches.docs.find(snapshot => snapshot.id !== customer.id)
  return duplicate ? mapCustomer(duplicate.id, duplicate.data()) : null
}

export async function saveCustomer(db: Firestore, customer: Customer, userId: string, useDuplicateId = false) {
  const duplicate = await findDuplicateCustomer(db, customer)
  if (duplicate && !useDuplicateId) throw new DuplicateCustomerError(duplicate)
  const id = useDuplicateId && duplicate ? duplicate.id : customer.id || crypto.randomUUID()
  const ref = doc(db, 'customers', id)
  await runTransaction(db, async transaction => {
    const existing = await transaction.get(ref)
    transaction.set(ref, {
      ...customerSnapshot(customer),
      normalizedName: normalizedName(customer.name),
      createdAt: existing.data()?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: existing.data()?.createdBy ?? userId,
    })
    const auditRef = doc(collection(db, 'audit_logs'))
    transaction.set(auditRef, { action: existing.exists() ? 'customer_updated' : 'customer_created', documentId: id, documentNumber: '', performedBy: userId, timestamp: serverTimestamp(), description: `${existing.exists() ? 'Updated' : 'Created'} customer ${customer.name}` })
  })
  return { ...customer, id }
}

export async function saveCompanySettings(db: Firestore, settings: SettingsData, userId: string) {
  if (!Number.isFinite(settings.vatRate) || settings.vatRate < 0 || settings.vatRate > 100) throw new Error('VAT rate must be between 0 and 100 percent.')
  const stampCheck = resolveExternalImageUrl(settings.stampStoragePath)
  if (settings.stampStoragePath.trim() && stampCheck.error) throw new Error(stampCheck.error)
  const signatureCheck = resolveExternalImageUrl(settings.signatureStoragePath)
  if (settings.signatureStoragePath.trim() && signatureCheck.error) throw new Error(signatureCheck.error)
  const sanitizedSettings: SettingsData = {
    ...settings,
    stampStoragePath: settings.stampStoragePath.trim(),
    signatureName: settings.signatureName.trim(),
    signatureStoragePath: settings.signatureStoragePath.trim(),
  }
  const ref = doc(db, 'company_settings', 'main')
  await runTransaction(db, async transaction => {
    const existing = await transaction.get(ref)
    transaction.set(ref, { ...companySnapshot(sanitizedSettings), logoAssetReference: '/company-logo.jpg', updatedAt: serverTimestamp(), createdBy: existing.data()?.createdBy ?? userId }, { merge: true })
    const auditRef = doc(collection(db, 'audit_logs'))
    transaction.set(auditRef, { action: 'company_settings_updated', documentId: 'main', documentNumber: '', performedBy: userId, timestamp: serverTimestamp(), description: 'Updated company settings' })
  })
}

export async function saveService(db: Firestore, service: ServiceRecord, userId: string) {
  if (!service.name.trim() || !service.category.trim()) throw new Error('Service name and category are required.')
  if (!Number.isFinite(service.defaultPrice) || service.defaultPrice < 0) throw new Error('Default service price cannot be negative.')
  const id = service.id || crypto.randomUUID()
  const ref = doc(db, 'services', id)
  const cleanPrice = roundCurrency(service.defaultPrice)
  await runTransaction(db, async transaction => {
    const existing = await transaction.get(ref)
    transaction.set(ref, { serviceName: service.name.trim(), category: service.category.trim(), description: service.description.trim(), defaultPrice: cleanPrice, vatTreatment: service.vatTreatment, active: service.active, createdAt: existing.data()?.createdAt ?? serverTimestamp(), updatedAt: serverTimestamp(), createdBy: existing.data()?.createdBy ?? userId })
    const auditRef = doc(collection(db, 'audit_logs'))
    transaction.set(auditRef, { action: existing.exists() ? 'service_updated' : 'service_created', documentId: id, documentNumber: '', performedBy: userId, timestamp: serverTimestamp(), description: `${existing.exists() ? 'Updated' : 'Created'} service ${service.name}` })
  })
  return { ...service, id, defaultPrice: cleanPrice }
}

export async function setServiceActive(db: Firestore, serviceId: string, active: boolean, userId: string) {
  const ref = doc(db, 'services', serviceId)
  await runTransaction(db, async transaction => {
    const existing = await transaction.get(ref)
    if (!existing.exists()) throw new Error('Service not found.')
    transaction.update(ref, { active, updatedAt: serverTimestamp() })
    const auditRef = doc(collection(db, 'audit_logs'))
    transaction.set(auditRef, { action: active ? 'service_activated' : 'service_deactivated', documentId: serviceId, documentNumber: '', performedBy: userId, timestamp: serverTimestamp(), description: `${active ? 'Activated' : 'Deactivated'} service ${existing.data().serviceName}` })
  })
}

function allocateSequence(sequenceData: DocumentData | undefined, kind: BusinessDoc['kind'], settings: SettingsData) {
  const financialYear = new Date().getFullYear()
  const key = kind === 'Invoice' ? 'invoice' : kind === 'Quotation' ? 'quotation' : 'receipt'
  const prefix = kind === 'Invoice' ? settings.invoicePrefix : kind === 'Quotation' ? settings.quotationPrefix : settings.receiptPrefix
  const configuredStart = kind === 'Invoice' ? settings.invoiceSequence : kind === 'Quotation' ? settings.quotationSequence : settings.receiptSequence
  const previous = sequenceData?.financialYear === financialYear ? Number(sequenceData.currentNumber ?? configuredStart - 1) : configuredStart - 1
  const currentNumber = Math.max(configuredStart, previous + 1)
  return { key, prefix, currentNumber, financialYear, documentNumber: `${prefix}-${financialYear}-${String(currentNumber).padStart(4, '0')}` }
}

function serializedItems(items: Item[], vatRate: number, vatRegistered: boolean, vatInclusive: boolean) {
  const totals = calculateDocumentFinancials(items, { vatRegistered, vatRate, vatInclusive })
  const serialized = items.map((item, index) => {
    const line = totals.lines[index]
    const taxable = vatRegistered && item.vat
    return {
      id: item.id,
      description: item.description.trim(),
      category: item.category ?? '',
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      discount: line.discountValue,
      discountAmount: line.discountAmount,
      vatRate: line.vatRateApplied,
      vatTreatment: taxable ? 'taxable' : 'exempt',
      netAmount: line.subtotal,
      taxableAmount: line.taxableAmount,
      vatAmount: line.vatAmount,
      totalAmount: line.lineTotal,
      itemOrder: index,
    }
  })
  return { serialized, totals }
}

export async function saveDocument(db: Firestore, input: BusinessDoc, settings: SettingsData, userId: string, issue: boolean) {
  if (input.kind === 'Receipt') throw new Error('Receipts can only be created from a recorded invoice payment.')
  if (!input.customer.name.trim()) throw new Error('Add a customer name before saving.')
  validateLineItems(input.items)
  validateVatConfiguration(input.vatRegistered, input.vatRate)
  const effectiveSignatureName = settings.signatureName.trim() || (input.signatureName ?? '').trim()
  const cleanSignatureLink = settings.signatureStoragePath.trim() || (input.signatureStoragePath ?? '').trim()
  if (cleanSignatureLink) {
    const signatureCheck = resolveExternalImageUrl(cleanSignatureLink)
    if (signatureCheck.error) throw new Error(signatureCheck.error)
  }

  const docRef = doc(db, 'documents', input.id)
  const sequenceRef = doc(db, 'document_sequences', input.kind.toLowerCase())
  const { serialized: itemValues, totals } = serializedItems(input.items, input.vatRate, input.vatRegistered, input.vatInclusive)
  // Invoices can only become Paid via recorded payment transactions, never on initial save/issue.
  const finalStatus = issue ? 'issued' : 'draft'

  // Pre-query any existing invoices converted from the same quotation so we can verify atomically inside the transaction
  const relatedConvertedRefs =
    input.kind === 'Invoice' && input.originalQuotationId
      ? (await getDocs(query(collection(db, 'documents'), where('originalQuotationId', '==', input.originalQuotationId)))).docs
          .filter(snapshot => snapshot.id !== input.id)
          .map(snapshot => doc(db, 'documents', snapshot.id))
      : []

  return runTransaction(db, async transaction => {
    const existingSnapshot = await transaction.get(docRef)
    const existing = existingSnapshot.data()
    if (existing && existing.status !== 'draft') throw new Error('Issued documents are immutable. Start a new document to revise it.')

    if (input.kind === 'Invoice' && input.originalQuotationId) {
      const quotationSnapshot = await transaction.get(doc(db, 'documents', input.originalQuotationId))
      if (!quotationSnapshot.exists() || quotationSnapshot.data().documentType !== 'quotation') {
        throw new Error('The original quotation could not be found.')
      }
      if (String(quotationSnapshot.data().status) !== 'accepted') {
        throw new Error('Only an accepted quotation can be converted into an invoice.')
      }
      const convertedSnapshots = await Promise.all(relatedConvertedRefs.map(ref => transaction.get(ref)))
      const duplicateConversion = convertedSnapshots.find(
        snap => {
          if (!snap.exists()) return false
          const snapData = snap.data()
          return snapData.documentType === 'invoice' && !['cancelled', 'void'].includes(String(snapData.status))
        },
      )
      if (duplicateConversion) {
        const dupNumber = String(duplicateConversion.data()?.documentNumber ?? '')
        throw new Error(
          dupNumber
            ? `This quotation has already been converted to invoice ${dupNumber}.`
            : 'This quotation has already been converted into an invoice.',
        )
      }
    }

    let number = existing?.documentNumber as string | undefined
    if (!number) {
      const sequenceSnapshot = await transaction.get(sequenceRef)
      const allocated = allocateSequence(sequenceSnapshot.data(), input.kind, settings)
      number = allocated.documentNumber
      transaction.set(sequenceRef, { prefix: allocated.prefix, currentNumber: allocated.currentNumber, financialYear: allocated.financialYear, updatedAt: serverTimestamp() }, { merge: true })
    }
    const oldItemIds = Array.isArray(existing?.itemIds) ? existing.itemIds.map(String) : []
    const currentItemIds = itemValues.map(item => item.id)
    oldItemIds.filter(id => !currentItemIds.includes(id)).forEach(id => transaction.delete(doc(db, 'documents', input.id, 'items', id)))
    itemValues.forEach(item => {
      const { id, ...data } = item
      transaction.set(doc(db, 'documents', input.id, 'items', id), data)
    })

    const effectiveVatRate = input.vatRegistered ? input.vatRate : 0
    const snapshotSettings: SettingsData = {
      ...settings,
      vatRegistered: input.vatRegistered,
      vatRate: effectiveVatRate,
      vatInclusive: input.vatInclusive,
    }
    const rootData = {
      documentNumber: number,
      documentType: documentType(input.kind),
      customerId: input.customer.id || null,
      customerSnapshot: customerSnapshot(input.customer),
      companySnapshot: companySnapshot(snapshotSettings),
      issueDate: input.date,
      dueDate: input.kind === 'Invoice' ? input.dueDate || null : null,
      expiryDate: input.kind === 'Quotation' ? input.dueDate || null : null,
      referenceNumber: input.reference || '',
      originalQuotationId: input.originalQuotationId ?? null,
      relatedInvoiceId: null,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxableAmount: totals.taxableAmount,
      vatTotal: totals.vatTotal,
      grandTotal: totals.grandTotal,
      amountPaid: 0,
      outstandingBalance: input.kind === 'Invoice' ? totals.grandTotal : 0,
      status: finalStatus,
      notes: input.notes,
      terms: input.notes || settings.paymentTerms,
      currency: 'NAD',
      currencySymbol: 'N$',
      createdBy: existing?.createdBy ?? userId,
      createdAt: existing?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
      issuedAt: issue ? existing?.issuedAt ?? serverTimestamp() : existing?.issuedAt ?? null,
      paymentMethod: input.paymentMethod ?? null,
      signatureName: effectiveSignatureName,
      signatureStoragePath: cleanSignatureLink || null,
      vatRegistered: input.vatRegistered,
      vatRate: effectiveVatRate,
      vatCalculationMethod: input.vatInclusive ? 'inclusive' : 'exclusive',
      itemIds: currentItemIds,
    }
    transaction.set(docRef, rootData)
    const auditRef = doc(collection(db, 'audit_logs'))
    transaction.set(auditRef, { action: issue ? 'document_issued' : 'draft_saved', documentId: input.id, documentNumber: number, performedBy: userId, timestamp: serverTimestamp(), description: `${issue ? 'Issued' : 'Saved draft'} ${input.kind.toLowerCase()} ${number}` })
    return {
      ...input,
      number,
      status: displayStatus(finalStatus),
      amountPaid: 0,
      signatureName: effectiveSignatureName,
      signatureStoragePath: cleanSignatureLink || undefined,
      vatRate: effectiveVatRate,
      companySnapshot: snapshotSettings,
      financialSnapshot: issue
        ? {
            subtotal: totals.subtotal,
            discountTotal: totals.discountTotal,
            taxableAmount: totals.taxableAmount,
            vatTotal: totals.vatTotal,
            grandTotal: totals.grandTotal,
          }
        : undefined,
    }
  })
}

export async function updateQuotationStatus(db: Firestore, quotationId: string, status: 'Accepted' | 'Rejected' | 'Expired', userId: string) {
  const ref = doc(db, 'documents', quotationId)
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref)
    if (!snapshot.exists() || snapshot.data().documentType !== 'quotation') throw new Error('Quotation not found.')
    if (!['issued', 'accepted'].includes(String(snapshot.data().status))) throw new Error('Issue the quotation before changing its acceptance status.')
    if (snapshot.data().status === 'cancelled' || snapshot.data().status === 'void') throw new Error('This quotation cannot be updated.')
    transaction.update(ref, { status: firestoreStatus(status), updatedAt: serverTimestamp() })
    const auditRef = doc(collection(db, 'audit_logs'))
    transaction.set(auditRef, { action: `quotation_${status.toLowerCase()}`, documentId: quotationId, documentNumber: snapshot.data().documentNumber ?? '', performedBy: userId, timestamp: serverTimestamp(), description: `Marked quotation ${snapshot.data().documentNumber ?? ''} ${status.toLowerCase()}` })
  })
}

export async function recordPayment(db: Firestore, input: { invoiceId: string; receiptId: string; amount: number; method: string; reference: string; date: string; description: string; signatureName?: string; signatureStoragePath?: string; expectedCustomer?: Customer }, settings: SettingsData, userId: string) {
  if (!input.invoiceId) throw new Error('Select the invoice this payment is for.')
  if (!input.receiptId) throw new Error('Missing payment transaction identifier.')
  if (!Number.isFinite(input.amount) || toCents(input.amount) <= 0) throw new Error('Enter a payment amount greater than zero.')
  const effectiveSignatureName = (input.signatureName ?? '').trim() || settings.signatureName.trim()
  const cleanSignatureLink = (input.signatureStoragePath ?? '').trim() || settings.signatureStoragePath.trim()
  if (cleanSignatureLink) {
    const signatureCheck = resolveExternalImageUrl(cleanSignatureLink)
    if (signatureCheck.error) throw new Error(signatureCheck.error)
  }

  const invoiceRef = doc(db, 'documents', input.invoiceId)
  const receiptRef = doc(db, 'documents', input.receiptId)
  const paymentRef = doc(db, 'payments', input.receiptId)
  const sequenceRef = doc(db, 'document_sequences', 'receipt')

  // Pre-query existing payments for this invoice so we can verify every payment atomically inside the transaction
  const existingPaymentsQuery = await getDocs(query(collection(db, 'payments'), where('invoiceId', '==', input.invoiceId)))
  const existingPaymentIds = existingPaymentsQuery.docs.map(snapshot => snapshot.id)

  return runTransaction(db, async transaction => {
    const [invoiceSnapshot, receiptSnapshot, paymentSnapshot, sequenceSnapshot] = await Promise.all([
      transaction.get(invoiceRef),
      transaction.get(receiptRef),
      transaction.get(paymentRef),
      transaction.get(sequenceRef),
    ])

    if (!invoiceSnapshot.exists() || invoiceSnapshot.data().documentType !== 'invoice') {
      throw new Error('The selected invoice could not be found.')
    }
    if (receiptSnapshot.exists() || paymentSnapshot.exists()) {
      throw new Error('This payment has already been recorded.')
    }

    const invoice = invoiceSnapshot.data()
    const invoiceDisplayStatus = displayStatus(invoice.status)

    // Read existing payments and their linked receipts atomically to reconcile authoritative paid total
    const existingPaymentSnaps = await Promise.all(
      existingPaymentIds.map(id => transaction.get(doc(db, 'payments', id))),
    )
    const linkedReceiptSnaps = await Promise.all(
      existingPaymentIds.map(id => transaction.get(doc(db, 'documents', id))),
    )

    let authoritativePaidCents = 0
    existingPaymentSnaps.forEach((pSnap, idx) => {
      if (!pSnap.exists()) return
      const mapped = mapPayment(pSnap.id, pSnap.data())
      if (!isPaymentRecordValid(mapped)) return
      const rSnap = linkedReceiptSnaps[idx]
      if (rSnap && rSnap.exists() && !isReceiptStatusValid(displayStatus(rSnap.data().status))) return
      authoritativePaidCents += toCents(mapped.amountReceived)
    })

    // Determine authoritative invoice grand total (preferring historical issued snapshot to match Firestore rules)
    let grandTotalCents: number
    if (typeof invoice.grandTotal === 'number' && Number.isFinite(invoice.grandTotal) && invoice.grandTotal >= 0) {
      grandTotalCents = toCents(invoice.grandTotal)
    } else {
      const itemIds = Array.isArray(invoice.itemIds) ? invoice.itemIds.map(String) : []
      const itemSnapshots = await Promise.all(itemIds.map(id => transaction.get(doc(db, 'documents', input.invoiceId, 'items', id))))
      const items = itemSnapshots.filter(snapshot => snapshot.exists()).map(snapshot => mapItem(snapshot.id, snapshot.data() ?? {}))
      const vatRegistered = invoice.vatRegistered === true
      const vatRate = Number(invoice.vatRate ?? 0)
      const vatInclusive = invoice.vatCalculationMethod === 'inclusive'
      grandTotalCents = calculateDocumentFinancials(items, { vatRegistered, vatRate, vatInclusive }).grandTotalCents
    }

    const storedPaidCents = toCents(Number(invoice.amountPaid ?? 0))
    const previousPaidCents = Math.max(authoritativePaidCents, storedPaidCents)
    const remainingBeforeCents = Math.max(0, grandTotalCents - previousPaidCents)

    const { amountCents, method } = validatePaymentSubmission({
      amount: input.amount,
      method: input.method,
      invoiceKind: 'Invoice',
      invoiceStatus: invoiceDisplayStatus,
      outstandingCents: remainingBeforeCents,
      paymentId: input.receiptId,
      existingPaymentIds: new Set(existingPaymentIds),
    })

    const allocation = allocateSequence(sequenceSnapshot.data(), 'Receipt', settings)
    const paymentCustomer = (invoice.customerSnapshot ?? {}) as DocumentData
    const mappedInvoiceCustomer = mapCustomer(String(invoice.customerId ?? ''), paymentCustomer)
    if (!hasValidCustomerSnapshot(mappedInvoiceCustomer)) {
      throw new Error('Customer information for the selected invoice could not be retrieved.')
    }
    if (input.expectedCustomer && !customerSnapshotsMatch(input.expectedCustomer, mappedInvoiceCustomer)) {
      throw new Error('Receipt customer details do not match the selected invoice. Re-select the invoice and try again.')
    }
    const receiptItemId = crypto.randomUUID()
    const paymentSubtotal = fromCents(amountCents)
    const paidTotalCents = previousPaidCents + amountCents
    const paidTotal = fromCents(paidTotalCents)
    const remainingCents = Math.max(0, grandTotalCents - paidTotalCents)
    const remaining = fromCents(remainingCents)

    const resolvedAfter = calculateInvoiceStatusAndBalance({
      rawStatus: invoiceDisplayStatus,
      grandTotalCents,
      paidCents: paidTotalCents,
      dueDate: dateValue(invoice.dueDate),
      asOfDate: input.date || getLocalDateString(),
    })
    const updatedStatus =
      resolvedAfter.status === 'Paid'
        ? 'paid'
        : resolvedAfter.status === 'Overdue'
          ? 'overdue'
          : 'partially_paid'

    transaction.set(sequenceRef, { prefix: allocation.prefix, currentNumber: allocation.currentNumber, financialYear: allocation.financialYear, updatedAt: serverTimestamp() }, { merge: true })
    transaction.set(receiptRef, {
      documentNumber: allocation.documentNumber,
      documentType: 'receipt',
      customerId: invoice.customerId ?? null,
      customerSnapshot: paymentCustomer,
      companySnapshot: invoice.companySnapshot ?? companySnapshot(settings),
      issueDate: input.date,
      dueDate: null,
      expiryDate: null,
      referenceNumber: input.reference,
      originalQuotationId: null,
      relatedInvoiceId: input.invoiceId,
      relatedInvoiceNumber: invoice.documentNumber,
      paymentId: input.receiptId,
      subtotal: paymentSubtotal,
      discountTotal: 0,
      taxableAmount: 0,
      vatTotal: 0,
      grandTotal: paymentSubtotal,
      amountPaid: paymentSubtotal,
      outstandingBalance: 0,
      status: 'issued',
      notes: input.description,
      terms: '',
      currency: 'NAD',
      currencySymbol: 'N$',
      createdBy: userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      issuedAt: serverTimestamp(),
      paymentMethod: method,
      signatureName: effectiveSignatureName,
      signatureStoragePath: cleanSignatureLink || null,
      vatRegistered: false,
      vatRate: 0,
      vatCalculationMethod: 'exclusive',
      itemIds: [receiptItemId],
    })
    transaction.set(doc(db, 'documents', input.receiptId, 'items', receiptItemId), {
      description: input.description || `Payment for ${invoice.documentNumber}`,
      category: 'Payment',
      quantity: 1,
      unitPrice: paymentSubtotal,
      discount: 0,
      discountAmount: 0,
      vatRate: 0,
      vatTreatment: 'exempt',
      netAmount: paymentSubtotal,
      taxableAmount: 0,
      vatAmount: 0,
      totalAmount: paymentSubtotal,
      itemOrder: 0,
    })
    transaction.update(invoiceRef, { amountPaid: paidTotal, outstandingBalance: remaining, status: updatedStatus, updatedAt: serverTimestamp() })
    transaction.set(paymentRef, {
      paymentNumber: allocation.documentNumber,
      invoiceId: input.invoiceId,
      invoiceNumber: String(invoice.documentNumber ?? ''),
      customerId: invoice.customerId ?? null,
      customerName: String(paymentCustomer.customerName ?? ''),
      amountReceived: paymentSubtotal,
      paymentMethod: method,
      paymentReference: input.reference,
      paymentDate: input.date,
      description: input.description,
      status: 'recorded',
      createdBy: userId,
      createdAt: serverTimestamp(),
    })
    const paymentAudit = doc(collection(db, 'audit_logs'))
    transaction.set(paymentAudit, { action: 'payment_recorded', documentId: input.receiptId, documentNumber: allocation.documentNumber, performedBy: userId, timestamp: serverTimestamp(), description: `Recorded N$ ${paymentSubtotal.toFixed(2)} against ${invoice.documentNumber}` })
    const invoiceAudit = doc(collection(db, 'audit_logs'))
    transaction.set(invoiceAudit, { action: 'invoice_balance_updated', documentId: input.invoiceId, documentNumber: String(invoice.documentNumber ?? ''), performedBy: userId, timestamp: serverTimestamp(), description: `Updated remaining balance to N$ ${remaining.toFixed(2)}` })
    return {
      id: input.receiptId,
      kind: 'Receipt' as const,
      number: allocation.documentNumber,
      date: input.date,
      dueDate: '',
      customer: mappedInvoiceCustomer,
      items: [{ id: receiptItemId, description: input.description || `Payment for ${invoice.documentNumber}`, quantity: 1, unitPrice: paymentSubtotal, discount: 0, vat: false }],
      notes: input.description,
      status: 'Issued' as const,
      amountPaid: paymentSubtotal,
      reference: input.reference,
      paymentMethod: method,
      relatedInvoice: input.invoiceId,
      paymentId: input.receiptId,
      signatureName: effectiveSignatureName,
      signatureStoragePath: cleanSignatureLink || undefined,
      companySnapshot: mapSettings((invoice.companySnapshot ?? companySnapshot(settings)) as DocumentData),
      vatRegistered: false,
      vatRate: 0,
      vatInclusive: false,
      financialSnapshot: {
        subtotal: paymentSubtotal,
        discountTotal: 0,
        taxableAmount: 0,
        vatTotal: 0,
        grandTotal: paymentSubtotal,
      },
    }
  })
}
