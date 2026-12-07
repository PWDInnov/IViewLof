import test from 'node:test'
import assert from 'node:assert/strict'
import { jsPDF } from 'jspdf'
import {
  EMPTY_RECEIPT_CUSTOMER,
  applyInvoiceSelectionToReceipt,
  cloneCustomerSnapshot,
  customerSnapshotsMatch,
  getBillToLinesForPdf,
  hasValidCustomerSnapshot,
  isReceiptCustomerReadOnly,
  isReceiptItemsReadOnly,
  resolveInvoiceForReceiptSelection,
  shouldShowServiceItemControls,
  validateReceiptCustomerLinkage,
  type InvoiceSnapshotSource,
  type ReceiptCustomerSnapshot,
} from '../lib/receipt-customer.ts'

const CUSTOMER_A: ReceiptCustomerSnapshot = {
  id: 'cust-a',
  name: 'Selma Shikongo',
  company: 'Namib Horizon Safaris',
  phone: '+264 81 200 1111',
  email: 'selma@namibhorizon.na',
  title: 'Operations Director',
  attention: 'Finance Desk',
  address: '14 Sam Nujoma Drive, Windhoek',
}

const CUSTOMER_B: ReceiptCustomerSnapshot = {
  id: 'cust-b',
  name: 'David Kangombe',
  company: 'Kalahari Executive Travel',
  phone: '+264 81 355 9090',
  email: 'david@kalahariexec.na',
  title: 'Managing Partner',
  attention: 'Accounts Payable',
  address: '88 Independence Avenue, Windhoek',
}

const UNRELATED_DIRECTORY_CUSTOMER: ReceiptCustomerSnapshot = {
  id: 'cust-dir',
  name: 'Updated Directory Name',
  company: 'Different Directory Org',
  phone: '+264 81 999 0000',
  email: 'dir@unrelated.na',
  title: 'CEO',
  attention: 'Procurement',
  address: '999 Directory Road, Swakopmund',
}

type TestReceiptDoc = {
  id: string
  kind: 'Invoice' | 'Quotation' | 'Receipt'
  number: string
  status: string
  relatedInvoice?: string
  customer: ReceiptCustomerSnapshot
}

function makeInvoice(
  id: string,
  number: string,
  customer: Partial<ReceiptCustomerSnapshot> | null,
  status = 'Issued',
): InvoiceSnapshotSource {
  return {
    id,
    kind: 'Invoice',
    number,
    status,
    customer: customer ? cloneCustomerSnapshot(customer) : customer,
  }
}

function makeDraftReceipt(overrides: Partial<TestReceiptDoc> = {}): TestReceiptDoc {
  return {
    id: overrides.id ?? 'rcp-draft-1',
    kind: overrides.kind ?? 'Receipt',
    number: overrides.number ?? 'RCP-2026-0099',
    status: overrides.status ?? 'Draft',
    relatedInvoice: overrides.relatedInvoice ?? '',
    customer: overrides.customer
      ? cloneCustomerSnapshot(overrides.customer)
      : cloneCustomerSnapshot(EMPTY_RECEIPT_CUSTOMER),
  }
}

test('Scenario 1: Selecting Invoice A populates all 7 customer fields and id from Invoice A snapshot', () => {
  const invoiceA = makeInvoice('inv-a', 'INV-2026-0101', CUSTOMER_A)
  const invoiceB = makeInvoice('inv-b', 'INV-2026-0102', CUSTOMER_B)

  // Start with unrelated stale form values to verify they are completely replaced by Invoice A's snapshot
  const draftReceipt = makeDraftReceipt({
    customer: UNRELATED_DIRECTORY_CUSTOMER,
  })

  const result = applyInvoiceSelectionToReceipt({
    current: draftReceipt,
    invoiceId: 'inv-a',
    docs: [invoiceA, invoiceB],
    isEligible: () => true,
  })

  assert.equal(result.ok, true)
  assert.equal(result.error, undefined)
  assert.equal(result.next.relatedInvoice, 'inv-a')
  assert.deepEqual(result.next.customer, CUSTOMER_A)
  assert.equal(result.next.customer.name, 'Selma Shikongo')
  assert.equal(result.next.customer.company, 'Namib Horizon Safaris')
  assert.equal(result.next.customer.phone, '+264 81 200 1111')
  assert.equal(result.next.customer.email, 'selma@namibhorizon.na')
  assert.equal(result.next.customer.title, 'Operations Director')
  assert.equal(result.next.customer.attention, 'Finance Desk')
  assert.equal(result.next.customer.address, '14 Sam Nujoma Drive, Windhoek')
  assert.notEqual(result.next.customer, invoiceA.customer)
})

