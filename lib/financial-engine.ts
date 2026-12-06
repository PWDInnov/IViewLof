export type FinancialDocKind = 'Invoice' | 'Quotation' | 'Receipt'

export type FinancialDocStatus =
  | 'Draft'
  | 'Issued'
  | 'Paid'
  | 'Partially paid'
  | 'Unpaid'
  | 'Overdue'
  | 'Cancelled'
  | 'Void'
  | 'Accepted'
  | 'Rejected'
  | 'Expired'

export type PaymentMethod = 'Cash' | 'Bank Transfer' | 'Card'

export const VALID_PAYMENT_METHODS: readonly PaymentMethod[] = [
  'Cash',
  'Bank Transfer',
  'Card',
] as const

export type DiscountType = 'percentage' | 'fixed'

export type DocumentDiscount = {
  type: DiscountType
  value: number
}

export type FinancialLineItemInput = {
  id: string
  description: string
  quantity: number
  unitPrice: number
  discount: number
  discountType?: DiscountType
  vat: boolean
  category?: string
}

export type FinancialOptions = {
  vatRegistered: boolean
  vatRate: number
  vatInclusive: boolean
  documentDiscount?: DocumentDiscount | null
}

export type CalculatedLineItem = {
  id: string
  quantity: number
  unitPriceCents: number
  unitPrice: number
  discountType: DiscountType
  discountValue: number
  grossCents: number
  grossAmount: number
  discountCents: number
  discountAmount: number
  discountedCents: number
  discountedAmount: number
  taxableCents: number
  taxableAmount: number
  vatRateApplied: number
  vatCents: number
  vatAmount: number
  subtotalCents: number
  subtotal: number
  lineTotalCents: number
  lineTotal: number
}

export type DocumentFinancials = {
  lines: CalculatedLineItem[]
  grossTotalCents: number
  grossTotal: number
  discountTotalCents: number
  discountTotal: number
  taxableAmountCents: number
  taxableAmount: number
  subtotalCents: number
  subtotal: number
  vatTotalCents: number
  vatTotal: number
  grandTotalCents: number
  grandTotal: number
}

export type FinancialSnapshot = {
  subtotal: number
  discountTotal: number
  taxableAmount?: number
  vatTotal: number
  grandTotal: number
}

export type FinancialDocumentInput = {
  id: string
  kind: FinancialDocKind
  number: string
  date: string
  dueDate: string
  items: FinancialLineItemInput[]
  status: FinancialDocStatus
  amountPaid: number
  relatedInvoice?: string
  paymentId?: string
  originalQuotationId?: string
  vatRegistered: boolean
  vatRate: number
  vatInclusive: boolean
  financialSnapshot?: FinancialSnapshot
}

export type PaymentRecord = {
  id: string
  paymentNumber: string
  invoiceId: string
  invoiceNumber: string
  customerId?: string
  customerName?: string
  amountReceived: number
  paymentMethod: string
  paymentReference: string
  paymentDate: string
  description: string
  status: string
}

export type ReconciledDocument = {
  id: string
  kind: FinancialDocKind
  financials: DocumentFinancials
  amountPaidCents: number
  amountPaid: number
  outstandingCents: number
  outstanding: number
  status: FinancialDocStatus
  isActiveIssued: boolean
  isValidReceipt: boolean
}

export type DashboardMetrics = {
  issuedInvoiceCount: number
  issuedInvoiceValueCents: number
  issuedInvoiceValue: number
  paidInvoiceCount: number
  unpaidInvoiceCount: number
  partiallyPaidInvoiceCount: number
  overdueInvoiceCount: number
  openInvoiceCount: number

  issuedQuotationCount: number
  quotedValueCents: number
  quotedValue: number
  acceptedQuotationCount: number
  pendingQuotationCount: number
  rejectedQuotationCount: number
  expiredQuotationCount: number

  validReceiptCount: number
  totalPaymentsReceivedCents: number
  totalPaymentsReceived: number

  outstandingBalanceCents: number
  outstandingBalance: number
  invoicesWithOutstandingCount: number
}

