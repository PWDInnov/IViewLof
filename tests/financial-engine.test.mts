import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateDocumentFinancials,
  calculateInvoiceStatusAndBalance,
  calculateLineDisplayAmount,
  calculateLineItem,
  findExistingConvertedInvoice,
  formatCurrencyNAD,
  reconcileBusinessFinancials,
  resolveDocumentFinancials,
  toCents,
  validateLineItems,
  validatePaymentSubmission,
  validateVatConfiguration,
  type FinancialDocumentInput,
  type FinancialLineItemInput,
  type PaymentRecord,
} from '../lib/financial-engine.ts'

function makeItem(overrides: Partial<FinancialLineItemInput> = {}): FinancialLineItemInput {
  return {
    id: overrides.id ?? 'item-1',
    description: overrides.description ?? 'Airport Transfer',
    quantity: overrides.quantity ?? 1,
    unitPrice: overrides.unitPrice ?? 0,
    discount: overrides.discount ?? 0,
    discountType: overrides.discountType,
    vat: overrides.vat ?? true,
    category: overrides.category,
  }
}

function makeDoc(overrides: Partial<FinancialDocumentInput> = {}): FinancialDocumentInput {
  return {
    id: overrides.id ?? 'doc-1',
    kind: overrides.kind ?? 'Invoice',
    number: overrides.number ?? 'INV-2026-0001',
    date: overrides.date ?? '2026-06-01',
    dueDate: overrides.dueDate ?? '2026-06-15',
    items: overrides.items ?? [makeItem({ quantity: 1, unitPrice: 1000 })],
    status: overrides.status ?? 'Issued',
    amountPaid: overrides.amountPaid ?? 0,
    relatedInvoice: overrides.relatedInvoice,
    paymentId: overrides.paymentId,
    originalQuotationId: overrides.originalQuotationId,
    vatRegistered: overrides.vatRegistered ?? false,
    vatRate: overrides.vatRate ?? 0,
    vatInclusive: overrides.vatInclusive ?? false,
    financialSnapshot: overrides.financialSnapshot,
  }
}

function makePayment(overrides: Partial<PaymentRecord> = {}): PaymentRecord {
  return {
    id: overrides.id ?? 'pay-1',
    paymentNumber: overrides.paymentNumber ?? 'RCP-2026-0001',
    invoiceId: overrides.invoiceId ?? 'inv-1',
    invoiceNumber: overrides.invoiceNumber ?? 'INV-2026-0001',
    amountReceived: overrides.amountReceived ?? 0,
    paymentMethod: overrides.paymentMethod ?? 'Bank Transfer',
    paymentReference: overrides.paymentReference ?? 'REF-1',
    paymentDate: overrides.paymentDate ?? '2026-06-02',
    description: overrides.description ?? 'Payment',
    status: overrides.status ?? 'recorded',
  }
}

test('TEST 1: Quantity 2 x N$500 = N$1,000', () => {
  const result = calculateDocumentFinancials(
    [makeItem({ quantity: 2, unitPrice: 500, discount: 0, vat: false })],
    { vatRegistered: false, vatRate: 0, vatInclusive: false },
  )
  assert.equal(result.subtotal, 1000)
  assert.equal(result.vatTotal, 0)
  assert.equal(result.grandTotal, 1000)
  assert.equal(formatCurrencyNAD(result.grandTotal), 'N$ 1,000.00')
})

test('TEST 2: Subtotal N$1,000, discount N$100, no VAT -> Expected total N$900', () => {
  const pctResult = calculateDocumentFinancials(
    [makeItem({ quantity: 1, unitPrice: 1000, discount: 10, discountType: 'percentage', vat: true })],
    { vatRegistered: false, vatRate: 0, vatInclusive: false },
  )
  assert.equal(pctResult.grossTotal, 1000)
  assert.equal(pctResult.discountTotal, 100)
  assert.equal(pctResult.subtotal, 900)
  assert.equal(pctResult.vatTotal, 0)
  assert.equal(pctResult.grandTotal, 900)

  const fixedResult = calculateDocumentFinancials(
    [makeItem({ quantity: 1, unitPrice: 1000, discount: 100, discountType: 'fixed', vat: true })],
    { vatRegistered: false, vatRate: 0, vatInclusive: false },
  )
  assert.equal(fixedResult.discountTotal, 100)
  assert.equal(fixedResult.subtotal, 900)
  assert.equal(fixedResult.grandTotal, 900)
})

