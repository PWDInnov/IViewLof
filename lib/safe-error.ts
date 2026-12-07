export type SafeErrorLogger = (
  prefix: string,
  context: string,
  details: { name: string; code: string },
) => void

const INFRASTRUCTURE_ERROR_PATTERN =
  /(firebase|firestore|firebaseerror|\bgrpc\b|googleapis|google\.com|auth\/|permission[-_ ]denied|missing or insufficient permissions|failed[-_ ]precondition|failed to get document|client is offline|\bquota\b|api[-_ ]?key|invalid-api-key|\bcollection\b|document_sequences|company_settings|audit_logs|users\/|https?:\/\/|typeerror|referenceerror|syntaxerror|networkerror|fetch failed|\bcors\b|econnrefused|etimedout|stack trace|\bat\s+\S+\s+\()/i

const MAX_SAFE_MESSAGE_LENGTH = 240

function extractErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const raw = (error as { code?: unknown }).code
    if (typeof raw === 'string') return raw.trim()
  }
  return ''
}

function extractErrorName(error: unknown): string {
  if (error instanceof Error && typeof error.name === 'string') {
    return error.name.trim()
  }
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const raw = (error as { name?: unknown }).name
    if (typeof raw === 'string') return raw.trim()
  }
  return 'UnknownError'
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error && typeof error.message === 'string') {
    return error.message.trim()
  }
  if (typeof error === 'string') {
    return error.trim()
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const raw = (error as { message?: unknown }).message
    if (typeof raw === 'string') return raw.trim()
  }
  return ''
}

export function isRawInfrastructureError(message: string): boolean {
  const trimmed = message.trim()
  if (!trimmed) return true
  if (trimmed.length > MAX_SAFE_MESSAGE_LENGTH) return true
  if (trimmed.includes('\n') || trimmed.includes('\r')) return true
  return INFRASTRUCTURE_ERROR_PATTERN.test(trimmed)
}

export function toSafeUserError(
  error: unknown,
  fallbackMessage: string,
  context = 'operation',
  logger: SafeErrorLogger = (prefix, ctx, details) => {
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error(prefix, ctx, details)
    }
  },
): string {
  const code = extractErrorCode(error)
  const name = extractErrorName(error)
  const message = extractErrorMessage(error)
  const lowerCode = code.toLowerCase()

  const isFirebaseOrCodedError =
    Boolean(code) || name.toLowerCase().includes('firebase')

  if (isFirebaseOrCodedError || isRawInfrastructureError(message)) {
    logger('[BusinessManager]', context, {
      name: name || 'Error',
      code: code || 'none',
    })
  }

  if (
    lowerCode.includes('permission-denied') ||
    lowerCode.includes('unauthenticated') ||
    lowerCode.includes('requires-recent-login')
  ) {
    return 'You do not have permission to perform this action. Please sign in again or contact your administrator.'
  }

  if (
    lowerCode.includes('unavailable') ||
    lowerCode.includes('deadline-exceeded') ||
    lowerCode.includes('network-request-failed') ||
    lowerCode.includes('cancelled')
  ) {
    return 'Connection issue. Please check your internet connection and try again.'
  }

  if (lowerCode.includes('resource-exhausted')) {
    return 'The service is temporarily busy. Please wait a moment and try again.'
  }

  if (isFirebaseOrCodedError) {
    return fallbackMessage
  }

  if (isRawInfrastructureError(message)) {
    return fallbackMessage
  }

  return message
}
