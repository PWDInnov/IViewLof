'use client'

import { useEffect, useState } from 'react'
import {
  collection, doc, getDoc, getDocs, onSnapshot, query, runTransaction, serverTimestamp,
  where, type DocumentData, type Firestore,
} from 'firebase/firestore'
import { getBytes, ref as storageRef, uploadBytes, type FirebaseStorage } from 'firebase/storage'
import useSWR from 'swr'
import type { BusinessDoc, Customer, Item, ServiceRecord, SettingsData } from '@/components/business-manager'
import { useRequiredFirebaseServices } from '@/lib/firebase-context'

export type BusinessState = { docs: BusinessDoc[]; customers: Customer[]; services: ServiceRecord[]; settings: SettingsData | null }
type StoredItem = Item & { category?: string; vatRate?: number }
type Financials = { subtotal: number; discountTotal: number; vatTotal: number; grandTotal: number }

const serviceDefaults = [
  { name: 'Accommodation / Airbnb', category: 'Accommodation / Airbnb' },
  { name: 'Airport Transfers', category: 'Airport Transfers' },
  { name: 'Shuttle Services', category: 'Shuttle Services' },
  { name: 'Vehicle Hire', category: 'Vehicle Hire' },
  { name: 'Fleet Transportation', category: 'Fleet Transportation' },
  { name: 'Tourism and Excursions', category: 'Tourism and Excursions' },
  { name: 'Other Services', category: 'Other Services' },
]

const roundMoney = (value: number) => Math.round((Number.isFinite(value) ? value : 0) * 100) / 100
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
  defaultPrice: Number(data.defaultPrice ?? 0),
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
  vatRate: Number(data.vatRate ?? 15),
  vatInclusive: data.vatCalculationMethod === 'inclusive',
  paymentTerms: String(data.defaultPaymentTerms ?? 'Payment due within 7 days.'),
  invoicePrefix: String(data.invoicePrefix ?? 'INV'),
  quotationPrefix: String(data.quotationPrefix ?? 'QTN'),
  receiptPrefix: String(data.receiptPrefix ?? 'RCP'),
  invoiceSequence: Number(data.invoiceSequence ?? 1),
  quotationSequence: Number(data.quotationSequence ?? 1),
  receiptSequence: Number(data.receiptSequence ?? 1),
  stampStoragePath: String(data.stampStoragePath ?? '/company-stamp.png'),
})