test('TEST 3: N$1,000 VAT-exclusive at 15% -> VAT N$150, total N$1,150', () => {
  const result = calculateDocumentFinancials(
    [makeItem({ quantity: 1, unitPrice: 1000, discount: 0, vat: true })],
    { vatRegistered: true, vatRate: 15, vatInclusive: false },
  )
  assert.equal(result.subtotal, 1000)
  assert.equal(result.taxableAmount, 1000)
  assert.equal(result.vatTotal, 150)
  assert.equal(result.grandTotal, 1150)
})

test('TEST 4: N$1,150 VAT-inclusive at 15% -> VAT component N$150, total N$1,150', () => {
  const result = calculateDocumentFinancials(
    [makeItem({ quantity: 1, unitPrice: 1150, discount: 0, vat: true })],
    { vatRegistered: true, vatRate: 15, vatInclusive: true },
  )
  assert.equal(result.subtotal, 1000)
  assert.equal(result.taxableAmount, 1000)
  assert.equal(result.vatTotal, 150)
  assert.equal(result.grandTotal, 1150)
  assert.equal(result.subtotalCents + result.vatTotalCents, result.grandTotalCents)
})

test('TEST 5: Invoice N$4,025, payment N$2,000 -> Expected outstanding N$2,025', () => {
  const invoice = makeDoc({
    id: 'inv-5',
    number: 'INV-2026-0005',
    dueDate: '2026-06-30',
    items: [makeItem({ quantity: 1, unitPrice: 3500, vat: true })],
    vatRegistered: true,
    vatRate: 15,
    vatInclusive: false,
  })
  const receipt = makeDoc({
    id: 'rcp-5',
    kind: 'Receipt',
    number: 'RCP-2026-0005',
    relatedInvoice: 'inv-5',
    paymentId: 'rcp-5',
    items: [makeItem({ quantity: 1, unitPrice: 2000, vat: false })],
  })
  const payment = makePayment({ id: 'rcp-5', invoiceId: 'inv-5', amountReceived: 2000 })

  const rec = reconcileBusinessFinancials([invoice, receipt], [payment], '2026-06-10')
  const invRec = rec.byId.get('inv-5')!

  assert.equal(invRec.financials.grandTotal, 4025)
  assert.equal(invRec.amountPaid, 2000)
  assert.equal(invRec.outstanding, 2025)
  assert.equal(invRec.status, 'Partially paid')
  assert.equal(rec.metrics.totalPaymentsReceived, 2000)
  assert.equal(rec.metrics.validReceiptCount, 1)
  assert.equal(rec.metrics.outstandingBalance, 2025)
})

test('TEST 6: Invoice N$1,000, payments N$400 and N$600 -> Paid N$1,000, Outstanding N$0, Status Paid', () => {
  const invoice = makeDoc({
    id: 'inv-6',
    dueDate: '2026-06-30',
    items: [makeItem({ quantity: 1, unitPrice: 1000, vat: false })],
  })
  const p1 = makePayment({ id: 'pay-6a', invoiceId: 'inv-6', amountReceived: 400 })
  const p2 = makePayment({ id: 'pay-6b', invoiceId: 'inv-6', amountReceived: 600 })
  const r1 = makeDoc({ id: 'pay-6a', kind: 'Receipt', relatedInvoice: 'inv-6', paymentId: 'pay-6a', items: [makeItem({ quantity: 1, unitPrice: 400, vat: false })] })
  const r2 = makeDoc({ id: 'pay-6b', kind: 'Receipt', relatedInvoice: 'inv-6', paymentId: 'pay-6b', items: [makeItem({ quantity: 1, unitPrice: 600, vat: false })] })

  const rec = reconcileBusinessFinancials([invoice, r1, r2], [p1, p2], '2026-06-10')
  const invRec = rec.byId.get('inv-6')!

  assert.equal(invRec.amountPaid, 1000)
  assert.equal(invRec.outstanding, 0)
  assert.equal(invRec.status, 'Paid')
  assert.equal(rec.metrics.paidInvoiceCount, 1)
  assert.equal(rec.metrics.openInvoiceCount, 0)
  assert.equal(rec.metrics.outstandingBalance, 0)
  assert.equal(rec.metrics.totalPaymentsReceived, 1000)
  assert.equal(rec.metrics.validReceiptCount, 2)
})

