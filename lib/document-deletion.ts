import type { FinancialDocKind, FinancialDocStatus, PaymentRecord } from './financial-engine'

export type DeletableDocSummary = {
  id: string
  kind: FinancialDocKind
  number: string
  status: FinancialDocStatus
  date: string
  dueDate: string
  customerName: string
  customerCompany: string
  grandTotal: number
  amountPaid: number
  relatedInvoiceId?: string
  paymentId?: string
  originalQuotationId?: string
}

export type DeletionImpactSummary = {
  target: DeletableDocSummary
  linkedReceipts: Array<{ id: string; number: string; amount: number }>
  linkedPayments: Array<{ id: string; amount: number; method: string }>
  affectedInvoice: {
    id: string
    number: string
    previousPaid: number
    nextPaid: number
    nextOutstanding: number
    nextStatus: FinancialDocStatus
  } | null
  preservedConvertedInvoice: { id: string; number: string } | null
  totalRecordsToDelete: number
  warnings: string[]
}

function toCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0
  return Math.round((amount + Number.EPSILON) * 100)
}

function fromCents(cents: number): number {
  return Math.round(cents) / 100
}

function isPaymentValid(payment: PaymentRecord): boolean {
  const status = String(payment.status ?? 'recorded').toLowerCase()
  if (status === 'cancelled' || status === 'void' || status === 'reversed' || status === 'failed') {
    return false
  }
  return Boolean(payment.invoiceId) && toCents(Number(payment.amountReceived)) > 0
}

function isReceiptStatusActive(status: FinancialDocStatus): boolean {
  return status !== 'Cancelled' && status !== 'Void'
}

export function computeReconciledInvoiceAfterPaymentRemoval(params: {
  invoiceGrandTotal: number
  invoiceDueDate: string
  invoiceRawStatus: FinancialDocStatus
  remainingValidPaidCents: number
  asOfDate: string
}): {
  amountPaid: number
  outstandingBalance: number
  status: FinancialDocStatus
  firestoreStatus: 'issued' | 'partially_paid' | 'paid' | 'overdue'
} {
  const grandTotalCents = Math.max(0, toCents(params.invoiceGrandTotal))
  const paidCents = Math.min(grandTotalCents, Math.max(0, Math.round(params.remainingValidPaidCents)))
  const outstandingCents = Math.max(0, grandTotalCents - paidCents)

  if (outstandingCents === 0 && grandTotalCents > 0) {
    return {
      amountPaid: fromCents(paidCents),
      outstandingBalance: 0,
      status: 'Paid',
      firestoreStatus: 'paid',
    }
  }

  const isOverdue = Boolean(params.invoiceDueDate && params.invoiceDueDate < params.asOfDate)
  if (isOverdue) {
    return {
      amountPaid: fromCents(paidCents),
      outstandingBalance: fromCents(outstandingCents),
      status: 'Overdue',
      firestoreStatus: 'overdue',
    }
  }

  if (paidCents > 0) {
    return {
      amountPaid: fromCents(paidCents),
      outstandingBalance: fromCents(outstandingCents),
      status: 'Partially paid',
      firestoreStatus: 'partially_paid',
    }
  }

  return {
    amountPaid: 0,
    outstandingBalance: fromCents(outstandingCents),
    status: params.invoiceRawStatus === 'Draft' ? 'Draft' : 'Unpaid',
    firestoreStatus: 'issued',
  }
}

/**
 * Pure helper that computes all associated records that will be permanently
 * deleted or reconciled when deleting an Invoice, Quotation, or Receipt.
 * Used to present a transparent pre-deletion impact summary to the administrator.
 */