function netForItem(item: Item) {
  return roundMoney(Math.max(0, item.quantity * item.unitPrice * (1 - item.discount / 100)))
}
function validateItems(items: Item[]) {
  if (items.length === 0) throw new Error('Add at least one service item.')
  for (const [index, item] of items.entries()) {
    if (!item.description.trim()) throw new Error(`Add a description for item ${index + 1}.`)
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) throw new Error(`Quantity for item ${index + 1} must be greater than zero.`)
    if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0) throw new Error(`Unit price for item ${index + 1} cannot be negative.`)
    if (!Number.isFinite(item.discount) || item.discount < 0 || item.discount > 100) throw new Error(`Discount for item ${index + 1} must be between 0 and 100.`)
  }
}
function getFinancials(items: Item[], vatRegistered: boolean, vatRate: number, vatInclusive: boolean): Financials {
  const gross = roundMoney(items.reduce((sum, item) => sum + netForItem(item), 0))
  const taxable = vatRegistered ? items.filter(item => item.vat).reduce((sum, item) => sum + netForItem(item), 0) : 0
  const vatTotal = vatRegistered ? roundMoney(taxable * (vatInclusive ? vatRate / (100 + vatRate) : vatRate / 100)) : 0
  const discountTotal = roundMoney(items.reduce((sum, item) => sum + Math.max(0, item.quantity * item.unitPrice - netForItem(item)), 0))
  return { subtotal: roundMoney(gross - (vatInclusive ? vatTotal : 0)), discountTotal, vatTotal, grandTotal: roundMoney(gross + (vatInclusive ? 0 : vatTotal)) }
}
function mapItem(id: string, data: DocumentData): Item {
  return { id, description: String(data.description ?? ''), quantity: Number(data.quantity ?? 0), unitPrice: Number(data.unitPrice ?? 0), discount: Number(data.discount ?? 0), vat: data.vatTreatment !== 'exempt' }
}
async function mapDocument(db: Firestore, id: string, data: DocumentData): Promise<BusinessDoc> {
  const itemIds = Array.isArray(data.itemIds) ? data.itemIds.map(String) : []
  const itemSnapshots = await Promise.all(itemIds.map(itemId => getDoc(doc(db, 'documents', id, 'items', itemId))))
  const customerData = (data.customerSnapshot ?? {}) as DocumentData
  return {
    id,
    kind: documentKind(data.documentType),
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
    status: displayStatus(data.status),
    amountPaid: Number(data.amountPaid ?? 0),
    reference: String(data.referenceNumber ?? ''),
    paymentMethod: typeof data.paymentMethod === 'string' ? data.paymentMethod : undefined,
    relatedInvoice: typeof data.relatedInvoiceId === 'string' ? data.relatedInvoiceId : undefined,
    originalQuotationId: typeof data.originalQuotationId === 'string' ? data.originalQuotationId : undefined,
    companySnapshot: data.companySnapshot ? mapSettings(data.companySnapshot as DocumentData) : undefined,
    signatureName: typeof data.signatureName === 'string' ? data.signatureName : '',
    signatureStoragePath: typeof data.signatureStoragePath === 'string' ? data.signatureStoragePath : undefined,
    vatRegistered: data.vatRegistered === true || (data.companySnapshot as DocumentData | undefined)?.vatRegistered === true,
    vatRate: Number(data.vatRate ?? (data.companySnapshot as DocumentData | undefined)?.vatRate ?? 15),
    vatInclusive: data.vatCalculationMethod === 'inclusive' || (data.companySnapshot as DocumentData | undefined)?.vatCalculationMethod === 'inclusive',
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
  const [settingsSnapshot, customersSnapshot, servicesSnapshot, documentsSnapshot] = await Promise.all([
    getDoc(doc(db, 'company_settings', 'main')),
    getDocs(collection(db, 'customers')),
    getDocs(collection(db, 'services')),
    getDocs(collection(db, 'documents')),
  ])
  const docs = await Promise.all(documentsSnapshot.docs.map(snapshot => mapDocument(db, snapshot.id, snapshot.data())))
  docs.sort((a, b) => b.date.localeCompare(a.date))
  return {
    docs,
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
    const stopDocuments = onSnapshot(collection(db, 'documents'), snapshot => {
      void Promise.all(snapshot.docs.map(item => mapDocument(db, item.id, item.data()))).then(docs => {
        docs.sort((a, b) => b.date.localeCompare(a.date))
        update({ docs })
      }).catch(setStreamError)
    }, setStreamError)
    return () => { stopSettings(); stopCustomers(); stopServices(); stopDocuments() }
  }, [db, state.mutate])

  return { ...state, error: state.error ?? streamError }
}

export function firebaseStorageErrorMessage(error: unknown) {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
  if (code === 'storage/object-not-found') return 'The saved image is missing from Firebase Storage. Upload it again.'
  if (code === 'storage/unauthorized') return 'Firebase Storage rules denied this request. Publish storage.rules and confirm the administrator profile is active.'
  if (code === 'storage/bucket-not-found' || code === 'storage/no-default-bucket') return 'The Firebase Storage bucket is unavailable. Enable Storage for this project and verify its bucket configuration.'
  if (code === 'storage/unknown') return 'Firebase Storage returned an unknown server error. Check the bucket and storage.rules, then try uploading again.'
  return error instanceof Error ? error.message : 'Could not access Firebase Storage.'
}

export async function uploadPrivateImage(storage: FirebaseStorage, path: string, file: File, userId: string) {
  if (!['image/png', 'image/jpeg'].includes(file.type)) throw new Error('Choose a PNG or JPEG image.')
  if (file.size > 2 * 1024 * 1024) throw new Error('Image files must be 2 MB or smaller.')
  await uploadBytes(storageRef(storage, path), file, { contentType: file.type, customMetadata: { uploadedBy: userId } })
  return path
}