test('TEST 7: Unpaid invoice with past due date -> Expected status Overdue', () => {
  const invoice = makeDoc({
    id: 'inv-7',
    dueDate: '2026-05-01',
    items: [makeItem({ quantity: 1, unitPrice: 1000 })],
  })
  const rec = reconcileBusinessFinancials([invoice], [], '2026-06-10')
  const invRec = rec.byId.get('inv-7')!

  assert.equal(invRec.status, 'Overdue')
  assert.equal(invRec.outstanding, 1000)
  assert.equal(rec.metrics.overdueInvoiceCount, 1)
  assert.equal(rec.metrics.invoicesWithOutstandingCount, 1)
})

test('TEST 8: Quotation N$5,000 accepted -> Expected money received N$0', () => {
  const quote = makeDoc({
    id: 'qtn-8',
    kind: 'Quotation',
    number: 'QTN-2026-0008',
    status: 'Accepted',
    items: [makeItem({ quantity: 5, unitPrice: 1000, vat: false })],
  })
  const rec = reconcileBusinessFinancials([quote], [], '2026-06-10')

  assert.equal(rec.metrics.issuedQuotationCount, 1)
  assert.equal(rec.metrics.quotedValue, 5000)
  assert.equal(rec.metrics.acceptedQuotationCount, 1)
  assert.equal(rec.metrics.pendingQuotationCount, 0)
  assert.equal(rec.metrics.totalPaymentsReceived, 0)
  assert.equal(rec.metrics.issuedInvoiceValue, 0)
})

test('TEST 9: Voided receipt -> Expected contribution to received payments N$0', () => {
  const invoice = makeDoc({
    id: 'inv-9',
    dueDate: '2026-06-30',
    items: [makeItem({ quantity: 1, unitPrice: 1500 })],
    amountPaid: 1500,
  })
  const voidReceipt = makeDoc({
    id: 'rcp-9',
    kind: 'Receipt',
    number: 'RCP-2026-0009',
    status: 'Void',
    relatedInvoice: 'inv-9',
    paymentId: 'rcp-9',
    items: [makeItem({ quantity: 1, unitPrice: 1500, vat: false })],
  })
  const linkedPayment = makePayment({ id: 'rcp-9', invoiceId: 'inv-9', amountReceived: 1500, status: 'recorded' })

  const rec = reconcileBusinessFinancials([invoice, voidReceipt], [linkedPayment], '2026-06-10')
  const invRec = rec.byId.get('inv-9')!

  assert.equal(rec.metrics.validReceiptCount, 0)
  assert.equal(rec.metrics.totalPaymentsReceived, 0)
  assert.equal(invRec.amountPaid, 0)
  assert.equal(invRec.outstanding, 1500)
  assert.equal(invRec.status, 'Unpaid')
})

test('TEST 10: Company not VAT registered -> Expected VAT charged N$0', () => {
  const result = calculateDocumentFinancials(
    [makeItem({ quantity: 3, unitPrice: 1000, vat: true })],
    { vatRegistered: false, vatRate: 15, vatInclusive: false },
  )
  assert.equal(result.vatTotal, 0)
  assert.equal(result.subtotal, 3000)
  assert.equal(result.grandTotal, 3000)

  const inclusiveResult = calculateDocumentFinancials(
    [makeItem({ quantity: 3, unitPrice: 1000, vat: true })],
    { vatRegistered: false, vatRate: 15, vatInclusive: true },
  )
  assert.equal(inclusiveResult.vatTotal, 0)
  assert.equal(inclusiveResult.subtotal, 3000)
  assert.equal(inclusiveResult.grandTotal, 3000)
})

