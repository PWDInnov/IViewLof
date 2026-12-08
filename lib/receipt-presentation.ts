import type { FinancialDocStatus, PaymentRecord } from './financial-engine'

function toCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0
  return Math.round((amount + Number.EPSILON) * 100)
}

function fromCents(cents: number): number {
  return Math.round(cents) / 100
}

function isPaymentRecordValid(payment: PaymentRecord): boolean {
  const status = String(payment.status ?? 'recorded').toLowerCase()
  if (status === 'cancelled' || status === 'void' || status === 'reversed' || status === 'failed') {
    return false
  }
  return Boolean(payment.invoiceId) && toCents(Number(payment.amountReceived)) > 0
}

function isReceiptStatusValid(status: FinancialDocStatus): boolean {
  return status !== 'Cancelled' && status !== 'Void'
}

export type ReceiptLineItemPresentation = {
  id: string
  description: string
  quantity: number
  unitPrice: number
  displayAmount: number
}

export type ReceiptBadgeState = 'paid' | 'partial' | 'pending'

export type ReceiptPresentationData = {
  badgeState: ReceiptBadgeState
  badgeLabel: string
  statusSubtext: string
  paymentStatusLabel: string
  paymentDescription: string
  paymentMethod: string
  paymentReference: string
  relatedInvoiceNumber: string
  hasRelatedInvoice: boolean
  amountReceived: number
  amountReceivedCents: number
  originalInvoiceAmount: number | null
  previousPaymentsAmount: number
  totalPaidToDate: number | null
  outstandingBalance: number | null
  isFullySettled: boolean
  isPartialPayment: boolean
  invoiceItems: ReceiptLineItemPresentation[]
  itemsFromRelatedInvoice: boolean
  notes: string
}

export type BuildReceiptPresentationParams = {
  receiptId: string
  receiptStatus: FinancialDocStatus
  receiptNumber: string
  receiptDate: string
  receiptAmountPaid: number
  receiptGrandTotal: number
  receiptNotes: string
  receiptReference: string
  receiptPaymentMethod?: string
  receiptPaymentId?: string
  receiptItems: ReceiptLineItemPresentation[]
  relatedInvoiceId?: string
  relatedInvoiceNumber?: string
  relatedInvoiceGrandTotal?: number | null
  relatedInvoiceItems?: ReceiptLineItemPresentation[]
  relatedInvoiceCurrentPaid?: number | null
  payments: readonly PaymentRecord[]
  receiptStatusById?: ReadonlyMap<string, FinancialDocStatus>
}

function comparePaymentsChronologically(a: PaymentRecord, b: PaymentRecord): number {
  const dateDiff = (a.paymentDate || '').localeCompare(b.paymentDate || '')
  if (dateDiff !== 0) return dateDiff
  const numDiff = (a.paymentNumber || '').localeCompare(b.paymentNumber || '')
  if (numDiff !== 0) return numDiff
  return a.id.localeCompare(b.id)
}

/**
 * Computes pure presentation data for a Receipt's Payment Confirmation,
 * Payment Details, Inherited Invoice Services, and Payment Summary sections.
 *
 * Does not mutate any records or alter financial reconciliation rules.
 * Guarantees that the original invoice total is never misrepresented as
 * the amount received on a partial payment or unrecorded draft receipt.
 */