type StorageImageData = { resource: Blob | string; usedFallback: boolean; originalError?: unknown }

export function useStorageImage(path: string | undefined, fallbackPath?: string) {
  const { storage } = useRequiredFirebaseServices()
  const asset = useSWR<StorageImageData>(path ? `firebase-storage-image:${path}` : null, async () => {
    if (path?.startsWith('/')) return { resource: path, usedFallback: false }
    try {
      const bytes = await getBytes(storageRef(storage, path!), 2 * 1024 * 1024)
      const contentType = path?.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg'
      return { resource: new Blob([bytes], { type: contentType }), usedFallback: false }
    } catch (error) {
      if (fallbackPath) return { resource: fallbackPath, usedFallback: true, originalError: error }
      throw error
    }
  }, { revalidateOnFocus: false, revalidateOnReconnect: false })
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const resource = asset.data?.resource
    if (typeof resource === 'string') { setUrl(resource); return }
    if (!resource) { setUrl(undefined); return }
    const objectUrl = URL.createObjectURL(resource)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [asset.data])
  return { url, error: asset.error ?? asset.data?.originalError, isLoading: asset.isLoading, usedFallback: asset.data?.usedFallback ?? false }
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
  const ref = doc(db, 'company_settings', 'main')
  await runTransaction(db, async transaction => {
    const existing = await transaction.get(ref)
    transaction.set(ref, { ...companySnapshot(settings), logoAssetReference: '/company-logo.jpg', updatedAt: serverTimestamp(), createdBy: existing.data()?.createdBy ?? userId }, { merge: true })
    const auditRef = doc(collection(db, 'audit_logs'))
    transaction.set(auditRef, { action: 'company_settings_updated', documentId: 'main', documentNumber: '', performedBy: userId, timestamp: serverTimestamp(), description: 'Updated company settings' })
  })
}

export async function saveService(db: Firestore, service: ServiceRecord, userId: string) {
  if (!service.name.trim() || !service.category.trim()) throw new Error('Service name and category are required.')
  if (!Number.isFinite(service.defaultPrice) || service.defaultPrice < 0) throw new Error('Default service price cannot be negative.')
  const id = service.id || crypto.randomUUID()
  const ref = doc(db, 'services', id)
  await runTransaction(db, async transaction => {
    const existing = await transaction.get(ref)
    transaction.set(ref, { serviceName: service.name.trim(), category: service.category.trim(), description: service.description.trim(), defaultPrice: roundMoney(service.defaultPrice), vatTreatment: service.vatTreatment, active: service.active, createdAt: existing.data()?.createdAt ?? serverTimestamp(), updatedAt: serverTimestamp(), createdBy: existing.data()?.createdBy ?? userId })
    const auditRef = doc(collection(db, 'audit_logs'))
    transaction.set(auditRef, { action: existing.exists() ? 'service_updated' : 'service_created', documentId: id, documentNumber: '', performedBy: userId, timestamp: serverTimestamp(), description: `${existing.exists() ? 'Updated' : 'Created'} service ${service.name}` })
  })
  return { ...service, id }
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
  return items.map((item, index) => {
    const netAmount = netForItem(item)
    const taxable = vatRegistered && item.vat
    const vatAmount = taxable ? roundMoney(netAmount * (vatInclusive ? vatRate / (100 + vatRate) : vatRate / 100)) : 0
    return {
      id: item.id,
      description: item.description.trim(),
      category: item.category ?? '',
      quantity: item.quantity,
      unitPrice: roundMoney(item.unitPrice),
      discount: item.discount,
      vatRate: taxable ? vatRate : 0,
      vatTreatment: taxable ? 'taxable' : 'exempt',
      netAmount,
      vatAmount,
      totalAmount: roundMoney(netAmount + (vatInclusive ? 0 : vatAmount)),
      itemOrder: index,
    }
  })
}