test('Edge cases: empty, NaN, Infinity, and negative values never produce NaN or positive double-negatives', () => {
  const empty = calculateDocumentFinancials([], { vatRegistered: true, vatRate: 15, vatInclusive: false })
  assert.equal(empty.grandTotal, 0)
  assert.equal(empty.vatTotal, 0)

  const badItems = [
    makeItem({ id: 'a', quantity: Number.NaN, unitPrice: 500, discount: 10 }),
    makeItem({ id: 'b', quantity: -2, unitPrice: -500, discount: 0 }),
    makeItem({ id: 'c', quantity: 2, unitPrice: Number.POSITIVE_INFINITY, discount: Number.NaN }),
    makeItem({ id: 'd', quantity: 1, unitPrice: 100, discount: -50 }),
    makeItem({ id: 'e', quantity: 1, unitPrice: 100, discount: 150 }),
  ]
  const res = calculateDocumentFinancials(badItems, { vatRegistered: true, vatRate: Number.NaN, vatInclusive: false })
  assert.equal(Number.isFinite(res.grandTotal), true)
  assert.equal(res.lines[0].lineTotal, 0)
  assert.equal(res.lines[1].lineTotal, 0)
  assert.equal(res.lines[2].lineTotal, 0)
  assert.equal(res.lines[3].discountAmount, 0)
  assert.equal(res.lines[3].lineTotal, 100)
  assert.equal(res.lines[4].discountAmount, 100)
  assert.equal(res.lines[4].lineTotal, 0)

  assert.equal(formatCurrencyNAD(Number.NaN), 'N$ 0.00')
  assert.equal(formatCurrencyNAD(-0), 'N$ 0.00')
  assert.equal(formatCurrencyNAD(1250), 'N$ 1,250.00')
})

test('Validation rejects empty items, invalid quantities, negative prices, excessive discounts, and invalid VAT rates', () => {
  assert.throws(() => validateLineItems([]), /at least one service item/)
  assert.throws(() => validateLineItems([makeItem({ description: '   ', quantity: 1, unitPrice: 100 })]), /description/)
  assert.throws(() => validateLineItems([makeItem({ quantity: 0, unitPrice: 100 })]), /greater than zero/)
  assert.throws(() => validateLineItems([makeItem({ quantity: -1, unitPrice: 100 })]), /greater than zero/)
  assert.throws(() => validateLineItems([makeItem({ quantity: 1, unitPrice: -10 })]), /cannot be negative/)
  assert.throws(() => validateLineItems([makeItem({ quantity: 1, unitPrice: 100, discount: 101 })]), /between 0 and 100/)
  assert.throws(() => validateLineItems([makeItem({ quantity: 1, unitPrice: 100, discount: 150, discountType: 'fixed' })]), /exceed the line amount/)
  assert.throws(() => validateVatConfiguration(true, 120), /between 0 and 100/)
  assert.throws(() => validateVatConfiguration(true, -5), /between 0 and 100/)
  assert.doesNotThrow(() => validateVatConfiguration(false, -5))
})

test('Multiple line items, mixed VAT treatment, decimal quantities, multiple discounts, and rounding reconciliation', () => {
  const items = [
    makeItem({ id: '1', quantity: 1.5, unitPrice: 333.33, discount: 10, vat: true }),
    makeItem({ id: '2', quantity: 2.25, unitPrice: 200, discount: 5, vat: false }),
    makeItem({ id: '3', quantity: 3, unitPrice: 10.02, discount: 0, vat: true }),
  ]
  const res = calculateDocumentFinancials(items, {
    vatRegistered: true,
    vatRate: 15,
    vatInclusive: false,
  })

  const sumSubtotalCents = res.lines.reduce((s, l) => s + l.subtotalCents, 0)
  const sumVatCents = res.lines.reduce((s, l) => s + l.vatCents, 0)
  const sumTotalCents = res.lines.reduce((s, l) => s + l.lineTotalCents, 0)

  assert.equal(sumSubtotalCents, res.subtotalCents)
  assert.equal(sumVatCents, res.vatTotalCents)
  assert.equal(sumTotalCents, res.grandTotalCents)
  assert.equal(res.subtotalCents + res.vatTotalCents, res.grandTotalCents)
  assert.equal(res.lines[1].vatCents, 0)

  assert.equal(toCents(1.005), 101)
  assert.equal(toCents(0.1 + 0.2), 30)

  const withDocDiscount = calculateDocumentFinancials(
    [makeItem({ id: 'a', quantity: 1, unitPrice: 1000, discount: 0, vat: true })],
    { vatRegistered: true, vatRate: 15, vatInclusive: false, documentDiscount: { type: 'fixed', value: 200 } },
  )
  assert.equal(withDocDiscount.discountTotal, 200)
  assert.equal(withDocDiscount.subtotal, 800)
  assert.equal(withDocDiscount.vatTotal, 120)
  assert.equal(withDocDiscount.grandTotal, 920)
})