export function buildReceiptPresentationData(
  params: BuildReceiptPresentationParams,
): ReceiptPresentationData {
  const isIssued = params.receiptStatus !== 'Draft' && isReceiptStatusValid(params.receiptStatus)
  const linkedPaymentId = params.receiptPaymentId || params.receiptId
  const matchedPayment = params.payments.find(p => p.id === linkedPaymentId)

  const relatedInvoiceNumber =
    (params.relatedInvoiceNumber && params.relatedInvoiceNumber !== '—'
      ? params.relatedInvoiceNumber
      : matchedPayment?.invoiceNumber) || ''
  const hasRelatedInvoice = Boolean(params.relatedInvoiceId || relatedInvoiceNumber)

  // Determine the actual current payment amount received (never the invoice total on a partial/draft)
  const currentPaymentCents = isIssued
    ? toCents(
        matchedPayment
          ? matchedPayment.amountReceived
          : params.receiptAmountPaid > 0
            ? params.receiptAmountPaid
            : params.receiptGrandTotal,
      )
    : 0

  const originalInvoiceCents =
    typeof params.relatedInvoiceGrandTotal === 'number' &&
    Number.isFinite(params.relatedInvoiceGrandTotal) &&
    params.relatedInvoiceGrandTotal >= 0
      ? toCents(params.relatedInvoiceGrandTotal)
      : null

  // Collect all valid recorded payments for the related invoice
  const invoiceValidPayments = params.relatedInvoiceId
    ? params.payments
        .filter(p => {
          if (p.invoiceId !== params.relatedInvoiceId) return false
          if (!isPaymentRecordValid(p)) return false
          const linkedStatus = params.receiptStatusById?.get(p.id)
          if (linkedStatus && !isReceiptStatusValid(linkedStatus)) return false
          return true
        })
        .sort(comparePaymentsChronologically)
    : []

  let previousPaymentsCents = 0
  if (isIssued && matchedPayment) {
    for (const p of invoiceValidPayments) {
      if (p.id === matchedPayment.id) break
      previousPaymentsCents += toCents(p.amountReceived)
    }
  } else if (!isIssued && params.relatedInvoiceId) {
    // Draft receipt preview before recording payment: show any already-recorded payments on this invoice
    const sumFromPayments = invoiceValidPayments.reduce(
      (sum, p) => sum + toCents(p.amountReceived),
      0,
    )
    const fallbackPaid =
      typeof params.relatedInvoiceCurrentPaid === 'number' &&
      Number.isFinite(params.relatedInvoiceCurrentPaid) &&
      params.relatedInvoiceCurrentPaid > 0
        ? toCents(params.relatedInvoiceCurrentPaid)
        : 0
    previousPaymentsCents = Math.max(sumFromPayments, fallbackPaid)
  }

  let totalPaidToDateCents: number | null = null
  let outstandingBalanceCents: number | null = null

  if (originalInvoiceCents !== null) {
    totalPaidToDateCents = previousPaymentsCents + currentPaymentCents
    outstandingBalanceCents = Math.max(0, originalInvoiceCents - totalPaidToDateCents)
  } else if (isIssued) {
    totalPaidToDateCents = currentPaymentCents
    outstandingBalanceCents = 0
  }

  const isFullySettled =
    isIssued && outstandingBalanceCents !== null && outstandingBalanceCents === 0 && currentPaymentCents > 0
  const isPartialPayment =
    isIssued && outstandingBalanceCents !== null && outstandingBalanceCents > 0

  let badgeState: ReceiptBadgeState = 'pending'
  let badgeLabel = 'PENDING PAYMENT'
  let statusSubtext = hasRelatedInvoice
    ? 'Record a payment to issue this receipt'
    : 'Select an invoice and record payment'
  let paymentStatusLabel = 'Awaiting Payment'

  if (isFullySettled) {
    badgeState = 'paid'
    badgeLabel = 'PAID IN FULL'
    statusSubtext = 'Invoice settled · Balance N$0.00'
    paymentStatusLabel = 'Paid in Full'
  } else if (isPartialPayment) {
    badgeState = 'partial'
    badgeLabel = 'PAYMENT RECEIVED'
    statusSubtext = 'Partial payment acknowledged'
    paymentStatusLabel = 'Partial Payment'
  } else if (isIssued) {
    badgeState = 'paid'
    badgeLabel = 'PAYMENT RECEIVED'
    statusSubtext = 'Payment acknowledged'
    paymentStatusLabel = 'Payment Received'
  }

  // Prefer the actual services from the related invoice when available
  const cleanRelatedItems = (params.relatedInvoiceItems ?? []).filter(item =>
    item.description.trim().length > 0,
  )
  const cleanReceiptItems = params.receiptItems.filter(item =>
    item.description.trim().length > 0,
  )
  const itemsFromRelatedInvoice = cleanRelatedItems.length > 0
  const invoiceItems = itemsFromRelatedInvoice ? cleanRelatedItems : cleanReceiptItems

  const rawPaymentDescription =
    matchedPayment?.description?.trim() ||
    params.receiptNotes.trim() ||
    (cleanReceiptItems.length === 1 && !itemsFromRelatedInvoice
      ? cleanReceiptItems[0].description.trim()
      : '') ||
    (relatedInvoiceNumber
      ? `Payment received toward Invoice ${relatedInvoiceNumber}`
      : 'Payment received')

  const paymentMethod =
    (params.receiptPaymentMethod || matchedPayment?.paymentMethod || '').trim() || 'Not specified'

  const paymentReference = (
    params.receiptReference ||
    matchedPayment?.paymentReference ||
    ''
  ).trim()

  const notes =
    params.receiptNotes.trim() ||
    (isIssued
      ? 'Thank you for your payment. This receipt serves as official confirmation of funds received.'
      : '')

  return {
    badgeState,
    badgeLabel,
    statusSubtext,
    paymentStatusLabel,
    paymentDescription: rawPaymentDescription,
    paymentMethod,
    paymentReference,
    relatedInvoiceNumber: relatedInvoiceNumber || '—',
    hasRelatedInvoice,
    amountReceived: fromCents(currentPaymentCents),
    amountReceivedCents: currentPaymentCents,
    originalInvoiceAmount:
      originalInvoiceCents !== null ? fromCents(originalInvoiceCents) : null,
    previousPaymentsAmount: fromCents(previousPaymentsCents),
    totalPaidToDate:
      totalPaidToDateCents !== null ? fromCents(totalPaidToDateCents) : null,
    outstandingBalance:
      outstandingBalanceCents !== null ? fromCents(outstandingBalanceCents) : null,
    isFullySettled,
    isPartialPayment,
    invoiceItems,
    itemsFromRelatedInvoice,
    notes,
  }
}
