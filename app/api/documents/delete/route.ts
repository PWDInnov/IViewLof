import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import {
  computeReconciledInvoiceAfterPaymentRemoval,
  isValidFirestoreDocumentId,
} from '@/lib/document-deletion'
import {
  DeleteAuthHttpError,
  DeletePasswordRateLimiter,
  extractBearerToken,
  verifyActiveAdministrator,
  verifyDeletePassword,
} from '@/lib/server-delete-auth'
import type { FinancialDocStatus } from '@/lib/financial-engine'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const FIREBASE_PROJECT_ID = 'independenceviewloft'
const DOCS_ROOT = `projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`
const FIRESTORE_REST_BASE = `https://firestore.googleapis.com/v1/${DOCS_ROOT}`

const deleteRateLimiter = new DeletePasswordRateLimiter(5, 5 * 60 * 1000)
const inFlightDeletions = new Set<string>()

type FsValue = {
  stringValue?: string
  integerValue?: string
  doubleValue?: number
  booleanValue?: boolean
  timestampValue?: string
  nullValue?: null
  mapValue?: { fields?: Record<string, FsValue> }
  arrayValue?: { values?: FsValue[] }
}

type FsDocument = {
  name: string
  fields?: Record<string, FsValue>
}

function fsString(fields: Record<string, FsValue> | undefined, key: string): string {
  const v = fields?.[key]
  if (!v) return ''
  if (typeof v.stringValue === 'string') return v.stringValue
  if (typeof v.timestampValue === 'string') return v.timestampValue.slice(0, 10)
  return ''
}

function fsNumber(fields: Record<string, FsValue> | undefined, key: string): number {
  const v = fields?.[key]
  if (!v) return 0
  if (typeof v.doubleValue === 'number' && Number.isFinite(v.doubleValue)) return v.doubleValue
  if (typeof v.integerValue === 'string') {
    const parsed = Number(v.integerValue)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

function fsStringArray(fields: Record<string, FsValue> | undefined, key: string): string[] {
  const values = fields?.[key]?.arrayValue?.values
  if (!Array.isArray(values)) return []
  return values
    .map(item => (typeof item.stringValue === 'string' ? item.stringValue : ''))
    .filter(Boolean)
}

function fsDocId(fullName: string): string {
  const parts = fullName.split('/')
  return parts[parts.length - 1] ?? ''
}

function mapRawStatus(raw: string): FinancialDocStatus {
  const value = raw.toLowerCase()
  if (value === 'draft') return 'Draft'
  if (value === 'paid') return 'Paid'
  if (value === 'partially_paid') return 'Partially paid'
  if (value === 'overdue') return 'Overdue'
  if (value === 'cancelled') return 'Cancelled'
  if (value === 'void') return 'Void'
  if (value === 'accepted') return 'Accepted'
  if (value === 'rejected') return 'Rejected'
  if (value === 'expired') return 'Expired'
  return 'Issued'
}

async function getFsDoc(relativePath: string, idToken: string): Promise<FsDocument | null> {
  const res = await fetch(`${FIRESTORE_REST_BASE}/${relativePath}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
    cache: 'no-store',
  })
  if (res.status === 404) return null
  if (!res.ok) {
    throw new DeleteAuthHttpError(
      res.status === 403 ? 403 : 502,
      res.status === 403
        ? 'Permission denied while reading the selected document.'
        : 'Unable to reach the server to verify the document. Please try again.',
    )
  }
  return (await res.json()) as FsDocument
}

async function listItemDocNames(documentId: string, idToken: string): Promise<string[]> {
  const names: string[] = []
  let pageToken = ''
  for (let page = 0; page < 10; page += 1) {
    const query = pageToken
      ? `?pageSize=100&pageToken=${encodeURIComponent(pageToken)}`
      : '?pageSize=100'
    const res = await fetch(
      `${FIRESTORE_REST_BASE}/documents/${encodeURIComponent(documentId)}/items${query}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
        cache: 'no-store',
      },
    )
    if (res.status === 404) break
    if (!res.ok) {
      throw new DeleteAuthHttpError(
        res.status === 403 ? 403 : 502,
        'Unable to read associated service items for this document.',
      )
    }
    const json = (await res.json()) as { documents?: FsDocument[]; nextPageToken?: string }
    for (const itemDoc of json.documents ?? []) {
      if (itemDoc.name) names.push(itemDoc.name)
    }
    if (!json.nextPageToken) break
    pageToken = json.nextPageToken
  }
  return names
}

