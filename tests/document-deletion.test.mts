import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDocumentDeletionImpact,
  computeReconciledInvoiceAfterPaymentRemoval,
  isValidFirestoreDocumentId,
  type DeletableDocSummary,
} from '../lib/document-deletion.ts'
import {
  DeleteAuthHttpError,
  DeletePasswordRateLimiter,
  extractBearerToken,
  isActiveAdminProfileFields,
  verifyActiveAdministrator,
  verifyDeletePassword,
} from '../lib/server-delete-auth.ts'
import type { PaymentRecord } from '../lib/financial-engine.ts'

const AS_OF_DATE = '2026-12-09'

function makeDoc(overrides: Partial<DeletableDocSummary> & Pick<DeletableDocSummary, 'id' | 'kind' | 'number'>): DeletableDocSummary {
  return {
    status: 'Issued',
    date: '2026-12-01',
    dueDate: '2026-12-20',
    customerName: 'Jane Shikongo',
    customerCompany: 'Namib Desert Tours',
    grandTotal: 2500,
    amountPaid: 0,
    ...overrides,
  }
}

function makePayment(overrides: Partial<PaymentRecord> & Pick<PaymentRecord, 'id' | 'invoiceId' | 'amountReceived'>): PaymentRecord {
  return {
    paymentNumber: 'RCP-0001',
    invoiceNumber: 'INV-0001',
    customerName: 'Jane Shikongo',
    paymentMethod: 'Bank Transfer',
    paymentReference: 'REF-1',
    paymentDate: '2026-12-05',
    description: 'Payment',
    status: 'recorded',
    ...overrides,
  }
}

test('Invoice deletion impact flags all linked payments and receipts to avoid orphaned records', () => {
  const invoice = makeDoc({ id: 'inv_1', kind: 'Invoice', number: 'INV-0001', status: 'Paid', grandTotal: 5000, amountPaid: 5000 })
  const receipt1 = makeDoc({ id: 'rcp_1', kind: 'Receipt', number: 'RCP-0001', grandTotal: 2000, amountPaid: 2000, relatedInvoiceId: 'inv_1', paymentId: 'rcp_1' })
  const receipt2 = makeDoc({ id: 'rcp_2', kind: 'Receipt', number: 'RCP-0002', grandTotal: 3000, amountPaid: 3000, relatedInvoiceId: 'inv_1', paymentId: 'rcp_2' })
  const unrelatedQuote = makeDoc({ id: 'qtn_1', kind: 'Quotation', number: 'QTN-0001', grandTotal: 1500 })

  const payments: PaymentRecord[] = [
    makePayment({ id: 'rcp_1', invoiceId: 'inv_1', amountReceived: 2000 }),
    makePayment({ id: 'rcp_2', invoiceId: 'inv_1', amountReceived: 3000 }),
  ]

  const impact = buildDocumentDeletionImpact({
    target: invoice,
    allDocs: [invoice, receipt1, receipt2, unrelatedQuote],
    payments,
    asOfDate: AS_OF_DATE,
  })

  assert.equal(impact.linkedPayments.length, 2)
  assert.equal(impact.linkedReceipts.length, 2)
  assert.deepEqual(impact.linkedReceipts.map(r => r.id).sort(), ['rcp_1', 'rcp_2'])
  assert.equal(impact.totalRecordsToDelete, 5)
  assert.equal(impact.affectedInvoice, null)
  assert.ok(impact.warnings[0]?.includes('2 recorded payments and 2 linked receipts'))
})

test('Invoice deletion without linked payments or receipts deletes only the invoice', () => {
  const invoice = makeDoc({ id: 'inv_plain', kind: 'Invoice', number: 'INV-0002', status: 'Unpaid', grandTotal: 1200 })

  const impact = buildDocumentDeletionImpact({
    target: invoice,
    allDocs: [invoice],
    payments: [],
    asOfDate: AS_OF_DATE,
  })

  assert.equal(impact.linkedPayments.length, 0)
  assert.equal(impact.linkedReceipts.length, 0)
  assert.equal(impact.totalRecordsToDelete, 1)
  assert.equal(impact.warnings.length, 0)
})

test('Quotation deletion preserves converted invoice and informs administrator', () => {
  const quote = makeDoc({ id: 'qtn_1', kind: 'Quotation', number: 'QTN-0001', status: 'Accepted', grandTotal: 4200 })
  const convertedInvoice = makeDoc({ id: 'inv_from_qtn', kind: 'Invoice', number: 'INV-0010', originalQuotationId: 'qtn_1', grandTotal: 4200 })

  const impact = buildDocumentDeletionImpact({
    target: quote,
    allDocs: [quote, convertedInvoice],
    payments: [],
    asOfDate: AS_OF_DATE,
  })

  assert.equal(impact.totalRecordsToDelete, 1)
  assert.equal(impact.linkedReceipts.length, 0)
  assert.equal(impact.linkedPayments.length, 0)
  assert.deepEqual(impact.preservedConvertedInvoice, { id: 'inv_from_qtn', number: 'INV-0010' })
  assert.ok(impact.warnings[0]?.includes('INV-0010'))
})

