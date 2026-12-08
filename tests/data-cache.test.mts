import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyIncrementalMapChanges,
  buildCustomerFinancialSummaries,
  buildItemIdsSignature,
  DocumentItemCache,
  findMissingDefaultServiceIndexes,
  getCustomerFinancialSummary,
  paginateItems,
} from '../lib/data-cache.ts'
import {
  calculateDocumentFinancials,
  reconcileBusinessFinancials,
  type FinancialDocumentInput,
  type PaymentRecord,
} from '../lib/financial-engine.ts'

test('applyIncrementalMapChanges updates only changed entries and preserves untouched references', () => {
  type Row = { id: string; order: number; label: string }
  const docA: Row = { id: 'a', order: 1, label: 'Alpha' }
  const docB: Row = { id: 'b', order: 2, label: 'Beta' }
  const cache = new Map<string, Row>([
    ['a', docA],
    ['b', docB],
  ])

  const docC: Row = { id: 'c', order: 3, label: 'Gamma' }
  const updatedB: Row = { id: 'b', order: 2, label: 'Beta-Updated' }

  const result = applyIncrementalMapChanges(
    cache,
    [
      { type: 'modified', id: 'b', value: updatedB },
      { type: 'added', id: 'c', value: docC },
    ],
    (x, y) => y.order - x.order,
  )

  assert.equal(result.length, 3)
  assert.deepEqual(
    result.map(r => r.id),
    ['c', 'b', 'a'],
  )
  // Unchanged entry keeps exact object identity
  assert.strictEqual(cache.get('a'), docA)
  assert.strictEqual(cache.get('b'), updatedB)

  const afterRemove = applyIncrementalMapChanges(
    cache,
    [{ type: 'removed', id: 'a' }],
    (x, y) => y.order - x.order,
  )
  assert.deepEqual(
    afterRemove.map(r => r.id),
    ['c', 'b'],
  )
})

test('DocumentItemCache caches hits, deduplicates concurrent loads, and invalidates on signature change', async () => {
  const cache = new DocumentItemCache<{ id: string; description: string }>()
  const sig1 = buildItemIdsSignature(['item-1', 'item-2'])
  let loaderCalls = 0

  const slowLoader = async () => {
    loaderCalls += 1
    await new Promise(resolve => setTimeout(resolve, 15))
    return [
      { id: 'item-1', description: 'Airport Shuttle' },
      { id: 'item-2', description: 'City Tour' },
    ]
  }

  // Two simultaneous requests for the same document + signature collapse into 1 fetch
  const [first, second] = await Promise.all([
    cache.getOrLoad('doc-1', sig1, slowLoader),
    cache.getOrLoad('doc-1', sig1, slowLoader),
  ])
  assert.equal(loaderCalls, 1)
  assert.strictEqual(first, second)
  assert.equal(first.length, 2)

  // Subsequent request hits memory cache directly with 0 loader calls
  const third = await cache.getOrLoad('doc-1', sig1, slowLoader)
  assert.equal(loaderCalls, 1)
  assert.strictEqual(third, first)

  // Changed itemIds signature triggers fresh load
  const sig2 = buildItemIdsSignature(['item-1', 'item-2', 'item-3'])
  const reloaded = await cache.getOrLoad('doc-1', sig2, async () => {
    loaderCalls += 1
    return [
      { id: 'item-1', description: 'Airport Shuttle' },
      { id: 'item-2', description: 'City Tour' },
      { id: 'item-3', description: 'Desert Excursion' },
    ]
  })
  assert.equal(loaderCalls, 2)
  assert.equal(reloaded.length, 3)
})

test('findMissingDefaultServiceIndexes returns empty when all defaults exist and exact indexes when missing', () => {
  const defaultIds = ['default-1', 'default-2', 'default-3', 'default-4']
  assert.deepEqual(findMissingDefaultServiceIndexes(new Set(defaultIds), defaultIds), [])
  assert.deepEqual(
    findMissingDefaultServiceIndexes(new Set(['default-1', 'default-3', 'custom-99']), defaultIds),
    [1, 3],
  )
})