async function queryByStringField(
  collectionId: string,
  fieldPath: string,
  value: string,
  idToken: string,
): Promise<FsDocument[]> {
  const res = await fetch(`${FIRESTORE_REST_BASE}:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: 'EQUAL',
            value: { stringValue: value },
          },
        },
      },
    }),
    cache: 'no-store',
  })
  if (!res.ok) {
    throw new DeleteAuthHttpError(
      res.status === 403 ? 403 : 502,
      'Unable to check linked records before deletion. Please try again.',
    )
  }
  const rows = (await res.json()) as Array<{ document?: FsDocument }>
  return rows.map(r => r.document).filter((d): d is FsDocument => Boolean(d?.name))
}

function getLocalIsoDate(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export async function POST(request: Request) {
  let lockedDocId: string | null = null

  try {
    const idToken = extractBearerToken(request.headers.get('authorization'))
    if (!idToken) {
      return NextResponse.json(
        { error: 'Authentication is required to delete documents.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    let body: { documentId?: unknown; password?: unknown }
    try {
      body = (await request.json()) as { documentId?: unknown; password?: unknown }
    } catch {
      return NextResponse.json(
        { error: 'Invalid deletion request.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    if (!isValidFirestoreDocumentId(body.documentId)) {
      return NextResponse.json(
        { error: 'A valid saved document identifier is required.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    const documentId = body.documentId.trim()

    if (typeof body.password !== 'string' || !body.password) {
      return NextResponse.json(
        { error: 'Enter the deletion password to continue.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const apiKey =
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY ??
      process.env.FIREBASE_API_KEY ??
      process.env.apiKey ??
      ''

    // 1. Verify Firebase Auth token and active administrator profile on the server
    const admin = await verifyActiveAdministrator(idToken, apiKey)

    // 2. Enforce per-administrator password rate limiting
    if (deleteRateLimiter.isLimited(admin.uid)) {
      return NextResponse.json(
        { error: 'Too many incorrect password attempts. Please wait 5 minutes before trying again.' },
        { status: 429, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    // 3. Verify deletion password securely on the server (constant-time comparison)
    if (!verifyDeletePassword(body.password)) {
      deleteRateLimiter.recordFailure(admin.uid)
      return NextResponse.json(
        { error: 'Incorrect deletion password.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    deleteRateLimiter.reset(admin.uid)

    // 4. Prevent duplicate/concurrent deletion requests for the same document
    if (inFlightDeletions.has(documentId)) {
      return NextResponse.json(
        { error: 'This document is already being deleted. Please wait.' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    inFlightDeletions.add(documentId)
    lockedDocId = documentId

    // 5. Load authoritative document and associated records
    const targetDoc = await getFsDoc(`documents/${encodeURIComponent(documentId)}`, idToken)
    if (!targetDoc) {
      return NextResponse.json(
        { error: 'This document was not found or has already been deleted.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const docType = fsString(targetDoc.fields, 'documentType').toLowerCase()
    if (!['invoice', 'quotation', 'receipt'].includes(docType)) {
      return NextResponse.json(
        { error: 'Only invoices, quotations, and receipts can be deleted here.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const docNumber = fsString(targetDoc.fields, 'documentNumber') || documentId
    const customerFields = targetDoc.fields?.customerSnapshot?.mapValue?.fields
    const customerName =
      fsString(customerFields, 'companyName') ||
      fsString(customerFields, 'fullName') ||
      'Customer'

    const deletePaths = new Set<string>()
    const deletedDocumentIds = new Set<string>([documentId])
    const deletedPaymentIds = new Set<string>()

    // Queue target document items
    const targetItemNames = await listItemDocNames(documentId, idToken)
    for (const name of targetItemNames) deletePaths.add(name)
    for (const itemId of fsStringArray(targetDoc.fields, 'itemIds')) {
      if (isValidFirestoreDocumentId(itemId)) {
        deletePaths.add(`${DOCS_ROOT}/documents/${documentId}/items/${itemId}`)
      }
    }

    let invoiceUpdateWrite: Record<string, unknown> | null = null
    let updatedInvoiceId: string | null = null

    if (docType === 'invoice') {
      // Find all payments and receipts linked to this invoice so zero orphaned records remain
      const [linkedPayments, linkedReceiptDocs] = await Promise.all([
        queryByStringField('payments', 'invoiceId', documentId, idToken),
        queryByStringField('documents', 'relatedInvoiceId', documentId, idToken),
      ])

      const receiptIdsToDelete = new Set<string>()
      for (const pDoc of linkedPayments) {
        const pId = fsDocId(pDoc.name)
        if (pId) {
          deletedPaymentIds.add(pId)
          deletePaths.add(pDoc.name)
        }
      }

      for (const rDoc of linkedReceiptDocs) {
        if (fsString(rDoc.fields, 'documentType').toLowerCase() !== 'receipt') continue
        const rId = fsDocId(rDoc.name)
        if (rId && rId !== documentId) {
          receiptIdsToDelete.add(rId)
          const rPayId = fsString(rDoc.fields, 'paymentId') || rId
          if (isValidFirestoreDocumentId(rPayId) && !deletedPaymentIds.has(rPayId)) {
            const extraPay = await getFsDoc(`payments/${encodeURIComponent(rPayId)}`, idToken)
            if (extraPay) {
              deletedPaymentIds.add(rPayId)
              deletePaths.add(extraPay.name)
            }
          }
        }
      }

      // Also check if any payment ID matches a receipt document ID not yet in receiptIdsToDelete
      for (const pId of deletedPaymentIds) {
        if (!receiptIdsToDelete.has(pId) && isValidFirestoreDocumentId(pId)) {
          const maybeReceipt = await getFsDoc(`documents/${encodeURIComponent(pId)}`, idToken)
          if (maybeReceipt && fsString(maybeReceipt.fields, 'documentType').toLowerCase() === 'receipt') {
            receiptIdsToDelete.add(pId)
          }
        }
      }

      for (const rId of receiptIdsToDelete) {
        deletedDocumentIds.add(rId)
        const rItems = await listItemDocNames(rId, idToken)
        for (const itemName of rItems) deletePaths.add(itemName)
        deletePaths.add(`${DOCS_ROOT}/documents/${rId}`)
      }
    } else if (docType === 'receipt') {
      const paymentId = fsString(targetDoc.fields, 'paymentId') || documentId
      let paymentDoc: FsDocument | null = null
      if (isValidFirestoreDocumentId(paymentId)) {
        paymentDoc = await getFsDoc(`payments/${encodeURIComponent(paymentId)}`, idToken)
        if (paymentDoc) {
          deletedPaymentIds.add(paymentId)
          deletePaths.add(paymentDoc.name)
        }
      }

      const relatedInvoiceId =
        fsString(targetDoc.fields, 'relatedInvoiceId') ||
        fsString(paymentDoc?.fields, 'invoiceId')

      if (relatedInvoiceId && isValidFirestoreDocumentId(relatedInvoiceId)) {
        const parentInvoice = await getFsDoc(
          `documents/${encodeURIComponent(relatedInvoiceId)}`,
          idToken,
        )
        const parentType = fsString(parentInvoice?.fields, 'documentType').toLowerCase()
        const parentStatusRaw = fsString(parentInvoice?.fields, 'status').toLowerCase()

        if (
          parentInvoice &&
          parentType === 'invoice' &&
          ['issued', 'partially_paid', 'paid', 'overdue'].includes(parentStatusRaw)
        ) {
          const allInvoicePayments = await queryByStringField(
            'payments',
            'invoiceId',
            relatedInvoiceId,
            idToken,
          )

          let remainingValidPaidCents = 0
          for (const pDoc of allInvoicePayments) {
            const pId = fsDocId(pDoc.name)
            if (pId === paymentId || pId === documentId) continue
            const pStatus = fsString(pDoc.fields, 'status').toLowerCase()
            if (['cancelled', 'void', 'reversed', 'failed'].includes(pStatus)) continue
            const amt = fsNumber(pDoc.fields, 'amountReceived')
            if (amt <= 0) continue

            // Verify sibling receipt is not cancelled/void
            const siblingReceipt = isValidFirestoreDocumentId(pId)
              ? await getFsDoc(`documents/${encodeURIComponent(pId)}`, idToken)
              : null
            if (siblingReceipt) {
              const sibStatus = fsString(siblingReceipt.fields, 'status').toLowerCase()
              if (sibStatus === 'cancelled' || sibStatus === 'void') continue
            }
            remainingValidPaidCents += Math.round((amt + Number.EPSILON) * 100)
          }

          const invoiceGrandTotal = fsNumber(parentInvoice.fields, 'grandTotal')
          const invoiceDueDate = fsString(parentInvoice.fields, 'dueDate')
          const reconciled = computeReconciledInvoiceAfterPaymentRemoval({
            invoiceGrandTotal,
            invoiceDueDate,
            invoiceRawStatus: mapRawStatus(parentStatusRaw),
            remainingValidPaidCents,
            asOfDate: getLocalIsoDate(),
          })

          updatedInvoiceId = relatedInvoiceId
          invoiceUpdateWrite = {
            update: {
              name: `${DOCS_ROOT}/documents/${relatedInvoiceId}`,
              fields: {
                amountPaid: { doubleValue: reconciled.amountPaid },
                outstandingBalance: { doubleValue: reconciled.outstandingBalance },
                status: { stringValue: reconciled.firestoreStatus },
                updatedAt: { timestampValue: new Date().toISOString() },
              },
            },
            updateMask: {
              fieldPaths: ['amountPaid', 'outstandingBalance', 'status', 'updatedAt'],
            },
          }
        }
      }
    }

    // Always delete the primary target document
    deletePaths.add(`${DOCS_ROOT}/documents/${documentId}`)

    const writes: Array<Record<string, unknown>> = Array.from(deletePaths).map(path => ({
      delete: path,
    }))

    if (invoiceUpdateWrite) {
      writes.push(invoiceUpdateWrite)
    }

    // Record immutable audit trail of permanent deletion
    const linkedReceiptCount = Math.max(0, deletedDocumentIds.size - 1)
    const auditId = crypto.randomUUID()
    writes.push({
      update: {
        name: `${DOCS_ROOT}/audit_logs/${auditId}`,
        fields: {
          action: { stringValue: 'document_deleted' },
          documentId: { stringValue: documentId },
          documentNumber: { stringValue: docNumber },
          documentType: { stringValue: docType },
          customerName: { stringValue: customerName },
          deletedLinkedReceiptCount: { integerValue: String(linkedReceiptCount) },
          deletedLinkedPaymentCount: { integerValue: String(deletedPaymentIds.size) },
          performedBy: { stringValue: admin.uid },
          timestamp: { timestampValue: new Date().toISOString() },
          description: {
            stringValue: `Permanently deleted ${docType} ${docNumber} for ${customerName}`,
          },
        },
      },
    })

    if (writes.length > 500) {
      return NextResponse.json(
        { error: 'This document has too many linked records to delete in a single operation.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    // 6. Execute atomic commit in Cloud Firestore
    const commitRes = await fetch(`${FIRESTORE_REST_BASE}:commit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes }),
      cache: 'no-store',
    })

    if (!commitRes.ok) {
      const status = commitRes.status === 403 ? 403 : 502
      const errorMessage =
        commitRes.status === 403
          ? 'Deletion was blocked by permission rules. Ensure the updated administrator deletion rules are deployed and try again.'
          : 'Unable to complete deletion right now. Please try again.'
      return NextResponse.json(
        { error: errorMessage },
        { status, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    return NextResponse.json(
      {
        ok: true,
        documentId,
        documentNumber: docNumber,
        documentType: docType,
        deletedDocumentIds: Array.from(deletedDocumentIds),
        deletedPaymentIds: Array.from(deletedPaymentIds),
        updatedInvoiceId,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    if (error instanceof DeleteAuthHttpError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    return NextResponse.json(
      { error: 'Unable to delete this document right now. Please try again.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  } finally {
    if (lockedDocId) {
      inFlightDeletions.delete(lockedDocId)
    }
  }
}