export type BusinessReconciliation = {
  byId: Map<string, ReconciledDocument>
  metrics: DashboardMetrics
  validPaymentCount: number
  totalPaymentsReceivedCents: number
  totalPaymentsReceived: number
}

/**
 * Returns today's date in YYYY-MM-DD format using local calendar date.
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Rounds a finite floating-point number to the nearest integer (half away from zero),
 * neutralizing binary float artifacts such as 1.005 * 100 === 100.49999999999999.
 */
export function roundNumericToInteger(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0
  const sign = value < 0 ? -1 : 1
  const abs = Math.abs(value)
  const nearest = Math.round(abs)
  if (Math.abs(abs - nearest) < 1e-9) {
    return sign * nearest
  }
  const normalized = Number(abs.toPrecision(12))
  return sign * Math.round(normalized)
}

/**
 * Converts a major-unit currency amount (NAD) to integer minor units (cents).
 */
export function toCents(amount: number): number {
  if (!Number.isFinite(amount) || amount === 0) return 0
  return roundNumericToInteger(amount * 100)
}

/**
 * Converts integer minor units (cents) back to a major-unit currency number with max 2 decimals.
 */
export function fromCents(cents: number): number {
  if (!Number.isFinite(cents) || cents === 0) return 0
  const truncated = Math.trunc(cents)
  return truncated === 0 ? 0 : truncated / 100
}

/**
 * Rounds a currency amount to exact 2 decimal places using integer minor units.
 */
export function roundCurrency(amount: number): number {
  return fromCents(toCents(amount))
}

/**
 * Deterministically formats a NAD amount as `N$ 1,250.00` (always 2 decimal places).
 */
export function formatCurrencyNAD(amount: number): string {
  return formatCentsNAD(toCents(amount))
}

/**
 * Deterministically formats integer cents as `N$ 1,250.00`.
 */