test('Payment validation prevents negative, duplicate, invalid method, invalid invoice, and overpayment attempts', () => {
  const existingIds = new Set(['pay-1'])
  assert.throws(() => validatePaymentSubmission({ amount: -100, method: 'Cash', invoiceKind: 'Invoice', invoiceStatus: 'Issued', outstandingCents: 50000, paymentId: 'pay-2', existingPaymentIds: existingIds }), /greater than zero/)
  assert.throws(() => validatePaymentSubmission({ amount: 0, method: 'Cash', invoiceKind: 'Invoice', invoiceStatus: 'Issued', outstandingCents: 50000, paymentId: 'pay-2', existingPaymentIds: existingIds }), /greater than zero/)
  assert.throws(() => validatePaymentSubmission({ amount: 100, method: 'Crypto', invoiceKind: 'Invoice', invoiceStatus: 'Issued', outstandingCents: 50000, paymentId: 'pay-2', existingPaymentIds: existingIds }), /valid payment method/)
  assert.throws(() => validatePaymentSubmission({ amount: 100, method: 'Card', invoiceKind: 'Quotation', invoiceStatus: 'Issued', outstandingCents: 50000, paymentId: 'pay-2', existingPaymentIds: existingIds }), /could not be found/)
  assert.throws(() => validatePaymentSubmission({ amount: 100, method: 'Card', invoiceKind: 'Invoice', invoiceStatus: 'Draft', outstandingCents: 50000, paymentId: 'pay-2', existingPaymentIds: existingIds }), /active issued invoice/)
  assert.throws(() => validatePaymentSubmission({ amount: 100, method: 'Bank Transfer', invoiceKind: 'Invoice', invoiceStatus: 'Issued', outstandingCents: 50000, paymentId: 'pay-1', existingPaymentIds: existingIds }), /already been recorded/)
  assert.throws(() => validatePaymentSubmission({ amount: 500.01, method: 'Cash', invoiceKind: 'Invoice', invoiceStatus: 'Issued', outstandingCents: 50000, paymentId: 'pay-2', existingPaymentIds: existingIds }), /exceeds the remaining invoice balance/)

  const ok = validatePaymentSubmission({ amount: 500, method: 'Card', invoiceKind: 'Invoice', invoiceStatus: 'Issued', outstandingCents: 50000, paymentId: 'pay-2', existingPaymentIds: existingIds })
  assert.equal(ok.amountCents, 50000)
  assert.equal(ok.method, 'Card')
})

test('Invoice cannot become Paid merely by manually changing status field without valid payments', () => {
  const manuallyMarkedPaid = makeDoc({
    id: 'inv-manual',
    status: 'Paid',
    dueDate: '2026-06-30',
    items: [makeItem({ quantity: 1, unitPrice: 2500 })],
    amountPaid: 0,
  })
  const rec = reconcileBusinessFinancials([manuallyMarkedPaid], [], '2026-06-10')
  const invRec = rec.byId.get('inv-manual')!

  assert.equal(invRec.status, 'Unpaid')
  assert.equal(invRec.amountPaid, 0)
  assert.equal(invRec.outstanding, 2500)
  assert.equal(rec.metrics.paidInvoiceCount, 0)
  assert.equal(rec.metrics.unpaidInvoiceCount, 1)
  assert.equal(rec.metrics.totalPaymentsReceived, 0)
})

test('Partially paid invoice past due date resolves as Overdue', () => {
  const resolved = calculateInvoiceStatusAndBalance({
    rawStatus: 'Issued',
    grandTotalCents: 402500,
    paidCents: 200000,
    dueDate: '2026-05-01',
    asOfDate: '2026-06-10',
  })
  assert.equal(resolved.status, 'Overdue')
  assert.equal(resolved.outstandingCents, 202500)
})