export async function saveDocument(db: Firestore, input: BusinessDoc, settings: SettingsData, userId: string, issue: boolean) {
  if (input.kind === 'Receipt') throw new Error('Receipts can only be created from a recorded invoice payment.')
  if (!input.customer.name.trim()) throw new Error('Add a customer name before saving.')
  validateItems(input.items)
  if (input.vatRegistered && (!Number.isFinite(input.vatRate) || input.vatRate < 0 || input.vatRate > 100)) throw new Error('VAT rate must be between 0 and 100 percent.')
  const docRef = doc(db, 'documents', input.id)
  const sequenceRef = doc(db, 'document_sequences', input.kind.toLowerCase())
  const itemValues = serializedItems(input.items, input.vatRate, input.vatRegistered, input.vatInclusive)
  const totals = getFinancials(input.items, input.vatRegistered, input.vatRate, input.vatInclusive)
  const finalStatus = issue ? input.kind === 'Invoice' && input.amountPaid >= totals.grandTotal && totals.grandTotal > 0 ? 'paid' : 'issued' : 'draft'

  return runTransaction(db, async transaction => {
    const existingSnapshot = await transaction.get(docRef)
    const existing = existingSnapshot.data()
    if (existing && existing.status !== 'draft') throw new Error('Issued documents are immutable. Start a new document to revise it.')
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
    const existingPaid = Number(existing?.amountPaid ?? input.amountPaid ?? 0)
    const rootData = {
      documentNumber: number,
      documentType: documentType(input.kind),
      customerId: input.customer.id || null,
      customerSnapshot: customerSnapshot(input.customer),
      companySnapshot: companySnapshot(settings),
      issueDate: input.date,
      dueDate: input.kind === 'Invoice' ? input.dueDate || null : null,
      expiryDate: input.kind === 'Quotation' ? input.dueDate || null : null,
      referenceNumber: input.reference || '',
      originalQuotationId: input.originalQuotationId ?? null,
      relatedInvoiceId: input.kind === 'Receipt' ? input.relatedInvoice ?? null : null,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      vatTotal: totals.vatTotal,
      grandTotal: totals.grandTotal,
      amountPaid: existingPaid,
      outstandingBalance: input.kind === 'Invoice' ? roundMoney(Math.max(0, totals.grandTotal - existingPaid)) : 0,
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
      signatureName: input.signatureName ?? '',
      signatureStoragePath: input.signatureStoragePath ?? null,
      vatRegistered: input.vatRegistered,
      vatRate: input.vatRate,
      vatCalculationMethod: input.vatInclusive ? 'inclusive' : 'exclusive',
      itemIds: currentItemIds,
    }
    transaction.set(docRef, rootData)
    const auditRef = doc(collection(db, 'audit_logs'))
    transaction.set(auditRef, { action: issue ? 'document_issued' : 'draft_saved', documentId: input.id, documentNumber: number, performedBy: userId, timestamp: serverTimestamp(), description: `${issue ? 'Issued' : 'Saved draft'} ${input.kind.toLowerCase()} ${number}` })
    return { ...input, number, status: displayStatus(finalStatus), amountPaid: existingPaid, companySnapshot: settings }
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

export async function recordPayment(db: Firestore, input: { invoiceId: string; receiptId: string; amount: number; method: string; reference: string; date: string; description: string; signatureName?: string; signatureStoragePath?: string }, settings: SettingsData, userId: string) {
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error('Enter a payment amount greater than zero.')
  const invoiceRef = doc(db, 'documents', input.invoiceId)
  const receiptRef = doc(db, 'documents', input.receiptId)
  const paymentRef = doc(db, 'payments', input.receiptId)
  const sequenceRef = doc(db, 'document_sequences', 'receipt')

  return runTransaction(db, async transaction => {
    const [invoiceSnapshot, receiptSnapshot, paymentSnapshot, sequenceSnapshot] = await Promise.all([transaction.get(invoiceRef), transaction.get(receiptRef), transaction.get(paymentRef), transaction.get(sequenceRef)])
    if (!invoiceSnapshot.exists() || invoiceSnapshot.data().documentType !== 'invoice') throw new Error('The selected invoice could not be found.')
    if (receiptSnapshot.exists() || paymentSnapshot.exists()) throw new Error('This payment has already been recorded.')
    const invoice = invoiceSnapshot.data()
    if (['draft', 'cancelled', 'void'].includes(String(invoice.status))) throw new Error('Only an active issued invoice can receive a payment.')
    const itemIds = Array.isArray(invoice.itemIds) ? invoice.itemIds.map(String) : []
    const itemSnapshots = await Promise.all(itemIds.map(id => transaction.get(doc(db, 'documents', input.invoiceId, 'items', id))))
    const items = itemSnapshots.filter(snapshot => snapshot.exists()).map(snapshot => mapItem(snapshot.id, snapshot.data() ?? {}))
    const vatRegistered = invoice.vatRegistered === true
    const vatRate = Number(invoice.vatRate ?? 0)
    const vatInclusive = invoice.vatCalculationMethod === 'inclusive'
    const total = getFinancials(items, vatRegistered, vatRate, vatInclusive).grandTotal
    const previousPaid = Number(invoice.amountPaid ?? 0)
    const balance = roundMoney(Math.max(0, total - previousPaid))
    if (input.amount > balance) throw new Error(`Payment exceeds the remaining invoice balance of N$ ${balance.toFixed(2)}.`)
    const allocation = allocateSequence(sequenceSnapshot.data(), 'Receipt', settings)
    const paymentCustomer = (invoice.customerSnapshot ?? {}) as DocumentData
    const receiptItemId = crypto.randomUUID()
    const paymentSubtotal = roundMoney(input.amount)
    const paidTotal = roundMoney(previousPaid + input.amount)
    const remaining = roundMoney(Math.max(0, total - paidTotal))
    const updatedStatus = remaining <= 0 ? 'paid' : invoice.dueDate && String(invoice.dueDate) < input.date ? 'overdue' : 'partially_paid'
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
      subtotal: paymentSubtotal,
      discountTotal: 0,
      vatTotal: 0,
      grandTotal: paymentSubtotal,
      amountPaid: paymentSubtotal,
      outstandingBalance: 0,
      status: 'issued',
      notes: input.description,
      terms: '',
      currency: 'NAD',
      createdBy: userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      issuedAt: serverTimestamp(),
      paymentMethod: input.method,
      signatureName: input.signatureName ?? '',
      signatureStoragePath: input.signatureStoragePath ?? null,
      vatRegistered: false,
      vatRate: 0,
      vatCalculationMethod: 'exclusive',
      itemIds: [receiptItemId],
    })
    transaction.set(doc(db, 'documents', input.receiptId, 'items', receiptItemId), { description: input.description || `Payment for ${invoice.documentNumber}`, category: 'Payment', quantity: 1, unitPrice: paymentSubtotal, discount: 0, vatRate: 0, vatTreatment: 'exempt', netAmount: paymentSubtotal, vatAmount: 0, totalAmount: paymentSubtotal, itemOrder: 0 })
    transaction.update(invoiceRef, { amountPaid: paidTotal, outstandingBalance: remaining, status: updatedStatus, updatedAt: serverTimestamp() })
    transaction.set(paymentRef, {
      paymentNumber: allocation.documentNumber,
      invoiceId: input.invoiceId,
      invoiceNumber: String(invoice.documentNumber ?? ''),
      customerId: invoice.customerId ?? null,
      customerName: String(paymentCustomer.customerName ?? ''),
      amountReceived: paymentSubtotal,
      paymentMethod: input.method,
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
      customer: mapCustomer(String(invoice.customerId ?? ''), paymentCustomer),
      items: [{ id: receiptItemId, description: input.description || `Payment for ${invoice.documentNumber}`, quantity: 1, unitPrice: paymentSubtotal, discount: 0, vat: false }],
      notes: input.description,
      status: 'Issued' as const,
      amountPaid: paymentSubtotal,
      reference: input.reference,
      paymentMethod: input.method,
      relatedInvoice: input.invoiceId,
      signatureName: input.signatureName ?? '',
      signatureStoragePath: input.signatureStoragePath,
      companySnapshot: mapSettings((invoice.companySnapshot ?? companySnapshot(settings)) as DocumentData),
      vatRegistered: false,
      vatRate: 0,
      vatInclusive: false,
    }
  })
}