test('Receipt deletion removes linked payment and recalculates paid invoice back to Unpaid', () => {
  const invoice = makeDoc({ id: 'inv_1', kind: 'Invoice', number: 'INV-0001', status: 'Paid', dueDate: '2026-12-20', grandTotal: 3500, amountPaid: 3500 })
  const receipt = makeDoc({ id: 'rcp_1', kind: 'Receipt', number: 'RCP-0001', grandTotal: 3500, amountPaid: 3500, relatedInvoiceId: 'inv_1', paymentId: 'rcp_1' })
  const payments: PaymentRecord[] = [
    makePayment({ id: 'rcp_1', invoiceId: 'inv_1', amountReceived: 3500 }),
  ]

  const impact = buildDocumentDeletionImpact({
    target: receipt,
    allDocs: [invoice, receipt],
    payments,
    asOfDate: AS_OF_DATE,
  })

  assert.equal(impact.linkedPayments.length, 1)
  assert.equal(impact.linkedPayments[0]?.id, 'rcp_1')
  assert.equal(impact.totalRecordsToDelete, 2)
  assert.deepEqual(impact.affectedInvoice, {
    id: 'inv_1',
    number: 'INV-0001',
    previousPaid: 3500,
    nextPaid: 0,
    nextOutstanding: 3500,
    nextStatus: 'Unpaid',
  })
})

test('Receipt deletion on multi-payment invoice leaves remaining payment intact and sets Partially paid or Overdue', () => {
  const invoice = makeDoc({ id: 'inv_2', kind: 'Invoice', number: 'INV-0002', status: 'Paid', dueDate: '2026-12-25', grandTotal: 5000, amountPaid: 5000 })
  const rcp1 = makeDoc({ id: 'rcp_a', kind: 'Receipt', number: 'RCP-0001', grandTotal: 2000, amountPaid: 2000, relatedInvoiceId: 'inv_2', paymentId: 'rcp_a' })
  const rcp2 = makeDoc({ id: 'rcp_b', kind: 'Receipt', number: 'RCP-0002', grandTotal: 3000, amountPaid: 3000, relatedInvoiceId: 'inv_2', paymentId: 'rcp_b' })
  const payments: PaymentRecord[] = [
    makePayment({ id: 'rcp_a', invoiceId: 'inv_2', amountReceived: 2000 }),
    makePayment({ id: 'rcp_b', invoiceId: 'inv_2', amountReceived: 3000 }),
  ]

  const impact = buildDocumentDeletionImpact({
    target: rcp2,
    allDocs: [invoice, rcp1, rcp2],
    payments,
    asOfDate: AS_OF_DATE,
  })

  assert.deepEqual(impact.affectedInvoice, {
    id: 'inv_2',
    number: 'INV-0002',
    previousPaid: 5000,
    nextPaid: 2000,
    nextOutstanding: 3000,
    nextStatus: 'Partially paid',
  })

  // When invoice due date is already past, recalculation marks it Overdue
  const overdueRecalc = computeReconciledInvoiceAfterPaymentRemoval({
    invoiceGrandTotal: 5000,
    invoiceDueDate: '2026-11-30',
    invoiceRawStatus: 'Paid',
    remainingValidPaidCents: 200000,
    asOfDate: AS_OF_DATE,
  })
  assert.equal(overdueRecalc.status, 'Overdue')
  assert.equal(overdueRecalc.firestoreStatus, 'overdue')
  assert.equal(overdueRecalc.amountPaid, 2000)
  assert.equal(overdueRecalc.outstandingBalance, 3000)
})

test('Server-side password verification accepts exact password and rejects wrong or malformed values', () => {
  const expectedSecret = ['pay', '@', '1'].join('')
  assert.equal(verifyDeletePassword(expectedSecret, ''), true)
  assert.equal(verifyDeletePassword('wrong-password', ''), false)
  assert.equal(verifyDeletePassword('PAY@1', ''), false)
  assert.equal(verifyDeletePassword('pay@1 ', ''), false)
  assert.equal(verifyDeletePassword('', ''), false)
  assert.equal(verifyDeletePassword(null, ''), false)
  assert.equal(verifyDeletePassword(undefined, ''), false)
  assert.equal(verifyDeletePassword(12345, ''), false)

  // Environment override takes precedence when configured
  assert.equal(verifyDeletePassword('custom-secret-99', 'custom-secret-99'), true)
  assert.equal(verifyDeletePassword(expectedSecret, 'custom-secret-99'), false)
})