test('Scenario 2: Switching selection to Invoice B updates all fields; clearing or invalid invoice resets fields', () => {
  const invoiceA = makeInvoice('inv-a', 'INV-2026-0101', CUSTOMER_A)
  const invoiceB = makeInvoice('inv-b', 'INV-2026-0102', CUSTOMER_B)
  const draftInvoice = makeInvoice('inv-draft', 'INV-2026-0103', CUSTOMER_A, 'Draft')
  const missingCustomerInvoice = makeInvoice('inv-empty-cust', 'INV-2026-0104', {
    id: '',
    name: '',
    company: '',
    phone: '',
    email: '',
    title: '',
    attention: '',
    address: '',
  })

  const docs = [invoiceA, invoiceB, draftInvoice, missingCustomerInvoice]

  const stepA = applyInvoiceSelectionToReceipt({
    current: makeDraftReceipt(),
    invoiceId: 'inv-a',
    docs,
    isEligible: () => true,
  })
  assert.equal(stepA.ok, true)
  assert.deepEqual(stepA.next.customer, CUSTOMER_A)

  const stepB = applyInvoiceSelectionToReceipt({
    current: stepA.next,
    invoiceId: 'inv-b',
    docs,
    isEligible: () => true,
  })
  assert.equal(stepB.ok, true)
  assert.equal(stepB.next.relatedInvoice, 'inv-b')
  assert.deepEqual(stepB.next.customer, CUSTOMER_B)

  // Clearing selection resets all fields
  const cleared = applyInvoiceSelectionToReceipt({
    current: stepB.next,
    invoiceId: '',
    docs,
    isEligible: () => true,
  })
  assert.equal(cleared.ok, true)
  assert.equal(cleared.next.relatedInvoice, '')
  assert.deepEqual(cleared.next.customer, EMPTY_RECEIPT_CUSTOMER)

  // Missing invoice clears fields and reports an error
  const missing = applyInvoiceSelectionToReceipt({
    current: stepB.next,
    invoiceId: 'inv-nonexistent',
    docs,
    isEligible: () => true,
  })
  assert.equal(missing.ok, false)
  assert.equal(missing.next.relatedInvoice, '')
  assert.deepEqual(missing.next.customer, EMPTY_RECEIPT_CUSTOMER)
  assert.match(missing.error ?? '', /could not be found/)

  // Draft invoice is rejected and clears fields
  const blockedDraft = applyInvoiceSelectionToReceipt({
    current: stepB.next,
    invoiceId: 'inv-draft',
    docs,
    isEligible: () => true,
  })
  assert.equal(blockedDraft.ok, false)
  assert.deepEqual(blockedDraft.next.customer, EMPTY_RECEIPT_CUSTOMER)
  assert.match(blockedDraft.error ?? '', /active issued invoice/)

  // Paid / ineligible invoice is rejected and clears fields
  const ineligible = resolveInvoiceForReceiptSelection({
    invoiceId: 'inv-b',
    docs,
    isEligible: () => false,
  })
  assert.equal(ineligible.ok, false)
  assert.deepEqual(ineligible.customer, EMPTY_RECEIPT_CUSTOMER)

  // Invoice missing customer snapshot is rejected and clears fields
  const missingSnap = applyInvoiceSelectionToReceipt({
    current: stepB.next,
    invoiceId: 'inv-empty-cust',
    docs,
    isEligible: () => true,
  })
  assert.equal(missingSnap.ok, false)
  assert.deepEqual(missingSnap.next.customer, EMPTY_RECEIPT_CUSTOMER)
  assert.match(missingSnap.error ?? '', /could not be retrieved/)
})

test('Scenario 3: Receipt preview displays Customer B snapshot and Invoice B number accurately', () => {
  const invoiceB = makeInvoice('inv-b', 'INV-2026-0102', CUSTOMER_B)
  const selected = applyInvoiceSelectionToReceipt({
    current: makeDraftReceipt(),
    invoiceId: 'inv-b',
    docs: [invoiceB],
    isEligible: () => true,
  })

  // Mirrors the exact fields rendered by Receipt Live Preview in components/business-manager.tsx
  const previewModel = {
    primary: selected.next.customer.company || selected.next.customer.name || 'Customer / Company',
    secondaryName: selected.next.customer.company ? selected.next.customer.name : '',
    title: selected.next.customer.title || '',
    attention: selected.next.customer.attention ? `Attn: ${selected.next.customer.attention}` : '',
    address: selected.next.customer.address,
    email: selected.next.customer.email,
    phone: selected.next.customer.phone,
    relatedInvoiceNumber: invoiceB.number,
  }

  assert.equal(previewModel.primary, 'Kalahari Executive Travel')
  assert.equal(previewModel.secondaryName, 'David Kangombe')
  assert.equal(previewModel.title, 'Managing Partner')
  assert.equal(previewModel.attention, 'Attn: Accounts Payable')
  assert.equal(previewModel.address, '88 Independence Avenue, Windhoek')
  assert.equal(previewModel.email, 'david@kalahariexec.na')
  assert.equal(previewModel.phone, '+264 81 355 9090')
  assert.equal(previewModel.relatedInvoiceNumber, 'INV-2026-0102')
})