test('Dashboard excludes Draft/Cancelled/Void documents and does not count Rejected or Expired quotations as pending', () => {
  const docs: FinancialDocumentInput[] = [
    makeDoc({ id: 'inv-draft', status: 'Draft', items: [makeItem({ quantity: 1, unitPrice: 9999 })] }),
    makeDoc({ id: 'inv-void', status: 'Void', items: [makeItem({ quantity: 1, unitPrice: 8888 })] }),
    makeDoc({ id: 'inv-cancel', status: 'Cancelled', items: [makeItem({ quantity: 1, unitPrice: 7777 })] }),
    makeDoc({ id: 'inv-active', status: 'Issued', dueDate: '2026-06-30', items: [makeItem({ quantity: 1, unitPrice: 1200 })] }),
    makeDoc({ id: 'qtn-draft', kind: 'Quotation', status: 'Draft', items: [makeItem({ quantity: 1, unitPrice: 5000 })] }),
    makeDoc({ id: 'qtn-pending', kind: 'Quotation', status: 'Issued', dueDate: '2026-06-30', items: [makeItem({ quantity: 1, unitPrice: 2000 })] }),
    makeDoc({ id: 'qtn-rejected', kind: 'Quotation', status: 'Rejected', dueDate: '2026-06-30', items: [makeItem({ quantity: 1, unitPrice: 3000 })] }),
    makeDoc({ id: 'qtn-expired-status', kind: 'Quotation', status: 'Expired', dueDate: '2026-06-30', items: [makeItem({ quantity: 1, unitPrice: 4000 })] }),
    makeDoc({ id: 'qtn-expired-date', kind: 'Quotation', status: 'Issued', dueDate: '2026-05-01', items: [makeItem({ quantity: 1, unitPrice: 1500 })] }),
    makeDoc({ id: 'rcp-draft', kind: 'Receipt', status: 'Draft', relatedInvoice: 'inv-active', items: [makeItem({ quantity: 1, unitPrice: 1200, vat: false })] }),
  ]

  const rec = reconcileBusinessFinancials(docs, [], '2026-06-10')
  assert.equal(rec.metrics.issuedInvoiceCount, 1)
  assert.equal(rec.metrics.issuedInvoiceValue, 1200)
  assert.equal(rec.metrics.outstandingBalance, 1200)
  assert.equal(rec.metrics.issuedQuotationCount, 4)
  assert.equal(rec.metrics.quotedValue, 10500)
  assert.equal(rec.metrics.pendingQuotationCount, 1)
  assert.equal(rec.metrics.rejectedQuotationCount, 1)
  assert.equal(rec.metrics.expiredQuotationCount, 2)
  assert.equal(rec.metrics.validReceiptCount, 0)
  assert.equal(rec.metrics.totalPaymentsReceived, 0)
})

test('Historical issued documents preserve their financial snapshot and duplicate quotation conversion is detected', () => {
  const historicalIssuedInvoice = makeDoc({
    id: 'inv-hist',
    status: 'Issued',
    vatRegistered: true,
    vatRate: 15,
    vatInclusive: false,
    items: [makeItem({ quantity: 1, unitPrice: 1000, vat: true })],
    financialSnapshot: {
      subtotal: 1000,
      discountTotal: 0,
      taxableAmount: 1000,
      vatTotal: 150,
      grandTotal: 1150,
    },
  })
  const resolved = resolveDocumentFinancials(historicalIssuedInvoice)
  assert.equal(resolved.subtotal, 1000)
  assert.equal(resolved.vatTotal, 150)
  assert.equal(resolved.grandTotal, 1150)

  const docs = [
    makeDoc({ id: 'qtn-1', kind: 'Quotation', number: 'QTN-2026-0001', status: 'Accepted' }),
    makeDoc({ id: 'inv-cancelled', kind: 'Invoice', number: 'INV-2026-0001', status: 'Cancelled', originalQuotationId: 'qtn-1' }),
    makeDoc({ id: 'inv-converted', kind: 'Invoice', number: 'INV-2026-0002', status: 'Issued', originalQuotationId: 'qtn-1' }),
  ]
  const dup = findExistingConvertedInvoice('qtn-1', docs)
  assert.equal(dup?.id, 'inv-converted')
  assert.equal(findExistingConvertedInvoice('qtn-unconverted', docs), undefined)

  assert.equal(calculateLineDisplayAmount(makeItem({ quantity: 2, unitPrice: 500, discount: 10 })), 900)
  const line = calculateLineItem(makeItem({ quantity: 2, unitPrice: 500, discount: 10, vat: true }), { vatRegistered: true, vatRate: 15, vatInclusive: false })
  assert.equal(line.discountedAmount, 900)
  assert.equal(line.vatAmount, 135)
  assert.equal(line.lineTotal, 1035)
})