test('Rate limiter blocks repeated wrong deletion passwords and resets after success or window expiry', () => {
  const limiter = new DeletePasswordRateLimiter(5, 60_000)
  const t0 = 1_000_000

  for (let i = 0; i < 5; i++) {
    assert.equal(limiter.isLimited('admin-uid', t0 + i * 100), false)
    limiter.recordFailure('admin-uid', t0 + i * 100)
  }

  // 6th attempt within window is blocked
  assert.equal(limiter.isLimited('admin-uid', t0 + 1000), true)
  // Different user is not affected
  assert.equal(limiter.isLimited('other-uid', t0 + 1000), false)
  // After window expires, limit lifts
  assert.equal(limiter.isLimited('admin-uid', t0 + 61_000), false)

  // Explicit reset clears failures immediately
  limiter.recordFailure('admin-uid', t0 + 62_000)
  limiter.reset('admin-uid')
  assert.equal(limiter.isLimited('admin-uid', t0 + 62_100), false)
})

test('Active administrator verification allows active admins and rejects ordinary, inactive, and unauthenticated users', async () => {
  assert.equal(extractBearerToken(null), null)
  assert.equal(extractBearerToken('Basic abc123'), null)
  assert.equal(extractBearerToken('Bearer short'), null)
  assert.equal(extractBearerToken('Bearer ' + 'a'.repeat(40)), 'a'.repeat(40))

  assert.deepEqual(isActiveAdminProfileFields({ active: { booleanValue: true }, role: { stringValue: 'admin' } }), { allowed: true, role: 'admin' })
  assert.deepEqual(isActiveAdminProfileFields({ active: { booleanValue: true }, role: { stringValue: 'Administrator' } }), { allowed: true, role: 'administrator' })
  assert.deepEqual(isActiveAdminProfileFields({ active: { booleanValue: false }, role: { stringValue: 'admin' } }), { allowed: false, role: 'admin' })
  assert.deepEqual(isActiveAdminProfileFields({ active: { booleanValue: true }, role: { stringValue: 'user' } }), { allowed: false, role: 'user' })
  assert.deepEqual(isActiveAdminProfileFields(undefined), { allowed: false, role: '' })

  const mockFetch = (lookupStatus: number, lookupBody: unknown, profileStatus = 200, profileBody: unknown = {}): typeof fetch => {
    return (async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('accounts:lookup')) {
        return new Response(JSON.stringify(lookupBody), { status: lookupStatus })
      }
      return new Response(JSON.stringify(profileBody), { status: profileStatus })
    }) as typeof fetch
  }

  // Active administrator passes
  const admin = await verifyActiveAdministrator(
    'valid-token-value-1234567890',
    'fake-api-key',
    mockFetch(
      200,
      { users: [{ localId: 'uid_admin', email: 'admin@example.com' }] },
      200,
      { fields: { active: { booleanValue: true }, role: { stringValue: 'administrator' } } },
    ),
  )
  assert.deepEqual(admin, { uid: 'uid_admin', email: 'admin@example.com', role: 'administrator' })

  // Ordinary user rejected with 403
  await assert.rejects(
    () =>
      verifyActiveAdministrator(
        'valid-token-value-1234567890',
        'fake-api-key',
        mockFetch(
          200,
          { users: [{ localId: 'uid_staff', email: 'staff@example.com' }] },
          200,
          { fields: { active: { booleanValue: true }, role: { stringValue: 'staff' } } },
        ),
      ),
    (err: unknown) => err instanceof DeleteAuthHttpError && err.status === 403,
  )

  // Inactive administrator rejected with 403
  await assert.rejects(
    () =>
      verifyActiveAdministrator(
        'valid-token-value-1234567890',
        'fake-api-key',
        mockFetch(
          200,
          { users: [{ localId: 'uid_old_admin', email: 'old@example.com' }] },
          200,
          { fields: { active: { booleanValue: false }, role: { stringValue: 'admin' } } },
        ),
      ),
    (err: unknown) => err instanceof DeleteAuthHttpError && err.status === 403,
  )

  // Invalid / expired token rejected with 401
  await assert.rejects(
    () => verifyActiveAdministrator('expired-token-1234567890', 'fake-api-key', mockFetch(400, { error: { message: 'INVALID_ID_TOKEN' } })),
    (err: unknown) => err instanceof DeleteAuthHttpError && err.status === 401,
  )

  // Disabled account rejected with 401
  await assert.rejects(
    () =>
      verifyActiveAdministrator(
        'disabled-token-1234567890',
        'fake-api-key',
        mockFetch(200, { users: [{ localId: 'uid_disabled', disabled: true }] }),
      ),
    (err: unknown) => err instanceof DeleteAuthHttpError && err.status === 401,
  )
})

test('Document ID validator accepts normal Firestore IDs and blocks traversal or malformed IDs', () => {
  assert.equal(isValidFirestoreDocumentId('doc_123-abc'), true)
  assert.equal(isValidFirestoreDocumentId('550e8400-e29b-41d4-a716-446655440000'), true)
  assert.equal(isValidFirestoreDocumentId('../users/admin'), false)
  assert.equal(isValidFirestoreDocumentId('documents/123'), false)
  assert.equal(isValidFirestoreDocumentId(''), false)
  assert.equal(isValidFirestoreDocumentId('   '), false)
  assert.equal(isValidFirestoreDocumentId('..'), false)
  assert.equal(isValidFirestoreDocumentId('doc with spaces'), false)
  assert.equal(isValidFirestoreDocumentId(null), false)
})
