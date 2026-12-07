export type ReceiptCustomerSnapshot = {
  id: string
  name: string
  company: string
  phone: string
  email: string
  address: string
  attention: string
  title?: string
}

export type InvoiceSnapshotSource = {
  id: string
  kind: 'Invoice' | 'Quotation' | 'Receipt'
  number: string
  status: string
  customer?: Partial<ReceiptCustomerSnapshot> | null
}

export const EMPTY_RECEIPT_CUSTOMER: ReceiptCustomerSnapshot = {
  id: '',
  name: '',
  company: '',
  phone: '',
  email: '',
  address: '',
  attention: '',
  title: '',
}

function cleanField(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Returns a detached copy of a saved customer snapshot so receipt interactions
 * never mutate the source invoice or customer directory records in memory.
 */
export function cloneCustomerSnapshot(
  customer?: Partial<ReceiptCustomerSnapshot> | null,
): ReceiptCustomerSnapshot {
  if (!customer) return { ...EMPTY_RECEIPT_CUSTOMER }
  return {
    id: typeof customer.id === 'string' ? customer.id : '',
    name: typeof customer.name === 'string' ? customer.name : '',
    company: typeof customer.company === 'string' ? customer.company : '',
    phone: typeof customer.phone === 'string' ? customer.phone : '',
    email: typeof customer.email === 'string' ? customer.email : '',
    address: typeof customer.address === 'string' ? customer.address : '',
    attention: typeof customer.attention === 'string' ? customer.attention : '',
    title: typeof customer.title === 'string' ? customer.title : '',
  }
}

export function hasValidCustomerSnapshot(
  customer?: Partial<ReceiptCustomerSnapshot> | null,
): boolean {
  if (!customer) return false
  return Boolean(cleanField(customer.name) || cleanField(customer.company))
}

export function customerSnapshotsMatch(
  left?: Partial<ReceiptCustomerSnapshot> | null,
  right?: Partial<ReceiptCustomerSnapshot> | null,
): boolean {
  if (!left || !right) return false
  return (
    cleanField(left.id) === cleanField(right.id) &&
    cleanField(left.name) === cleanField(right.name) &&
    cleanField(left.company) === cleanField(right.company) &&
    cleanField(left.phone) === cleanField(right.phone) &&
    cleanField(left.email) === cleanField(right.email) &&
    cleanField(left.address) === cleanField(right.address) &&
    cleanField(left.attention) === cleanField(right.attention) &&
    cleanField(left.title) === cleanField(right.title)
  )
}

export type ResolveReceiptInvoiceResult<TInvoice extends InvoiceSnapshotSource> =
  | {
      ok: true
      cleared: true
      relatedInvoice: ''
      customer: ReceiptCustomerSnapshot
    }
  | {
      ok: true
      cleared: false
      invoice: TInvoice
      relatedInvoice: string
      customer: ReceiptCustomerSnapshot
    }
  | {
      ok: false
      error: string
      relatedInvoice: ''
      customer: ReceiptCustomerSnapshot
    }

/**
 * Resolves the selected invoice for a Receipt and extracts its saved customer snapshot.
 * Never falls back to unrelated customer directory or form records.
 */
export function resolveInvoiceForReceiptSelection<TInvoice extends InvoiceSnapshotSource>(params: {
  invoiceId: string
  docs: readonly TInvoice[]
  isEligible?: (invoice: TInvoice) => boolean
}): ResolveReceiptInvoiceResult<TInvoice> {
  const invoiceId = params.invoiceId.trim()
  if (!invoiceId) {
    return {
      ok: true,
      cleared: true,
      relatedInvoice: '',
      customer: cloneCustomerSnapshot(EMPTY_RECEIPT_CUSTOMER),
    }
  }

  const invoice = params.docs.find(doc => doc.id === invoiceId)
  if (!invoice || invoice.kind !== 'Invoice') {
    return {
      ok: false,
      error: 'The selected invoice could not be found. Customer details were cleared.',
      relatedInvoice: '',
      customer: cloneCustomerSnapshot(EMPTY_RECEIPT_CUSTOMER),
    }
  }

  const blockedStatus =
    invoice.status === 'Draft' ||
    invoice.status === 'Cancelled' ||
    invoice.status === 'Void'

  if (blockedStatus || (params.isEligible && !params.isEligible(invoice))) {
    return {
      ok: false,
      error: 'Only an active issued invoice with an outstanding balance can be linked to a receipt.',
      relatedInvoice: '',
      customer: cloneCustomerSnapshot(EMPTY_RECEIPT_CUSTOMER),
    }
  }

  if (!hasValidCustomerSnapshot(invoice.customer)) {
    return {
      ok: false,
      error: 'Customer information for the selected invoice could not be retrieved.',
      relatedInvoice: '',
      customer: cloneCustomerSnapshot(EMPTY_RECEIPT_CUSTOMER),
    }
  }

  return {
    ok: true,
    cleared: false,
    invoice,
    relatedInvoice: invoice.id,
    customer: cloneCustomerSnapshot(invoice.customer),
  }
}

/**
 * Applies a Related Invoice selection to a draft Receipt without mutating historical receipts
 * or the source invoice. Clears customer fields on invalid selection to prevent mismatches.
 */
export function applyInvoiceSelectionToReceipt<
  TDoc extends {
    id: string
    kind: 'Invoice' | 'Quotation' | 'Receipt'
    status: string
    relatedInvoice?: string
    customer: ReceiptCustomerSnapshot
  },
  TInvoice extends InvoiceSnapshotSource,
>(params: {
  current: TDoc
  invoiceId: string
  docs: readonly TInvoice[]
  isEligible?: (invoice: TInvoice) => boolean
}): { ok: boolean; next: TDoc; error?: string; invoice?: TInvoice } {
  const { current, invoiceId, docs, isEligible } = params
  if (current.kind !== 'Receipt' || current.status !== 'Draft') {
    return {
      ok: false,
      next: current,
      error: 'Saved receipt customer details are preserved and cannot be modified.',
    }
  }

  const resolved = resolveInvoiceForReceiptSelection({ invoiceId, docs, isEligible })
  if (!resolved.ok) {
    return {
      ok: false,
      next: {
        ...current,
        relatedInvoice: '',
        customer: resolved.customer,
      },
      error: resolved.error,
    }
  }

  return {
    ok: true,
    next: {
      ...current,
      relatedInvoice: resolved.relatedInvoice,
      customer: resolved.customer,
    },
    invoice: resolved.cleared ? undefined : resolved.invoice,
  }
}

/**
 * Customer fields on Receipts are always read-only (inherited from the selected invoice
 * for drafts, and frozen as the historical snapshot for saved receipts).
 */
export function isReceiptCustomerReadOnly(
  doc: { kind: 'Invoice' | 'Quotation' | 'Receipt' },
  currentLocked: boolean,
): boolean {
  return currentLocked || doc.kind === 'Receipt'
}

/**
 * Service-management controls (Add Item, From Catalogue, Catalogue) are shown
 * only for Invoices and Quotations and hidden in Receipt mode.
 */
export function shouldShowServiceItemControls(
  doc: { kind: 'Invoice' | 'Quotation' | 'Receipt' },
): boolean {
  return doc.kind !== 'Receipt'
}

/**
 * Service line items on Receipts are read-only reference rows and cannot be
 * manually edited, replaced, added, or deleted.
 */
export function isReceiptItemsReadOnly(
  doc: { kind: 'Invoice' | 'Quotation' | 'Receipt' },
  currentLocked: boolean,
): boolean {
  return currentLocked || doc.kind === 'Receipt'
}

/**
 * Validates that a Receipt's customer details exactly match the selected eligible invoice's
 * saved customer snapshot before a payment/receipt is persisted.
 */
export function validateReceiptCustomerLinkage(params: {
  relatedInvoiceId?: string
  receiptCustomer?: Partial<ReceiptCustomerSnapshot> | null
  invoice?: InvoiceSnapshotSource | null
  isEligible?: boolean
}): void {
  if (!params.relatedInvoiceId || !params.relatedInvoiceId.trim()) {
    throw new Error('Select the invoice this payment is for.')
  }
  if (!params.invoice || params.invoice.kind !== 'Invoice' || params.invoice.id !== params.relatedInvoiceId) {
    throw new Error('The selected invoice could not be found.')
  }
  const blockedStatus =
    params.invoice.status === 'Draft' ||
    params.invoice.status === 'Cancelled' ||
    params.invoice.status === 'Void'
  if (blockedStatus || params.isEligible === false) {
    throw new Error('Only an active issued invoice with an outstanding balance can receive a payment.')
  }
  if (!hasValidCustomerSnapshot(params.invoice.customer)) {
    throw new Error('Customer information for the selected invoice could not be retrieved.')
  }
  if (!customerSnapshotsMatch(params.receiptCustomer, params.invoice.customer)) {
    throw new Error('Receipt customer details do not match the selected invoice. Re-select the invoice and try again.')
  }
}

/**
 * Produces the BILL TO lines for jsPDF export.
 * Preserves Invoice & Quotation output verbatim, while ensuring Receipt PDFs display all
 * inherited customer snapshot fields cleanly within the existing BILL TO box.
 */
export function getBillToLinesForPdf(
  customer: Partial<ReceiptCustomerSnapshot>,
  kind: 'Invoice' | 'Quotation' | 'Receipt',
): string[] {
  const company = cleanField(customer.company)
  const name = cleanField(customer.name)
  const title = cleanField(customer.title)
  const attention = cleanField(customer.attention)
  const address = cleanField(customer.address)
  const email = cleanField(customer.email)
  const phone = cleanField(customer.phone)

  if (kind !== 'Receipt') {
    return [
      company || name || 'Customer / Company',
      name && company ? name : '',
      address,
      email,
    ].filter(Boolean)
  }

  const contactLine = [
    name && company ? name : '',
    title,
    attention ? `Attn: ${attention}` : '',
  ]
    .filter(Boolean)
    .join(' · ')

  const reachLine = [email, phone].filter(Boolean).join(' · ')

  return [
    company || name || 'Customer / Company',
    contactLine,
    address,
    reachLine,
  ].filter(Boolean)
}
