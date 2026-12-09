'use strict'

const path = require('node:path')

const PRODUCTION_APP_URL = 'https://business-manager-mvp-build.vercel.app/'
const PRODUCTION_APP_ORIGIN = 'https://business-manager-mvp-build.vercel.app'

const ALLOWED_AUTH_HOSTS = new Set([
  'independenceviewloft.firebaseapp.com',
  'independenceviewloft.web.app',
  'accounts.google.com',
])

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
])

function isLocalhostHost(hostname) {
  const host = String(hostname || '').toLowerCase()
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
}

/**
 * Validates the target URL for the Independence View Loft Business Manager desktop shell.
 * Production mode requires strict HTTPS. Localhost HTTP is permitted only when explicitly
 * opted in for local development testing.
 */
function validateDesktopAppUrl(rawUrl, options = {}) {
  const allowLocalhost = Boolean(options.allowLocalhost)
  if (typeof rawUrl !== 'string') {
    return { ok: false, error: 'Enter a valid HTTPS web address for the Business Manager.' }
  }
  const trimmed = rawUrl.trim()
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: 'Enter a valid HTTPS web address for the Business Manager.' }
  }

  let parsed
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: 'The URL format is invalid. Use an address starting with https://' }
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded URL credentials are not permitted.' }
  }

  const host = parsed.hostname.toLowerCase()
  if (!host || BLOCKED_METADATA_HOSTS.has(host)) {
    return { ok: false, error: 'This host address is not permitted.' }
  }

  if (parsed.protocol === 'https:') {
    parsed.hash = ''
    return {
      ok: true,
      url: parsed.toString(),
      origin: parsed.origin,
    }
  }

  if (allowLocalhost && parsed.protocol === 'http:' && isLocalhostHost(host)) {
    parsed.hash = ''
    return {
      ok: true,
      url: parsed.toString(),
      origin: parsed.origin,
    }
  }

  return {
    ok: false,
    error: 'Only secure HTTPS connections are allowed for the desktop application.',
  }
}

/**
 * Checks whether a main-window navigation target is permitted.
 */
function isAllowedMainNavigation(targetUrl, appOrigin, options = {}) {
  if (typeof targetUrl !== 'string' || !targetUrl) return false
  const allowLocalhost = Boolean(options.allowLocalhost)

  let parsed
  try {
    parsed = new URL(targetUrl)
  } catch {
    return false
  }

  if (parsed.username || parsed.password) return false

  const expectedOrigin = appOrigin || PRODUCTION_APP_ORIGIN

  if (parsed.origin === expectedOrigin) {
    if (parsed.protocol === 'https:') return true
    if (allowLocalhost && parsed.protocol === 'http:' && isLocalhostHost(parsed.hostname)) {
      return true
    }
    return false
  }

  if (parsed.protocol === 'https:' && ALLOWED_AUTH_HOSTS.has(parsed.hostname.toLowerCase())) {
    return true
  }

  return false
}

/**
 * Validates external URLs opened in the user's system browser via shell.openExternal.
 */
function isSafeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false
  let parsed
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    return false
  }
  if (parsed.protocol === 'mailto:') return true
  if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
    const host = parsed.hostname.toLowerCase()
    return Boolean(host) && !BLOCKED_METADATA_HOSTS.has(host)
  }
  return false
}

/**
 * Sanitizes a download filename for safe Windows filesystem saving.
 */
function sanitizeDownloadFilename(rawName, fallback = 'document.pdf') {
  const base = path.basename(String(rawName || '')).trim()
  const cleaned = base
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 140)
    .trim()
  return cleaned || fallback
}

module.exports = {
  PRODUCTION_APP_URL,
  PRODUCTION_APP_ORIGIN,
  ALLOWED_AUTH_HOSTS,
  validateDesktopAppUrl,
  isAllowedMainNavigation,
  isSafeExternalUrl,
  sanitizeDownloadFilename,
}
