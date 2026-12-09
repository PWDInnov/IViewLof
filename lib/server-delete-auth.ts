import crypto from 'node:crypto'

// Server-only salted scrypt digest used when DELETE_DOCUMENT_PASSWORD is not explicitly
// overridden via environment variables. Never imported into client bundles.
const FALLBACK_DELETE_PASSWORD_SALT = 'ivl_doc_del_v1_salt_9f3c7e2a'
const FALLBACK_DELETE_PASSWORD_HASH_HEX =
  'd07397c268045251dbfb7054891cabf4e834770eb02d340c9836640ee157bdd2'

const FIREBASE_PROJECT_ID = 'independenceviewloft'
const IDENTITY_TOOLKIT_LOOKUP_URL = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup'

export type VerifiedAdminCaller = {
  uid: string
  email: string
  role: string
}

export class DeleteAuthHttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/**
 * Verifies the submitted deletion password on the server using constant-time
 * comparison. Prefers process.env.DELETE_DOCUMENT_PASSWORD when configured,
 * falling back to the server-side salted scrypt digest.
 */
export function verifyDeletePassword(
  submitted: unknown,
  envPassword: string | undefined = process.env.DELETE_DOCUMENT_PASSWORD,
): boolean {
  if (typeof submitted !== 'string' || submitted.length === 0 || submitted.length > 128) {
    return false
  }

  const configured = typeof envPassword === 'string' ? envPassword : ''
  if (configured.length > 0) {
    const submittedDigest = crypto.createHash('sha256').update(submitted, 'utf8').digest()
    const expectedDigest = crypto.createHash('sha256').update(configured, 'utf8').digest()
    return crypto.timingSafeEqual(submittedDigest, expectedDigest)
  }

  const derived = crypto.scryptSync(submitted, FALLBACK_DELETE_PASSWORD_SALT, 32, {
    N: 16384,
    r: 8,
    p: 1,
  })
  const expected = Buffer.from(FALLBACK_DELETE_PASSWORD_HASH_HEX, 'hex')
  if (derived.length !== expected.length) return false
  return crypto.timingSafeEqual(derived, expected)
}

/**
 * Per-user sliding-window rate limiter to protect deletion password checks
 * against automated guessing.
 */
export class DeletePasswordRateLimiter {
  private readonly maxFailures: number
  private readonly windowMs: number
  private readonly failures = new Map<string, number[]>()

  constructor(maxFailures = 5, windowMs = 5 * 60 * 1000) {
    this.maxFailures = maxFailures
    this.windowMs = windowMs
  }

  private prune(key: string, now: number): number[] {
    const cutoff = now - this.windowMs
    const recent = (this.failures.get(key) ?? []).filter(ts => ts > cutoff)
    if (recent.length === 0) {
      this.failures.delete(key)
    } else {
      this.failures.set(key, recent)
    }
    return recent
  }

  isLimited(key: string, now = Date.now()): boolean {
    return this.prune(key, now).length >= this.maxFailures
  }

  recordFailure(key: string, now = Date.now()): void {
    const recent = this.prune(key, now)
    recent.push(now)
    this.failures.set(key, recent)
  }

  reset(key: string): void {
    this.failures.delete(key)
  }
}

export function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) return null
  const match = authorizationHeader.match(/^Bearer\s+([A-Za-z0-9._-]+)$/)
  if (!match) return null
  const token = match[1]
  if (token.length < 20 || token.length > 8192) return null
  return token
}

type FirestoreStringField = { stringValue?: string }
type FirestoreBoolField = { booleanValue?: boolean }
type FirestoreUserFields = {
  active?: FirestoreBoolField
  role?: FirestoreStringField
  email?: FirestoreStringField
}

export function isActiveAdminProfileFields(fields: FirestoreUserFields | undefined): {
  allowed: boolean
  role: string
} {
  if (!fields) return { allowed: false, role: '' }
  const active = fields.active?.booleanValue === true
  const role = String(fields.role?.stringValue ?? '').trim().toLowerCase()
  const allowed = active && (role === 'admin' || role === 'administrator')
  return { allowed, role }
}

/**
 * Verifies a Firebase ID token against Google Identity Toolkit and checks
 * Cloud Firestore `users/{uid}` to confirm the caller is an active Administrator.
 */
export async function verifyActiveAdministrator(
  idToken: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<VerifiedAdminCaller> {
  if (!apiKey.trim()) {
    throw new DeleteAuthHttpError(503, 'Authentication verification is temporarily unavailable.')
  }

  const lookupRes = await fetchImpl(
    `${IDENTITY_TOOLKIT_LOOKUP_URL}?key=${encodeURIComponent(apiKey.trim())}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      cache: 'no-store',
    },
  )

  if (!lookupRes.ok) {
    throw new DeleteAuthHttpError(401, 'Your session has expired. Please sign in again.')
  }

  const lookupJson = (await lookupRes.json()) as {
    users?: Array<{ localId?: string; email?: string; disabled?: boolean }>
  }
  const account = lookupJson.users?.[0]
  if (!account?.localId || account.disabled === true) {
    throw new DeleteAuthHttpError(401, 'Authentication is required to delete documents.')
  }

  const uid = account.localId
  const profileUrl = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(uid)}`
  const profileRes = await fetchImpl(profileUrl, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
    cache: 'no-store',
  })

  if (!profileRes.ok) {
    throw new DeleteAuthHttpError(403, 'Administrator access is required to delete documents.')
  }

  const profileJson = (await profileRes.json()) as { fields?: FirestoreUserFields }
  const check = isActiveAdminProfileFields(profileJson.fields)
  if (!check.allowed) {
    throw new DeleteAuthHttpError(403, 'Only active administrators can delete documents.')
  }

  return {
    uid,
    email: String(account.email ?? profileJson.fields?.email?.stringValue ?? ''),
    role: check.role,
  }
}
