import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReceiptPresentationData } from '../lib/receipt-presentation.ts'
import type { PaymentRecord } from '../lib/financial-engine.ts'

const INVOICE_ITEMS = [
  {
    id: 'item-1',
    description: 'Airport Shuttle Transfer (HKIA to Windhoek)',
    quantity: 2,
    unitPrice: 750,
    displayAmount: 1500,
  },
  {
    id: 'item-2',
    description: 'Luxury Loft Stay (1 Night)',
    quantity: 1,
    unitPrice: 2500,
    displayAmount: 2500,
  },
]

test('Full payment receipt displays PAID IN FULL, N$0.00 balance, and inherited invoice items', () => {
  const payments: PaymentRecord[] = [
    {
      id: 'rcp-1',
      paymentNumber: 'PAY-0001',
      invoiceId: 'inv-1',
      invoiceNumber: 'INV-2026-0001',
      amountReceived: 4000,
      paymentMethod: 'Bank Transfer',
      paymentReference: 'EFT-1001',
      paymentDate: '2026-12-07',
      description: 'Full payment for INV-2026-0001',
      status: 'recorded',
    },
  ]

  const data = buildReceiptPresentationData({
    receiptId: 'rcp-1',
    receiptStatus: 'Issued',
    receiptNumber: 'RCP-2026-0001',
    receiptDate: '2026-12-07',
    receiptAmountPaid: 4000,
    receiptGrandTotal: 4000,
    receiptNotes: 'Full payment for INV-2026-0001',
    receiptReference: 'EFT-1001',
    receiptPaymentMethod: 'Bank Transfer',
    receiptPaymentId: 'rcp-1',
    receiptItems: [{ id: 'ri-1', description: 'Payment for INV-2026-0001', quantity: 1, unitPrice: 4000, displayAmount: 4000 }],
    relatedInvoiceId: 'inv-1',
    relatedInvoiceNumber: 'INV-2026-0001',
    relatedInvoiceGrandTotal: 4000,
    relatedInvoiceItems: INVOICE_ITEMS,
    relatedInvoiceCurrentPaid: 4000,
    payments,
  })

  assert.equal(data.badgeState, 'paid')
  assert.equal(data.badgeLabel, 'PAID IN FULL')
  assert.equal(data.amountReceived, 4000)
  assert.equal(data.originalInvoiceAmount, 4000)
  assert.equal(data.previousPaymentsAmount, 0)
  assert.equal(data.totalPaidToDate, 4000)
  assert.equal(data.outstandingBalance, 0)
  assert.equal(data.isFullySettled, true)
  assert.equal(data.isPartialPayment, false)
  assert.equal(data.itemsFromRelatedInvoice, true)
  assert.equal(data.invoiceItems.length, 2)
  assert.equal(data.invoiceItems[0].description, 'Airport Shuttle Transfer (HKIA to Windhoek)')
})

test('Partial payment receipt never shows original invoice total as amount received and calculates remaining balance', () => {
  const payments: PaymentRecord[] = [
    {
      id: 'rcp-partial',
      paymentNumber: 'PAY-0002',
      invoiceId: 'inv-2',
      invoiceNumber: 'INV-2026-0002',
      amountReceived: 1500,
      paymentMethod: 'Cash',
      paymentReference: 'CASH-22',
      paymentDate: '2026-12-07',
      description: 'Deposit payment for INV-2026-0002',
      status: 'recorded',
    },
  ]

  const data = buildReceiptPresentationData({
    receiptId: 'rcp-partial',
    receiptStatus: 'Issued',
    receiptNumber: 'RCP-2026-0002',
    receiptDate: '2026-12-07',
    receiptAmountPaid: 1500,
    receiptGrandTotal: 1500,
    receiptNotes: 'Deposit payment for INV-2026-0002',
    receiptReference: 'CASH-22',
    receiptPaymentMethod: 'Cash',
    receiptPaymentId: 'rcp-partial',
    receiptItems: [{ id: 'ri-2', description: 'Deposit payment for INV-2026-0002', quantity: 1, unitPrice: 1500, displayAmount: 1500 }],
    relatedInvoiceId: 'inv-2',
    relatedInvoiceNumber: 'INV-2026-0002',
    relatedInvoiceGrandTotal: 4000,
    relatedInvoiceItems: INVOICE_ITEMS,
    relatedInvoiceCurrentPaid: 1500,
    payments,
  })

  assert.equal(data.badgeState, 'partial')
  assert.equal(data.badgeLabel, 'PAYMENT RECEIVED')
  assert.equal(data.amountReceived, 1500)
  assert.equal(data.originalInvoiceAmount, 4000)
  assert.equal(data.previousPaymentsAmount, 0)
  assert.equal(data.totalPaidToDate, 1500)
  assert.equal(data.outstandingBalance, 2500)
  assert.equal(data.isFullySettled, false)
  assert.equal(data.isPartialPayment, true)
})