test('buildCustomerFinancialSummaries matches O(C * D) customer directory calculations across ID and legacy name docs', () => {
  const customers = [
    { id: 'cust-1', name: 'Etosha Travel' },
    { id: 'cust-2', name: 'Namib Adventures' },
    { id: 'cust-3', name: 'Zero Docs Client' },
  ]

  const docs = [
    { id: 'inv-1', customer: { id: 'cust-1', name: 'Etosha Travel' } },
    // Legacy document linked only by name
    { id: 'inv-2', customer: { id: '', name: 'Etosha Travel' } },
    // Draft invoice should count toward docCount but not invoiced/received/outstanding
    { id: 'inv-draft', customer: { id: 'cust-1', name: 'Etosha Travel' } },
    // Quotation should count toward docCount only
    { id: 'q-1', customer: { id: 'cust-2', name: 'Namib Adventures' } },
    { id: 'inv-3', customer: { id: 'cust-2', name: 'Namib Adventures' } },
  ]

  const recById = new Map([
    [
      'inv-1',
      {
        kind: 'Invoice',
        isActiveIssued: true,
        financials: { grandTotalCents: 150000 },
        amountPaidCents: 50000,
        outstandingCents: 100000,
      },
    ],
    [
      'inv-2',
      {
        kind: 'Invoice',
        isActiveIssued: true,
        financials: { grandTotalCents: 200000 },
        amountPaidCents: 200000,
        outstandingCents: 0,
      },
    ],
    [
      'inv-draft',
      {
        kind: 'Invoice',
        isActiveIssued: false,
        financials: { grandTotalCents: 99999 },
        amountPaidCents: 0,
        outstandingCents: 99999,
      },
    ],
    [
      'q-1',
      {
        kind: 'Quotation',
        isActiveIssued: true,
        financials: { grandTotalCents: 80000 },
        amountPaidCents: 0,
        outstandingCents: 0,
      },
    ],
    [
      'inv-3',
      {
        kind: 'Invoice',
        isActiveIssued: true,
        financials: { grandTotalCents: 300000 },
        amountPaidCents: 120000,
        outstandingCents: 180000,
      },
    ],
  ])

  const summaries = buildCustomerFinancialSummaries(docs, recById)

  const c1 = getCustomerFinancialSummary(summaries, customers[0])
  assert.deepEqual(c1, {
    docCount: 3,
    invoicedCents: 350000,
    receivedCents: 250000,
    outstandingCents: 100000,
  })

  const c2 = getCustomerFinancialSummary(summaries, customers[1])
  assert.deepEqual(c2, {
    docCount: 2,
    invoicedCents: 300000,
    receivedCents: 120000,
    outstandingCents: 180000,
  })

  const c3 = getCustomerFinancialSummary(summaries, customers[2])
  assert.deepEqual(c3, {
    docCount: 0,
    invoicedCents: 0,
    receivedCents: 0,
    outstandingCents: 0,
  })
})

test('paginateItems slices pages cleanly and clamps out-of-range page numbers', () => {
  const rows = Array.from({ length: 14 }, (_, i) => i + 1)

  const page1 = paginateItems(rows, 1, 6)
  assert.equal(page1.page, 1)
  assert.equal(page1.totalPages, 3)
  assert.deepEqual(page1.items, [1, 2, 3, 4, 5, 6])

  const page3 = paginateItems(rows, 3, 6)
  assert.equal(page3.page, 3)
  assert.deepEqual(page3.items, [13, 14])

  // Requesting page 9 clamps to page 3
  const clampedHigh = paginateItems(rows, 9, 6)
  assert.equal(clampedHigh.page, 3)
  assert.deepEqual(clampedHigh.items, [13, 14])

  // Empty list safely yields page 1 of 1
  const empty = paginateItems([], 4, 6)
  assert.equal(empty.page, 1)
  assert.equal(empty.totalPages, 1)
  assert.deepEqual(empty.items, [])
})

test('deferred document items produce identical financial reconciliation to eagerly loaded items', () => {
  const items = [
    { description: 'Airport Transfer', quantity: 2, unitPrice: 850, discountType: 'percent' as const, discountValue: 10 },
    { description: 'Windhoek City Tour', quantity: 1, unitPrice: 1450, discountType: 'fixed' as const, discountValue: 50 },
  ]
  const computed = calculateDocumentFinancials(items, {
    vatRegistered: true,
    vatRate: 15,
    vatInclusive: false,
  })
  const snapshot = {
    subtotal: computed.subtotal,
    discountTotal: computed.discountTotal,
    taxableAmount: computed.taxableAmount,
    vatTotal: computed.vatTotal,
    grandTotal: computed.grandTotal,
    vatRegistered: true,
    vatRate: 15,
    vatInclusive: false,
  }

  const eagerDocs: FinancialDocumentInput[] = [
    {
      id: 'inv-1',
      kind: 'Invoice',
      number: 'INV-2026-0001',
      status: 'Unpaid',
      date: '2026-04-01',
      dueDate: '2026-04-15',
      items,
      vatRegistered: true,
      vatRate: 15,
      vatInclusive: false,
      financialSnapshot: snapshot,
    },
    {
      id: 'q-1',
      kind: 'Quotation',
      number: 'QUO-2026-0001',
      status: 'Issued',
      date: '2026-04-02',
      dueDate: '2026-04-20',
      items,
      vatRegistered: true,
      vatRate: 15,
      vatInclusive: false,
      financialSnapshot: snapshot,
    },
  ]

  // Same documents with items deferred until opened in editor (items: [])
  const deferredDocs: FinancialDocumentInput[] = eagerDocs.map(doc => ({
    ...doc,
    items: [],
  }))

  const payments: PaymentRecord[] = [
    {
      id: 'pay-1',
      invoiceId: 'inv-1',
      amountCents: 100000,
      paymentDate: '2026-04-03',
      paymentMethod: 'Bank Transfer',
      status: 'recorded',
    },
  ]

  const eagerSummary = reconcileBusinessFinancials(eagerDocs, payments, '2026-04-05')
  const deferredSummary = reconcileBusinessFinancials(deferredDocs, payments, '2026-04-05')

  assert.deepEqual(deferredSummary.metrics, eagerSummary.metrics)
  assert.equal(
    deferredSummary.byId.get('inv-1')?.financials.grandTotalCents,
    eagerSummary.byId.get('inv-1')?.financials.grandTotalCents,
  )
  assert.equal(
    deferredSummary.byId.get('inv-1')?.outstandingCents,
    eagerSummary.byId.get('inv-1')?.outstandingCents,
  )
  assert.equal(
    deferredSummary.byId.get('inv-1')?.status,
    eagerSummary.byId.get('inv-1')?.status,
  )
})
