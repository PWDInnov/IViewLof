/**
 * Pure performance & incremental caching helpers for Business Manager.
 * Keeps Firestore listener updates O(k) for k changed documents, deduplicates
 * on-demand line-item fetches, eliminates O(C * D) render-time scans, and
 * supports clamped pagination without altering financial calculation logic.
 */

export type IncrementalChange<T> =
  | { type: 'added' | 'modified'; id: string; value: T }
  | { type: 'removed'; id: string }

/**
 * Applies incremental snapshot changes to an existing Map<id, T> without
 * touching unchanged entries, returning a new sorted array only when changed.
 */
export function applyIncrementalMapChanges<T>(
  cache: Map<string, T>,
  changes: readonly IncrementalChange<T>[],
  comparator?: (a: T, b: T) => number,
): T[] {
  for (const change of changes) {
    if (change.type === 'removed') {
      cache.delete(change.id)
    } else {
      cache.set(change.id, change.value)
    }
  }
  const values = Array.from(cache.values())
  if (comparator) values.sort(comparator)
  return values
}

/**
 * Computes a deterministic signature for a document's itemIds array so we know
 * whether cached line items are still valid when the parent document updates
 * (for example, when an invoice receives a payment and its items did not change).
 */
export function buildItemIdsSignature(itemIds: readonly string[]): string {
  return itemIds.join('|')
}

export type CachedItemsEntry<TItem> = {
  signature: string
  items: TItem[]
}

/**
 * In-memory cache + in-flight request deduplicator for document line items.
 * Ensures opening the same document multiple times (or double-clicking it)
 * never issues duplicate Firestore subcollection reads.
 */
export class DocumentItemCache<TItem> {
  private readonly store = new Map<string, CachedItemsEntry<TItem>>()
  private readonly inFlight = new Map<string, Promise<TItem[]>>()

  get(docId: string, signature: string): TItem[] | undefined {
    const entry = this.store.get(docId)
    if (!entry) return undefined
    if (signature && entry.signature !== signature) return undefined
    return entry.items
  }

  set(docId: string, signature: string, items: TItem[]): void {
    this.store.set(docId, { signature, items })
  }

  delete(docId: string): void {
    this.store.delete(docId)
    this.inFlight.delete(docId)
  }

  clear(): void {
    this.store.clear()
    this.inFlight.clear()
  }

  get size(): number {
    return this.store.size
  }

  async getOrLoad(
    docId: string,
    signature: string,
    loader: () => Promise<TItem[]>,
  ): Promise<TItem[]> {
    const cached = this.get(docId, signature)
    if (cached) return cached

    const inflightKey = `${docId}::${signature}`
    const existingPromise = this.inFlight.get(inflightKey)
    if (existingPromise) return existingPromise

    const promise = loader()
      .then(items => {
        this.set(docId, signature, items)
        return items
      })
      .finally(() => {
        this.inFlight.delete(inflightKey)
      })

    this.inFlight.set(inflightKey, promise)
    return promise
  }
}

/**
 * Returns only the default service entries whose deterministic IDs are not
 * yet present in the loaded services collection. When all defaults exist,
 * returns an empty array so zero extra transactions or reads are needed.
 */
export function findMissingDefaultServiceIndexes(
  existingServiceIds: ReadonlySet<string>,
  defaultServiceIds: readonly string[],
): number[] {
  const missing: number[] = []
  for (let i = 0; i < defaultServiceIds.length; i += 1) {
    if (!existingServiceIds.has(defaultServiceIds[i])) {
      missing.push(i)
    }
  }
  return missing
}

export type CustomerFinancialSummary = {
  docCount: number
  invoicedCents: number
  receivedCents: number
  outstandingCents: number
}

/**
 * Aggregates document counts and active-invoice financial totals per customer
 * in a single O(D) pass instead of filtering all documents per customer O(C * D).
 * Keys match the existing fallback logic: by customer.id when present, otherwise by customer.name.
 */
export function buildCustomerFinancialSummaries<
  TDoc extends { id: string; customer: { id: string; name: string } },
  TRec extends {
    kind: string
    isActiveIssued: boolean
    financials: { grandTotalCents: number }
    amountPaidCents: number
    outstandingCents: number
  },
>(
  docs: readonly TDoc[],
  reconciliationById: ReadonlyMap<string, TRec>,
): {
  byId: Map<string, CustomerFinancialSummary>
  byName: Map<string, CustomerFinancialSummary>
} {
  const byId = new Map<string, CustomerFinancialSummary>()
  const byName = new Map<string, CustomerFinancialSummary>()

  const accumulate = (
    map: Map<string, CustomerFinancialSummary>,
    key: string,
    rec: TRec | undefined,
  ) => {
    if (!key) return
    let entry = map.get(key)
    if (!entry) {
      entry = { docCount: 0, invoicedCents: 0, receivedCents: 0, outstandingCents: 0 }
      map.set(key, entry)
    }
    entry.docCount += 1
    if (rec && rec.kind === 'Invoice' && rec.isActiveIssued) {
      entry.invoicedCents += rec.financials.grandTotalCents
      entry.receivedCents += rec.amountPaidCents
      entry.outstandingCents += rec.outstandingCents
    }
  }

  for (const doc of docs) {
    const rec = reconciliationById.get(doc.id)
    if (doc.customer.id) {
      accumulate(byId, doc.customer.id, rec)
    } else if (doc.customer.name) {
      accumulate(byName, doc.customer.name, rec)
    }
  }

  return { byId, byName }
}

/**
 * Combines ID-linked and legacy name-only document summaries for a customer
 * in O(1) time without double-counting (byId and byName partition documents).
 */
export function getCustomerFinancialSummary(
  summaries: {
    byId: ReadonlyMap<string, CustomerFinancialSummary>
    byName: ReadonlyMap<string, CustomerFinancialSummary>
  } | null,
  customer: { id: string; name: string },
): CustomerFinancialSummary {
  const empty: CustomerFinancialSummary = {
    docCount: 0,
    invoicedCents: 0,
    receivedCents: 0,
    outstandingCents: 0,
  }
  if (!summaries) return empty
  const fromId = customer.id ? summaries.byId.get(customer.id) : undefined
  const fromName = customer.name ? summaries.byName.get(customer.name) : undefined
  if (!fromId && !fromName) return empty
  if (fromId && !fromName) return fromId
  if (!fromId && fromName) return fromName
  return {
    docCount: fromId!.docCount + fromName!.docCount,
    invoicedCents: fromId!.invoicedCents + fromName!.invoicedCents,
    receivedCents: fromId!.receivedCents + fromName!.receivedCents,
    outstandingCents: fromId!.outstandingCents + fromName!.outstandingCents,
  }
}

/**
 * Safely slices an array for 1-based pagination with automatic page clamping.
 */
export function paginateItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number,
): {
  page: number
  totalPages: number
  items: T[]
} {
  const safeSize = Math.max(1, Math.trunc(pageSize))
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize))
  const page = Math.min(Math.max(1, Math.trunc(requestedPage)), totalPages)
  const start = (page - 1) * safeSize
  return {
    page,
    totalPages,
    items: items.slice(start, start + safeSize),
  }
}
