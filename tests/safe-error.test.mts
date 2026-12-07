import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isRawInfrastructureError, toSafeUserError } from '../lib/safe-error.ts'

describe('safe user-facing error sanitization', () => {
  it('suppresses raw Firestore permission errors and returns a clean authorization message', () => {
    const logged: Array<{ prefix: string; ctx: string; details: { name: string; code: string } }> = []
    const err = Object.assign(new Error('FirebaseError: Missing or insufficient permissions.'), {
      name: 'FirebaseError',
      code: 'permission-denied',
    })

    const result = toSafeUserError(err, 'Unable to save your document. Please try again.', 'saveDocument', (prefix, ctx, details) => {
      logged.push({ prefix, ctx, details })
    })

    assert.equal(result, 'You do not have permission to perform this action. Please sign in again or contact your administrator.')
    assert.equal(result.toLowerCase().includes('firebase'), false)
    assert.equal(result.toLowerCase().includes('firestore'), false)
    assert.equal(logged.length, 1)
    assert.deepEqual(logged[0], {
      prefix: '[BusinessManager]',
      ctx: 'saveDocument',
      details: { name: 'FirebaseError', code: 'permission-denied' },
    })
  })

  it('suppresses raw network/offline Firestore errors and returns a clean connection message', () => {
    const err = Object.assign(new Error('Failed to get document because the client is offline.'), {
      name: 'FirebaseError',
      code: 'unavailable',
    })

    const result = toSafeUserError(err, 'Unable to save your document. Please try again.', 'saveDocument', () => {})
    assert.equal(result, 'Connection issue. Please check your internet connection and try again.')
  })

  it('suppresses uncoded messages mentioning Firebase, Firestore, collection paths, URLs, or stack traces', () => {
    const rawMessages = [
      'Firestore failed on collection company_settings/main',
      'The query requires an index. You can create it here: https://console.firebase.google.com/...',
      'Missing or insufficient permissions for users/abc123',
      'TypeError: Cannot read properties of undefined (reading "grandTotal")',
      'Something failed\n    at saveDocument (/lib/business-data.ts:531:12)',
    ]

    for (const msg of rawMessages) {
      assert.equal(isRawInfrastructureError(msg), true, `Expected raw error detection for: ${msg}`)
      const result = toSafeUserError(new Error(msg), 'Unable to save your document. Please try again.', 'test', () => {})
      assert.equal(result, 'Unable to save your document. Please try again.')
    }
  })

  it('preserves intentional user-actionable business validation messages', () => {
    const logged: unknown[] = []
    const businessMessages = [
      'Add a customer name before saving.',
      'Only secure HTTPS image links are supported.',
      'Payment exceeds the remaining balance of N$ 1,200.00.',
      'This quotation has already been converted to invoice INV-2026-0004.',
      'VAT rate must be between 0 and 100 percent.',
      'Issued documents are immutable. Start a new document to revise it.',
    ]

    for (const msg of businessMessages) {
      assert.equal(isRawInfrastructureError(msg), false, `Expected safe business message: ${msg}`)
      const result = toSafeUserError(new Error(msg), 'Fallback error.', 'test', () => {
        logged.push(true)
      })
      assert.equal(result, msg)
    }
    assert.equal(logged.length, 0)
  })

  it('handles non-Error values safely without crashing or leaking raw internals', () => {
    const result = toSafeUserError({ code: 'failed-precondition', message: 'internal detail' }, 'Unable to record this payment. Please try again.', 'recordPayment', () => {})
    assert.equal(result, 'Unable to record this payment. Please try again.')

    const unknownResult = toSafeUserError(null, 'Unable to save company settings. Please try again.', 'saveCompanySettings', () => {})
    assert.equal(unknownResult, 'Unable to save company settings. Please try again.')
  })
})