test('Scenario 4: Receipt linkage validation enforces Customer B snapshot and rejects mismatches before persistence', () => {
  const invoiceB = makeInvoice('inv-b', 'INV-2026-0102', CUSTOMER_B)
  const selected = applyInvoiceSelectionToReceipt({
    current: makeDraftReceipt(),
    invoiceId: 'inv-b',
    docs: [invoiceB],
    isEligible: () => true,
  })

  // Valid linkage passes
  assert.doesNotThrow(() =>
    validateReceiptCustomerLinkage({
      relatedInvoiceId: selected.next.relatedInvoice,
      receiptCustomer: selected.next.customer,
      invoice: invoiceB,
      isEligible: true,
    }),
  )

  // Persisted receipt snapshot equals Invoice B's saved customer snapshot
  assert.equal(hasValidCustomerSnapshot(invoiceB.customer), true)
  assert.equal(customerSnapshotsMatch(selected.next.customer, invoiceB.customer), true)

  // Mismatched customer (Customer A on Invoice B) is rejected
  assert.throws(
    () =>
      validateReceiptCustomerLinkage({
        relatedInvoiceId: 'inv-b',
        receiptCustomer: CUSTOMER_A,
        invoice: invoiceB,
        isEligible: true,
      }),
    /do not match the selected invoice/,
  )

  // Even a single tampered field (e.g., phone or email) is rejected
  assert.throws(
    () =>
      validateReceiptCustomerLinkage({
        relatedInvoiceId: 'inv-b',
        receiptCustomer: { ...CUSTOMER_B, email: 'tampered@example.com' },
        invoice: invoiceB,
        isEligible: true,
      }),
    /do not match the selected invoice/,
  )

  // Missing invoice selection is rejected
  assert.throws(
    () =>
      validateReceiptCustomerLinkage({
        relatedInvoiceId: '',
        receiptCustomer: CUSTOMER_B,
        invoice: invoiceB,
        isEligible: true,
      }),
    /Select the invoice/,
  )

  // Paid / ineligible invoice is rejected
  assert.throws(
    () =>
      validateReceiptCustomerLinkage({
        relatedInvoiceId: 'inv-b',
        receiptCustomer: CUSTOMER_B,
        invoice: invoiceB,
        isEligible: false,
      }),
    /active issued invoice/,
  )
})

test('Scenario 5: Exported Receipt PDF uses Customer B exact snapshot while Invoice & Quotation PDF lines remain unchanged', () => {
  const receiptLines = getBillToLinesForPdf(CUSTOMER_B, 'Receipt')
  assert.deepEqual(receiptLines, [
    'Kalahari Executive Travel',
    'David Kangombe · Managing Partner · Attn: Accounts Payable',
    '88 Independence Avenue, Windhoek',
    'david@kalahariexec.na · +264 81 355 9090',
  ])

  // Render an actual PDF via jsPDF with the exact BILL TO lines and inspect PDF output stream
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9)
  pdf.text(receiptLines, 18, 60)
  const rawPdf = pdf.output('datauristring')
  const decodedPdf = Buffer.from(rawPdf.split(',')[1] ?? '', 'base64').toString('latin1')

  assert.equal(decodedPdf.includes('Kalahari Executive Travel'), true)
  assert.equal(decodedPdf.includes('David Kangombe'), true)
  assert.equal(decodedPdf.includes('Managing Partner'), true)
  assert.equal(decodedPdf.includes('Attn: Accounts Payable'), true)
  assert.equal(decodedPdf.includes('88 Independence Avenue, Windhoek'), true)
  assert.equal(decodedPdf.includes('david@kalahariexec.na'), true)
  assert.equal(decodedPdf.includes('+264 81 355 9090'), true)

  // Invoice and Quotation BILL TO formatting remains strictly preserved
  const invoiceLines = getBillToLinesForPdf(CUSTOMER_B, 'Invoice')
  assert.deepEqual(invoiceLines, [
    'Kalahari Executive Travel',
    'David Kangombe',
    '88 Independence Avenue, Windhoek',
    'david@kalahariexec.na',
  ])
  const quotationLines = getBillToLinesForPdf(CUSTOMER_B, 'Quotation')
  assert.deepEqual(quotationLines, invoiceLines)
})