export function formatCentsNAD(cents: number): string {
  const safeCents = Number.isFinite(cents) ? Math.trunc(cents) : 0
  const negative = safeCents < 0
  const absCents = Math.abs(safeCents)
  const whole = Math.floor(absCents / 100)
  const frac = String(absCents % 100).padStart(2, '0')
  const formattedWhole = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${negative ? '-' : ''}N$ ${formattedWhole}.${frac}`
}

export function sanitizeNonNegative(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return value
}

export function clampPercentage(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  if (value >= 100) return 100
  return value
}

export function isValidPaymentMethod(method: unknown): method is PaymentMethod {
  return typeof method === 'string' && (VALID_PAYMENT_METHODS as readonly string[]).includes(method)
}

export function isValidVatRate(rate: number): boolean {
  return Number.isFinite(rate) && rate >= 0 && rate <= 100
}

/**
 * Validates line items before persisting or issuing a document.
 */
export function validateLineItems(items: FinancialLineItemInput[]): void {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Add at least one service item.')
  }
  for (const [index, item] of items.entries()) {
    const label = index + 1
    if (!item.description || !item.description.trim()) {
      throw new Error(`Add a description for item ${label}.`)
    }
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      throw new Error(`Quantity for item ${label} must be greater than zero.`)
    }
    if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
      throw new Error(`Unit price for item ${label} cannot be negative.`)
    }
    const discountType: DiscountType = item.discountType === 'fixed' ? 'fixed' : 'percentage'
    if (!Number.isFinite(item.discount) || item.discount < 0) {
      throw new Error(`Discount for item ${label} cannot be negative.`)
    }
    if (discountType === 'percentage') {
      if (item.discount > 100) {
        throw new Error(`Discount for item ${label} must be between 0 and 100.`)
      }
    } else {
      const grossCents = roundNumericToInteger(item.quantity * toCents(item.unitPrice))
      if (toCents(item.discount) > grossCents) {
        throw new Error(`Discount for item ${label} cannot exceed the line amount.`)
      }
    }
  }
}

/**
 * Validates VAT configuration before saving settings or issuing documents.
 */
export function validateVatConfiguration(vatRegistered: boolean, vatRate: number): void {
  if (vatRegistered && !isValidVatRate(vatRate)) {
    throw new Error('VAT rate must be between 0 and 100 percent.')
  }
}

/**
 * Calculates a single line item in integer cents with safe handling for invalid inputs.
 */
export function calculateLineItem(
  item: FinancialLineItemInput,
  options: Pick<FinancialOptions, 'vatRegistered' | 'vatRate' | 'vatInclusive'>,
): CalculatedLineItem {
  const quantity = sanitizeNonNegative(item.quantity)
  const unitPriceCents = toCents(sanitizeNonNegative(item.unitPrice))
  const discountType: DiscountType = item.discountType === 'fixed' ? 'fixed' : 'percentage'
  const grossCents = roundNumericToInteger(quantity * unitPriceCents)

  let discountValue = 0
  let discountCents = 0
  if (discountType === 'fixed') {
    const requestedDiscountCents = toCents(sanitizeNonNegative(item.discount))
    discountCents = Math.min(grossCents, requestedDiscountCents)
    discountValue = fromCents(discountCents)
  } else {
    discountValue = clampPercentage(item.discount)
    discountCents = Math.min(grossCents, roundNumericToInteger((grossCents * discountValue) / 100))
  }

  const discountedCents = Math.max(0, grossCents - discountCents)
  const effectiveVatRate = options.vatRegistered && item.vat && isValidVatRate(options.vatRate) ? options.vatRate : 0

  let vatCents = 0
  let subtotalCents = discountedCents
  let taxableCents = 0
  let lineTotalCents = discountedCents

  if (effectiveVatRate > 0 && discountedCents > 0) {
    if (options.vatInclusive) {
      vatCents = roundNumericToInteger((discountedCents * effectiveVatRate) / (100 + effectiveVatRate))
      subtotalCents = discountedCents - vatCents
      taxableCents = subtotalCents
      lineTotalCents = discountedCents
    } else {
      taxableCents = discountedCents
      vatCents = roundNumericToInteger((discountedCents * effectiveVatRate) / 100)
      subtotalCents = discountedCents
      lineTotalCents = discountedCents + vatCents
    }
  }

  return {
    id: item.id,
    quantity,
    unitPriceCents,
    unitPrice: fromCents(unitPriceCents),
    discountType,
    discountValue,
    grossCents,
    grossAmount: fromCents(grossCents),
    discountCents,
    discountAmount: fromCents(discountCents),
    discountedCents,
    discountedAmount: fromCents(discountedCents),
    taxableCents,
    taxableAmount: fromCents(taxableCents),
    vatRateApplied: effectiveVatRate,
    vatCents,
    vatAmount: fromCents(vatCents),
    subtotalCents,
    subtotal: fromCents(subtotalCents),
    lineTotalCents,
    lineTotal: fromCents(lineTotalCents),
  }
}

/**
 * Convenience helper for the line amount shown in the document table
 * (discounted line amount before document-level VAT addition in exclusive mode,
 * or VAT-inclusive discounted line amount in inclusive mode).
 */
export function calculateLineDisplayAmount(item: FinancialLineItemInput): number {
  return calculateLineItem(item, { vatRegistered: false, vatRate: 0, vatInclusive: false }).discountedAmount
}

/**
 * Calculates full document financials from line items using integer minor units (cents).
 * Line-item subtotals, VAT amounts, and line totals always reconcile exactly with document totals.
 */
export function calculateDocumentFinancials(
  items: FinancialLineItemInput[],
  options: FinancialOptions,
): DocumentFinancials {
  const safeItems = Array.isArray(items) ? items : []
  const vatRegistered = options.vatRegistered === true
  const vatRate = isValidVatRate(options.vatRate) ? options.vatRate : 0
  const vatInclusive = options.vatInclusive === true

  // Step 1: Compute line-level discounted amounts before optional document-level discount
  const baseLines = safeItems.map(item =>
    calculateLineItem(item, { vatRegistered, vatRate, vatInclusive }),
  )

  const docDiscount = options.documentDiscount
  const hasDocDiscount =
    Boolean(docDiscount) &&
    Number.isFinite(docDiscount!.value) &&
    docDiscount!.value > 0 &&
    baseLines.length > 0

  if (!hasDocDiscount) {
    let grossTotalCents = 0
    let discountTotalCents = 0
    let taxableAmountCents = 0
    let subtotalCents = 0
    let vatTotalCents = 0
    let grandTotalCents = 0

    for (const line of baseLines) {
      grossTotalCents += line.grossCents
      discountTotalCents += line.discountCents
      taxableAmountCents += line.taxableCents
      subtotalCents += line.subtotalCents
      vatTotalCents += line.vatCents
      grandTotalCents += line.lineTotalCents
    }

    return {
      lines: baseLines,
      grossTotalCents,
      grossTotal: fromCents(grossTotalCents),
      discountTotalCents,
      discountTotal: fromCents(discountTotalCents),
      taxableAmountCents,
      taxableAmount: fromCents(taxableAmountCents),
      subtotalCents,
      subtotal: fromCents(subtotalCents),
      vatTotalCents,
      vatTotal: fromCents(vatTotalCents),
      grandTotalCents,
      grandTotal: fromCents(grandTotalCents),
    }
  }

  // Step 2: Apply optional document-level discount proportionally across lines before VAT
  const totalBaseDiscountedCents = baseLines.reduce((sum, line) => sum + line.discountedCents, 0)
  const docDiscountCents =
    docDiscount!.type === 'fixed'
      ? Math.min(totalBaseDiscountedCents, toCents(sanitizeNonNegative(docDiscount!.value)))
      : Math.min(
          totalBaseDiscountedCents,
          roundNumericToInteger((totalBaseDiscountedCents * clampPercentage(docDiscount!.value)) / 100),
        )

  let remainingDocDiscountCents = docDiscountCents
  const adjustedLines: CalculatedLineItem[] = baseLines.map((line, index) => {
    const isLast = index === baseLines.length - 1
    const shareCents =
      totalBaseDiscountedCents <= 0
        ? 0
        : isLast
          ? Math.min(line.discountedCents, remainingDocDiscountCents)
          : Math.min(
              line.discountedCents,
              roundNumericToInteger((docDiscountCents * line.discountedCents) / totalBaseDiscountedCents),
            )
    remainingDocDiscountCents = Math.max(0, remainingDocDiscountCents - shareCents)

    const totalLineDiscountCents = line.discountCents + shareCents
    const discountedCents = Math.max(0, line.discountedCents - shareCents)
    const effectiveVatRate = line.vatRateApplied

    let vatCents = 0
    let subtotalCents = discountedCents
    let taxableCents = 0
    let lineTotalCents = discountedCents

    if (effectiveVatRate > 0 && discountedCents > 0) {
      if (vatInclusive) {
        vatCents = roundNumericToInteger((discountedCents * effectiveVatRate) / (100 + effectiveVatRate))
        subtotalCents = discountedCents - vatCents
        taxableCents = subtotalCents
        lineTotalCents = discountedCents
      } else {
        taxableCents = discountedCents
        vatCents = roundNumericToInteger((discountedCents * effectiveVatRate) / 100)
        subtotalCents = discountedCents
        lineTotalCents = discountedCents + vatCents
      }
    }

    return {
      ...line,
      discountCents: totalLineDiscountCents,
      discountAmount: fromCents(totalLineDiscountCents),
      discountedCents,
      discountedAmount: fromCents(discountedCents),
      taxableCents,
      taxableAmount: fromCents(taxableCents),
      vatCents,
      vatAmount: fromCents(vatCents),
      subtotalCents,
      subtotal: fromCents(subtotalCents),
      lineTotalCents,
      lineTotal: fromCents(lineTotalCents),
    }
  })

  let grossTotalCents = 0
  let discountTotalCents = 0
  let taxableAmountCents = 0
  let subtotalCents = 0
  let vatTotalCents = 0
  let grandTotalCents = 0

  for (const line of adjustedLines) {
    grossTotalCents += line.grossCents
    discountTotalCents += line.discountCents
    taxableAmountCents += line.taxableCents
    subtotalCents += line.subtotalCents
    vatTotalCents += line.vatCents
    grandTotalCents += line.lineTotalCents
  }

  return {
    lines: adjustedLines,
    grossTotalCents,
    grossTotal: fromCents(grossTotalCents),
    discountTotalCents,
    discountTotal: fromCents(discountTotalCents),
    taxableAmountCents,
    taxableAmount: fromCents(taxableAmountCents),
    subtotalCents,
    subtotal: fromCents(subtotalCents),
    vatTotalCents,
    vatTotal: fromCents(vatTotalCents),
    grandTotalCents,
    grandTotal: fromCents(grandTotalCents),
  }
}

/**
 * Resolves a document's financials.
 * For historical non-draft documents with a valid stored financial snapshot, preserves
 * the original issued snapshot instead of silently recalculating.
 */
export function resolveDocumentFinancials(doc: FinancialDocumentInput): DocumentFinancials {
  const computed = calculateDocumentFinancials(doc.items, {
    vatRegistered: doc.kind === 'Receipt' ? false : doc.vatRegistered,
    vatRate: doc.kind === 'Receipt' ? 0 : doc.vatRate,
    vatInclusive: doc.kind === 'Receipt' ? false : doc.vatInclusive,
  })

  if (doc.status !== 'Draft' && doc.financialSnapshot) {
    const snap = doc.financialSnapshot
    const validNumbers =
      Number.isFinite(snap.subtotal) &&
      Number.isFinite(snap.vatTotal) &&
      Number.isFinite(snap.grandTotal) &&
      snap.subtotal >= 0 &&
      snap.vatTotal >= 0 &&
      snap.grandTotal >= 0

    if (validNumbers) {
      const subtotalCents = toCents(snap.subtotal)
      const vatTotalCents = toCents(snap.vatTotal)
      const grandTotalCents = toCents(snap.grandTotal)
      const discountTotalCents = Number.isFinite(snap.discountTotal) && snap.discountTotal >= 0
        ? toCents(snap.discountTotal)
        : computed.discountTotalCents
      const taxableAmountCents =
        typeof snap.taxableAmount === 'number' && Number.isFinite(snap.taxableAmount) && snap.taxableAmount >= 0
          ? toCents(snap.taxableAmount)
          : computed.taxableAmountCents

      const vatConsistent = doc.vatRegistered || vatTotalCents === 0
      if (vatConsistent && subtotalCents + vatTotalCents === grandTotalCents) {
        return {
          ...computed,
          discountTotalCents,
          discountTotal: fromCents(discountTotalCents),
          taxableAmountCents,
          taxableAmount: fromCents(taxableAmountCents),
          subtotalCents,
          subtotal: fromCents(subtotalCents),
          vatTotalCents,
          vatTotal: fromCents(vatTotalCents),
          grandTotalCents,
          grandTotal: fromCents(grandTotalCents),
        }
      }
    }
  }

  return computed
}

/**
 * Checks if a payment status represents a valid recorded payment.
 */
export function isPaymentRecordValid(payment: PaymentRecord): boolean {
  const status = String(payment.status ?? '').trim().toLowerCase()
  if (status !== 'recorded') return false
  return toCents(payment.amountReceived) > 0
}

/**
 * Checks if a receipt document represents a valid issued receipt.
 */
export function isReceiptStatusValid(status: FinancialDocStatus): boolean {
  return status !== 'Draft' && status !== 'Void' && status !== 'Cancelled'
}

/**
 * Computes invoice payment summary and authoritative status from valid payment amounts.
 */
export function calculateInvoiceStatusAndBalance(params: {
  rawStatus: FinancialDocStatus
  grandTotalCents: number
  paidCents: number
  dueDate: string
  asOfDate?: string
}): {
  status: FinancialDocStatus
  paidCents: number
  outstandingCents: number
  isActiveIssued: boolean
} {
  const asOfDate = params.asOfDate ?? getLocalDateString()
  const grandTotalCents = Math.max(0, Math.trunc(params.grandTotalCents))

  if (params.rawStatus === 'Draft' || params.rawStatus === 'Cancelled' || params.rawStatus === 'Void') {
    const safePaidCents = params.rawStatus === 'Draft' ? 0 : Math.max(0, Math.trunc(params.paidCents))
    return {
      status: params.rawStatus,
      paidCents: safePaidCents,
      outstandingCents: params.rawStatus === 'Draft' ? grandTotalCents : 0,
      isActiveIssued: false,
    }
  }

  const paidCents = Math.max(0, Math.trunc(params.paidCents))
  const outstandingCents = Math.max(0, grandTotalCents - paidCents)

  let status: FinancialDocStatus
  if (grandTotalCents > 0 && outstandingCents === 0) {
    status = 'Paid'
  } else if (params.dueDate && params.dueDate < asOfDate && outstandingCents > 0) {
    status = 'Overdue'
  } else if (paidCents > 0 && outstandingCents > 0) {
    status = 'Partially paid'
  } else {
    status = 'Unpaid'
  }

  return {
    status,
    paidCents,
    outstandingCents,
    isActiveIssued: true,
  }
}

/**
 * Computes quotation status, accounting for expiry date on pending issued quotations.
 */
export function calculateQuotationStatus(
  rawStatus: FinancialDocStatus,
  expiryDate: string,
  asOfDate: string = getLocalDateString(),
): FinancialDocStatus {
  if (rawStatus === 'Issued' && expiryDate && expiryDate < asOfDate) {
    return 'Expired'
  }
  return rawStatus
}

/**
 * Validates a payment attempt against an invoice before recording.
 */
export function validatePaymentSubmission(params: {
  amount: number
  method: string
  invoiceKind?: FinancialDocKind
  invoiceStatus?: FinancialDocStatus
  outstandingCents: number
  paymentId: string
  existingPaymentIds?: ReadonlySet<string>
}): { amountCents: number; method: PaymentMethod } {
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new Error('Enter a payment amount greater than zero.')
  }
  const amountCents = toCents(params.amount)
  if (amountCents <= 0) {
    throw new Error('Enter a payment amount greater than zero.')
  }
  if (!isValidPaymentMethod(params.method)) {
    throw new Error('Select a valid payment method (Cash, Bank Transfer, or Card).')
  }
  if (params.invoiceKind !== 'Invoice') {
    throw new Error('The selected invoice could not be found.')
  }
  if (
    !params.invoiceStatus ||
    params.invoiceStatus === 'Draft' ||
    params.invoiceStatus === 'Cancelled' ||
    params.invoiceStatus === 'Void'
  ) {
    throw new Error('Only an active issued invoice can receive a payment.')
  }
  if (params.existingPaymentIds?.has(params.paymentId)) {
    throw new Error('This payment has already been recorded.')
  }
  const remainingCents = Math.max(0, Math.trunc(params.outstandingCents))
  if (remainingCents <= 0) {
    throw new Error('This invoice has already been paid in full.')
  }
  if (amountCents > remainingCents) {
    throw new Error(`Payment exceeds the remaining invoice balance of ${formatCentsNAD(remainingCents)}.`)
  }
  return { amountCents, method: params.method }
}

/**
 * Finds an existing non-cancelled, non-void invoice already converted from a quotation.
 */
export function findExistingConvertedInvoice<T extends Pick<FinancialDocumentInput, 'id' | 'kind' | 'status' | 'originalQuotationId' | 'number'>>(
  quotationId: string,
  docs: readonly T[],
): T | undefined {
  if (!quotationId) return undefined
  return docs.find(
    doc =>
      doc.kind === 'Invoice' &&
      doc.originalQuotationId === quotationId &&
      doc.status !== 'Cancelled' &&
      doc.status !== 'Void',
  )
}

/**
 * Reconciles all documents, authoritative payment records, and dashboard metrics in one pass.
 * Guarantees:
 * - Zero double-counting between `payments` and `receipt` documents.
 * - Draft, cancelled, and void documents are excluded from issued metrics.
 * - Voided or draft receipts contribute N$ 0.00 to money received and invoice paid balances.
 * - Quotations never contribute to revenue or money received.
 * - Invoices never become Paid without valid payment transactions covering their total.
 */
export function reconcileBusinessFinancials(
  docs: readonly FinancialDocumentInput[],
  payments: readonly PaymentRecord[] = [],
  asOfDate: string = getLocalDateString(),
): BusinessReconciliation {
  const receiptById = new Map<string, FinancialDocumentInput>()
  const receiptByPaymentId = new Map<string, FinancialDocumentInput>()
  const invoiceById = new Map<string, FinancialDocumentInput>()

  for (const doc of docs) {
    if (doc.kind === 'Receipt') {
      receiptById.set(doc.id, doc)
      if (doc.paymentId) receiptByPaymentId.set(doc.paymentId, doc)
    } else if (doc.kind === 'Invoice') {
      invoiceById.set(doc.id, doc)
    }
  }

  const paymentById = new Map<string, PaymentRecord>()
  for (const payment of payments) {
    if (payment.id) paymentById.set(payment.id, payment)
  }

  // Build deduplicated authoritative ledger of valid payment transactions
  type LedgerEntry = { id: string; invoiceId: string; amountCents: number }
  const validLedger = new Map<string, LedgerEntry>()

  for (const payment of payments) {
    if (!isPaymentRecordValid(payment)) continue
    const linkedReceipt = receiptByPaymentId.get(payment.id) ?? receiptById.get(payment.id)
    if (linkedReceipt && !isReceiptStatusValid(linkedReceipt.status)) continue
    const targetInvoice = payment.invoiceId ? invoiceById.get(payment.invoiceId) : undefined
    if (targetInvoice && targetInvoice.status === 'Draft') continue

    validLedger.set(payment.id, {
      id: payment.id,
      invoiceId: payment.invoiceId,
      amountCents: toCents(payment.amountReceived),
    })
  }

  // Include valid issued receipts that do not already have a matching payment record (backward compatibility)
  for (const doc of docs) {
    if (doc.kind !== 'Receipt') continue
    if (!isReceiptStatusValid(doc.status)) continue
    const ledgerKey = doc.paymentId || doc.id
    if (validLedger.has(ledgerKey)) continue
    // If a payment record exists for this receipt and was invalid (e.g. voided), do not include it
    const matchingPayment = paymentById.get(ledgerKey) ?? paymentById.get(doc.id)
    if (matchingPayment && !isPaymentRecordValid(matchingPayment)) continue

    const targetInvoice = doc.relatedInvoice ? invoiceById.get(doc.relatedInvoice) : undefined
    if (targetInvoice && targetInvoice.status === 'Draft') continue

    const receiptFinancials = resolveDocumentFinancials(doc)
    if (receiptFinancials.grandTotalCents <= 0) continue

    validLedger.set(ledgerKey, {
      id: ledgerKey,
      invoiceId: doc.relatedInvoice ?? '',
      amountCents: receiptFinancials.grandTotalCents,
    })
  }

  // Aggregate authoritative paid cents per invoice
  const paidByInvoiceId = new Map<string, number>()
  let totalPaymentsReceivedCents = 0
  for (const entry of validLedger.values()) {
    totalPaymentsReceivedCents += entry.amountCents
    if (entry.invoiceId) {
      paidByInvoiceId.set(entry.invoiceId, (paidByInvoiceId.get(entry.invoiceId) ?? 0) + entry.amountCents)
    }
  }

  const byId = new Map<string, ReconciledDocument>()

  let issuedInvoiceCount = 0
  let issuedInvoiceValueCents = 0
  let paidInvoiceCount = 0
  let unpaidInvoiceCount = 0
  let partiallyPaidInvoiceCount = 0
  let overdueInvoiceCount = 0
  let openInvoiceCount = 0
  let outstandingBalanceCents = 0
  let invoicesWithOutstandingCount = 0

  let issuedQuotationCount = 0
  let quotedValueCents = 0
  let acceptedQuotationCount = 0
  let pendingQuotationCount = 0
  let rejectedQuotationCount = 0
  let expiredQuotationCount = 0

  let validReceiptCount = 0

  for (const doc of docs) {
    const financials = resolveDocumentFinancials(doc)

    if (doc.kind === 'Invoice') {
      const paidCents = paidByInvoiceId.get(doc.id) ?? 0
      const resolved = calculateInvoiceStatusAndBalance({
        rawStatus: doc.status,
        grandTotalCents: financials.grandTotalCents,
        paidCents,
        dueDate: doc.dueDate,
        asOfDate,
      })

      byId.set(doc.id, {
        id: doc.id,
        kind: doc.kind,
        financials,
        amountPaidCents: resolved.paidCents,
        amountPaid: fromCents(resolved.paidCents),
        outstandingCents: resolved.outstandingCents,
        outstanding: fromCents(resolved.outstandingCents),
        status: resolved.status,
        isActiveIssued: resolved.isActiveIssued,
        isValidReceipt: false,
      })

      if (resolved.isActiveIssued) {
        issuedInvoiceCount += 1
        issuedInvoiceValueCents += financials.grandTotalCents
        outstandingBalanceCents += resolved.outstandingCents

        if (resolved.status === 'Paid') paidInvoiceCount += 1
        else if (resolved.status === 'Unpaid') unpaidInvoiceCount += 1
        else if (resolved.status === 'Partially paid') partiallyPaidInvoiceCount += 1
        else if (resolved.status === 'Overdue') overdueInvoiceCount += 1

        if (resolved.outstandingCents > 0) {
          openInvoiceCount += 1
          invoicesWithOutstandingCount += 1
        }
      }
    } else if (doc.kind === 'Quotation') {
      const status = calculateQuotationStatus(doc.status, doc.dueDate, asOfDate)
      const isActiveIssued = status !== 'Draft' && status !== 'Cancelled' && status !== 'Void'

      byId.set(doc.id, {
        id: doc.id,
        kind: doc.kind,
        financials,
        amountPaidCents: 0,
        amountPaid: 0,
        outstandingCents: 0,
        outstanding: 0,
        status,
        isActiveIssued,
        isValidReceipt: false,
      })

      if (isActiveIssued) {
        issuedQuotationCount += 1
        quotedValueCents += financials.grandTotalCents
        if (status === 'Accepted') acceptedQuotationCount += 1
        else if (status === 'Issued') pendingQuotationCount += 1
        else if (status === 'Rejected') rejectedQuotationCount += 1
        else if (status === 'Expired') expiredQuotationCount += 1
      }
    } else {
      // Receipt
      const ledgerKey = doc.paymentId || doc.id
      const isValidReceipt = isReceiptStatusValid(doc.status) && validLedger.has(ledgerKey)
      const amountCents = isValidReceipt ? (validLedger.get(ledgerKey)?.amountCents ?? financials.grandTotalCents) : 0

      if (isValidReceipt) validReceiptCount += 1

      byId.set(doc.id, {
        id: doc.id,
        kind: doc.kind,
        financials,
        amountPaidCents: amountCents,
        amountPaid: fromCents(amountCents),
        outstandingCents: 0,
        outstanding: 0,
        status: doc.status,
        isActiveIssued: isValidReceipt,
        isValidReceipt,
      })
    }
  }

  return {
    byId,
    validPaymentCount: validLedger.size,
    totalPaymentsReceivedCents,
    totalPaymentsReceived: fromCents(totalPaymentsReceivedCents),
    metrics: {
      issuedInvoiceCount,
      issuedInvoiceValueCents,
      issuedInvoiceValue: fromCents(issuedInvoiceValueCents),
      paidInvoiceCount,
      unpaidInvoiceCount,
      partiallyPaidInvoiceCount,
      overdueInvoiceCount,
      openInvoiceCount,

      issuedQuotationCount,
      quotedValueCents,
      quotedValue: fromCents(quotedValueCents),
      acceptedQuotationCount,
      pendingQuotationCount,
      rejectedQuotationCount,
      expiredQuotationCount,

      validReceiptCount,
      totalPaymentsReceivedCents,
      totalPaymentsReceived: fromCents(totalPaymentsReceivedCents),

      outstandingBalanceCents,
      outstandingBalance: fromCents(outstandingBalanceCents),
      invoicesWithOutstandingCount,
    },
  }
}