test('Multi-payment final settlement receipt shows previous payments, current payment, total paid, and N$0.00 balance', () => {
  const payments: PaymentRecord[] = [
    {
      id: 'rcp-p1',
      paymentNumber: 'PAY-0001',
      invoiceId: 'inv-3',
      invoiceNumber: 'INV-2026-0003',
      amountReceived: 1500,
      paymentMethod: 'Cash',
      paymentReference: '',
      paymentDate: '2026-12-01',
      description: 'Deposit',
      status: 'recorded',
    },
    {
      id: 'rcp-p2',
      paymentNumber: 'PAY-0002',
      invoiceId: 'inv-3',
      invoiceNumber: 'INV-2026-0003',
      amountReceived: 2500,
      paymentMethod: 'Bank Transfer',
      paymentReference: 'EFT-FINAL',
      paymentDate: '2026-12-07',
      description: 'Final balance settlement',
      status: 'recorded',
    },
  ]

  const finalReceipt = buildReceiptPresentationData({
    receiptId: 'rcp-p2',
    receiptStatus: 'Issued',
    receiptNumber: 'RCP-2026-0004',
    receiptDate: '2026-12-07',
    receiptAmountPaid: 2500,
    receiptGrandTotal: 2500,
    receiptNotes: 'Final balance settlement',
    receiptReference: 'EFT-FINAL',
    receiptPaymentMethod: 'Bank Transfer',
    receiptPaymentId: 'rcp-p2',
    receiptItems: [],
    relatedInvoiceId: 'inv-3',
    relatedInvoiceNumber: 'INV-2026-0003',
    relatedInvoiceGrandTotal: 4000,
    relatedInvoiceItems: INVOICE_ITEMS,
    relatedInvoiceCurrentPaid: 4000,
    payments,
  })

  assert.equal(finalReceipt.badgeState, 'paid')
  assert.equal(finalReceipt.originalInvoiceAmount, 4000)
  assert.equal(finalReceipt.previousPaymentsAmount, 1500)
  assert.equal(finalReceipt.amountReceived, 2500)
  assert.equal(finalReceipt.totalPaidToDate, 4000)
  assert.equal(finalReceipt.outstandingBalance, 0)
  assert.equal(finalReceipt.isFullySettled, true)

  // Reopening the first historical receipt still accurately reflects the state as of that first payment
  const firstReceipt = buildReceiptPresentationData({
    receiptId: 'rcp-p1',
    receiptStatus: 'Issued',
    receiptNumber: 'RCP-2026-0003',
    receiptDate: '2026-12-01',
    receiptAmountPaid: 1500,
    receiptGrandTotal: 1500,
    receiptNotes: 'Deposit',
    receiptReference: '',
    receiptPaymentMethod: 'Cash',
    receiptPaymentId: 'rcp-p1',
    receiptItems: [],
    relatedInvoiceId: 'inv-3',
    relatedInvoiceNumber: 'INV-2026-0003',
    relatedInvoiceGrandTotal: 4000,
    relatedInvoiceItems: INVOICE_ITEMS,
    relatedInvoiceCurrentPaid: 4000,
    payments,
  })

  assert.equal(firstReceipt.badgeState, 'partial')
  assert.equal(firstReceipt.previousPaymentsAmount, 0)
  assert.equal(firstReceipt.amountReceived, 1500)
  assert.equal(firstReceipt.totalPaidToDate, 1500)
  assert.equal(firstReceipt.outstandingBalance, 2500)
})

test('Unrecorded Draft receipt shows PENDING PAYMENT and N$0.00 received (never the invoice total)', () => {
  const data = buildReceiptPresentationData({
    receiptId: 'draft-rcp',
    receiptStatus: 'Draft',
    receiptNumber: '',
    receiptDate: '2026-12-07',
    receiptAmountPaid: 0,
    receiptGrandTotal: 4000,
    receiptNotes: '',
    receiptReference: '',
    receiptPaymentMethod: undefined,
    receiptItems: INVOICE_ITEMS,
    relatedInvoiceId: 'inv-4',
    relatedInvoiceNumber: 'INV-2026-0004',
    relatedInvoiceGrandTotal: 4000,
    relatedInvoiceItems: INVOICE_ITEMS,
    relatedInvoiceCurrentPaid: 1000,
    payments: [],
  })

  assert.equal(data.badgeState, 'pending')
  assert.equal(data.badgeLabel, 'PENDING PAYMENT')
  assert.equal(data.amountReceived, 0)
  assert.equal(data.originalInvoiceAmount, 4000)
  assert.equal(data.previousPaymentsAmount, 1000)
  assert.equal(data.totalPaidToDate, 1000)
  assert.equal(data.outstandingBalance, 3000)
})