export function buildDocumentDeletionImpact(params: {
  target: DeletableDocSummary
  allDocs: readonly DeletableDocSummary[]
  payments: readonly PaymentRecord[]
  asOfDate: string
}): DeletionImpactSummary {
  const { target, allDocs, payments, asOfDate } = params
  const linkedReceipts: Array<{ id: string; number: string; amount: number }> = []
  const linkedPayments: Array<{ id: string; amount: number; method: string }> = []
  let affectedInvoice: DeletionImpactSummary['affectedInvoice'] = null
  let preservedConvertedInvoice: DeletionImpactSummary['preservedConvertedInvoice'] = null
  const warnings: string[] = []

  if (target.kind === 'Invoice') {
    const invoicePayments = payments.filter(p => p.invoiceId === target.id)
    const paymentIdSet = new Set(invoicePayments.map(p => p.id))

    for (const p of invoicePayments) {
      linkedPayments.push({
        id: p.id,
        amount: p.amountReceived,
        method: p.paymentMethod || 'Recorded payment',
      })
    }

    for (const d of allDocs) {
      if (d.kind === 'Receipt' && (d.relatedInvoiceId === target.id || paymentIdSet.has(d.id) || (d.paymentId && paymentIdSet.has(d.paymentId)))) {
        linkedReceipts.push({
          id: d.id,
          number: d.number || d.id,
          amount: d.amountPaid || d.grandTotal,
        })
      }
    }

    if (linkedReceipts.length > 0 || linkedPayments.length > 0) {
      warnings.push(
        `This invoice has ${linkedPayments.length} recorded payment${linkedPayments.length === 1 ? '' : 's'} and ${linkedReceipts.length} linked receipt${linkedReceipts.length === 1 ? '' : 's'}. Deleting this invoice will also permanently delete all linked payments and receipts to prevent orphaned records.`,
      )
    }
  } else if (target.kind === 'Receipt') {
    const paymentId = target.paymentId || target.id
    const matchedPayment = payments.find(p => p.id === paymentId)
    if (matchedPayment) {
      linkedPayments.push({
        id: matchedPayment.id,
        amount: matchedPayment.amountReceived,
        method: matchedPayment.paymentMethod || 'Recorded payment',
      })
    }

    const parentInvoiceId = target.relatedInvoiceId || matchedPayment?.invoiceId
    const parentInvoice = parentInvoiceId
      ? allDocs.find(d => d.id === parentInvoiceId && d.kind === 'Invoice')
      : undefined

    if (parentInvoice) {
      const receiptStatusMap = new Map<string, FinancialDocStatus>()
      for (const d of allDocs) {
        if (d.kind === 'Receipt') receiptStatusMap.set(d.id, d.status)
      }

      const previousPaidCents = payments
        .filter(p => {
          if (p.invoiceId !== parentInvoice.id || !isPaymentValid(p)) return false
          const rStatus = receiptStatusMap.get(p.id)
          if (rStatus && !isReceiptStatusActive(rStatus)) return false
          return true
        })
        .reduce((sum, p) => sum + toCents(p.amountReceived), 0)

      const remainingPaidCents = payments
        .filter(p => {
          if (p.invoiceId !== parentInvoice.id || p.id === paymentId || !isPaymentValid(p)) return false
          const rStatus = receiptStatusMap.get(p.id)
          if (rStatus && !isReceiptStatusActive(rStatus)) return false
          return true
        })
        .reduce((sum, p) => sum + toCents(p.amountReceived), 0)

      const reconciled = computeReconciledInvoiceAfterPaymentRemoval({
        invoiceGrandTotal: parentInvoice.grandTotal,
        invoiceDueDate: parentInvoice.dueDate,
        invoiceRawStatus: parentInvoice.status,
        remainingValidPaidCents: remainingPaidCents,
        asOfDate,
      })

      affectedInvoice = {
        id: parentInvoice.id,
        number: parentInvoice.number || parentInvoice.id,
        previousPaid: fromCents(previousPaidCents),
        nextPaid: reconciled.amountPaid,
        nextOutstanding: reconciled.outstandingBalance,
        nextStatus: reconciled.status,
      }

      warnings.push(
        `The linked payment record will be permanently removed and invoice ${affectedInvoice.number} will be recalculated automatically.`,
      )
    }
  } else if (target.kind === 'Quotation') {
    const converted = allDocs.find(
      d => d.kind === 'Invoice' && d.originalQuotationId === target.id,
    )
    if (converted) {
      preservedConvertedInvoice = {
        id: converted.id,
        number: converted.number || converted.id,
      }
      warnings.push(
        `Converted invoice ${preservedConvertedInvoice.number} will remain intact and will not be deleted.`,
      )
    }
  }

  return {
    target,
    linkedReceipts,
    linkedPayments,
    affectedInvoice,
    preservedConvertedInvoice,
    totalRecordsToDelete: 1 + linkedReceipts.length + linkedPayments.length,
    warnings,
  }
}

export function isValidFirestoreDocumentId(id: unknown): id is string {
  if (typeof id !== 'string') return false
  const trimmed = id.trim()
  if (!trimmed || trimmed.length > 128) return false
  if (trimmed.includes('/') || trimmed === '.' || trimmed === '..' || trimmed.includes('..')) {
    return false
  }
  return /^[A-Za-z0-9_-]+$/.test(trimmed)
}