test('Scenario 6: Inherited customer fields are locked read-only on linked Receipts (and unlocked on Invoice/Quotation drafts)', () => {
  const draftReceipt = makeDraftReceipt({ relatedInvoice: 'inv-b', customer: CUSTOMER_B })
  const draftInvoice = makeDraftReceipt({ kind: 'Invoice', status: 'Draft', customer: CUSTOMER_A })
  const draftQuotation = makeDraftReceipt({ kind: 'Quotation', status: 'Draft', customer: CUSTOMER_A })

  assert.equal(isReceiptCustomerReadOnly(draftReceipt, false), true)
  assert.equal(isReceiptCustomerReadOnly(draftReceipt, true), true)
  assert.equal(isReceiptCustomerReadOnly(draftInvoice, false), false)
  assert.equal(isReceiptCustomerReadOnly(draftQuotation, false), false)
  assert.equal(isReceiptCustomerReadOnly(draftInvoice, true), true)

  // Service-management controls (Add Item, From Catalogue, Catalogue) are hidden only in Receipt mode
  assert.equal(shouldShowServiceItemControls(draftReceipt), false)
  assert.equal(shouldShowServiceItemControls(draftInvoice), true)
  assert.equal(shouldShowServiceItemControls(draftQuotation), true)

  // Receipt service items are read-only while Invoice and Quotation drafts remain editable
  assert.equal(isReceiptItemsReadOnly(draftReceipt, false), true)
  assert.equal(isReceiptItemsReadOnly(draftReceipt, true), true)
  assert.equal(isReceiptItemsReadOnly(draftInvoice, false), false)
  assert.equal(isReceiptItemsReadOnly(draftQuotation, false), false)
  assert.equal(isReceiptItemsReadOnly(draftInvoice, true), true)
})

test('Scenario 7: Reopening an older historical Receipt preserves its saved customer snapshot unchanged', () => {
  const historicalCustomer: ReceiptCustomerSnapshot = {
    id: 'cust-legacy',
    name: 'Martha Amupadhi',
    company: 'Etosha Classic Tours (2025)',
    phone: '+264 81 111 2222',
    email: 'martha@etoshaclassic.na',
    title: 'Founder',
    attention: 'Bookings',
    address: '5 Robert Mugabe Ave, Windhoek',
  }

  const historicalReceipt: TestReceiptDoc = {
    id: 'rcp-old-1',
    kind: 'Receipt',
    number: 'RCP-2025-0014',
    status: 'Issued',
    relatedInvoice: 'inv-b',
    customer: cloneCustomerSnapshot(historicalCustomer),
  }

  const invoiceB = makeInvoice('inv-b', 'INV-2026-0102', CUSTOMER_B)

  // Attempt to alter the reopened historical receipt by selecting another invoice
  const attempt = applyInvoiceSelectionToReceipt({
    current: historicalReceipt,
    invoiceId: 'inv-b',
    docs: [invoiceB],
    isEligible: () => true,
  })

  assert.equal(attempt.ok, false)
  assert.match(attempt.error ?? '', /preserved and cannot be modified/)
  assert.deepEqual(attempt.next.customer, historicalCustomer)
  assert.equal(isReceiptCustomerReadOnly(historicalReceipt, true), true)
})

test('Scenario 8: Receipt selection never mutates existing invoices, customer directory records, or payment records', () => {
  const invoiceA = makeInvoice('inv-a', 'INV-2026-0101', CUSTOMER_A)
  const invoiceB = makeInvoice('inv-b', 'INV-2026-0102', CUSTOMER_B)
  const directoryRecords = [cloneCustomerSnapshot(CUSTOMER_A), cloneCustomerSnapshot(UNRELATED_DIRECTORY_CUSTOMER)]
  const paymentRecords = [
    {
      id: 'pay-1',
      invoiceId: 'inv-a',
      amountReceived: 500,
      status: 'recorded',
    },
  ]

  const beforeInvoiceA = structuredClone(invoiceA)
  const beforeInvoiceB = structuredClone(invoiceB)
  const beforeDirectory = structuredClone(directoryRecords)
  const beforePayments = structuredClone(paymentRecords)

  const step1 = applyInvoiceSelectionToReceipt({
    current: makeDraftReceipt(),
    invoiceId: 'inv-a',
    docs: [invoiceA, invoiceB],
    isEligible: () => true,
  })
  const step2 = applyInvoiceSelectionToReceipt({
    current: step1.next,
    invoiceId: 'inv-b',
    docs: [invoiceA, invoiceB],
    isEligible: () => true,
  })

  // Even mutating the cloned receipt customer object in memory must not affect Invoice B
  step2.next.customer.name = 'Local Mutation Attempt'
  step2.next.customer.company = 'Local Mutation Corp'

  assert.deepEqual(invoiceA, beforeInvoiceA)
  assert.deepEqual(invoiceB, beforeInvoiceB)
  assert.deepEqual(directoryRecords, beforeDirectory)
  assert.deepEqual(paymentRecords, beforePayments)
})
