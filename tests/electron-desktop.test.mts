import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const policy = require('../electron/url-policy.cjs') as {
  PRODUCTION_APP_URL: string
  PRODUCTION_APP_ORIGIN: string
  validateDesktopAppUrl: (rawUrl: unknown, options?: { allowLocalhost?: boolean }) => { ok: boolean; url?: string; origin?: string; error?: string }
  isAllowedMainNavigation: (targetUrl: string, appOrigin: string, options?: { allowLocalhost?: boolean }) => boolean
  isSafeExternalUrl: (rawUrl: string) => boolean
  sanitizeDownloadFilename: (rawName: string, fallback?: string) => string
}

const OFFICIAL_PRODUCTION_URL = 'https://business-manager-mvp-build.vercel.app/'
const OFFICIAL_PRODUCTION_ORIGIN = 'https://business-manager-mvp-build.vercel.app'

test('Desktop URL validator enforces HTTPS in production and accepts official production URL', () => {
  assert.equal(policy.PRODUCTION_APP_URL, OFFICIAL_PRODUCTION_URL)
  assert.equal(policy.PRODUCTION_APP_ORIGIN, OFFICIAL_PRODUCTION_ORIGIN)

  const prod = policy.validateDesktopAppUrl(OFFICIAL_PRODUCTION_URL)
  assert.equal(prod.ok, true)
  assert.equal(prod.origin, OFFICIAL_PRODUCTION_ORIGIN)
  assert.equal(prod.url, OFFICIAL_PRODUCTION_URL)

  const valid = policy.validateDesktopAppUrl('https://business-manager-mvp-build.vercel.app/dashboard#section')
  assert.equal(valid.ok, true)
  assert.equal(valid.origin, OFFICIAL_PRODUCTION_ORIGIN)
  assert.equal(valid.url, 'https://business-manager-mvp-build.vercel.app/dashboard')

  assert.equal(policy.validateDesktopAppUrl('http://business-manager-mvp-build.vercel.app/').ok, false)
  assert.equal(policy.validateDesktopAppUrl('http://localhost:3000').ok, false)
  assert.equal(policy.validateDesktopAppUrl('file:///etc/passwd').ok, false)
  assert.equal(policy.validateDesktopAppUrl('javascript:alert(1)').ok, false)
  assert.equal(policy.validateDesktopAppUrl('https://user:pass@business-manager-mvp-build.vercel.app/').ok, false)
  assert.equal(policy.validateDesktopAppUrl('https://169.254.169.254/latest/meta-data').ok, false)
  assert.equal(policy.validateDesktopAppUrl('').ok, false)

  // Localhost allowed ONLY with explicit allowLocalhost opt-in
  const devLocal = policy.validateDesktopAppUrl('http://localhost:3000', { allowLocalhost: true })
  assert.equal(devLocal.ok, true)
  assert.equal(devLocal.origin, 'http://localhost:3000')
  assert.equal(policy.validateDesktopAppUrl('http://example.com', { allowLocalhost: true }).ok, false)
})

test('Main-window navigation allowlist permits official production origin and trusted Firebase Auth hosts only', () => {
  assert.equal(policy.isAllowedMainNavigation('https://business-manager-mvp-build.vercel.app/', OFFICIAL_PRODUCTION_ORIGIN), true)
  assert.equal(policy.isAllowedMainNavigation('https://business-manager-mvp-build.vercel.app/api/documents/delete', OFFICIAL_PRODUCTION_ORIGIN), true)
  assert.equal(policy.isAllowedMainNavigation('https://independenceviewloft.firebaseapp.com/__/auth/handler', OFFICIAL_PRODUCTION_ORIGIN), true)
  assert.equal(policy.isAllowedMainNavigation('https://accounts.google.com/o/oauth2/v2/auth', OFFICIAL_PRODUCTION_ORIGIN), true)

  // External websites (including other vercel.app subdomains) are blocked from in-app navigation so they open in default browser
  assert.equal(policy.isAllowedMainNavigation('https://other-app.vercel.app/', OFFICIAL_PRODUCTION_ORIGIN), false)
  assert.equal(policy.isAllowedMainNavigation('https://evil.example.com/', OFFICIAL_PRODUCTION_ORIGIN), false)
  assert.equal(policy.isAllowedMainNavigation('http://business-manager-mvp-build.vercel.app/', OFFICIAL_PRODUCTION_ORIGIN), false)
  assert.equal(policy.isAllowedMainNavigation('javascript:alert(1)', OFFICIAL_PRODUCTION_ORIGIN), false)
  assert.equal(policy.isAllowedMainNavigation('file:///C:/Windows/win.ini', OFFICIAL_PRODUCTION_ORIGIN), false)
})

test('External URL guard permits only HTTPS and mailto links', () => {
  assert.equal(policy.isSafeExternalUrl('https://independenceviewloft.com'), true)
  assert.equal(policy.isSafeExternalUrl('mailto:info@independenceviewloft.com'), true)

  assert.equal(policy.isSafeExternalUrl('http://example.com'), false)
  assert.equal(policy.isSafeExternalUrl('file:///C:/Windows/system32/cmd.exe'), false)
  assert.equal(policy.isSafeExternalUrl('javascript:alert(1)'), false)
  assert.equal(policy.isSafeExternalUrl('ms-msdt:/id'), false)
  assert.equal(policy.isSafeExternalUrl('https://169.254.169.254/'), false)
})

test('Download filename sanitizer preserves document PDF names and strips path traversal or invalid Windows characters', () => {
  assert.equal(policy.sanitizeDownloadFilename('INV-0001.pdf'), 'INV-0001.pdf')
  assert.equal(policy.sanitizeDownloadFilename('../../evil/RCP-0004.pdf'), 'RCP-0004.pdf')
  assert.equal(policy.sanitizeDownloadFilename('QTN:001*?.pdf'), 'QTN_001__.pdf')
  assert.equal(policy.sanitizeDownloadFilename('...'), 'document.pdf')
  assert.equal(policy.sanitizeDownloadFilename(''), 'document.pdf')
})

test('Electron desktop bundle uses official production URL, excludes server secrets, and ships hardened webPreferences', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
  const desktopConfig = JSON.parse(fs.readFileSync(path.join(root, 'electron', 'desktop-config.json'), 'utf8')) as {
    appName: string
    defaultAppUrl: string
  }
  const mainSource = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8')
  const builderConfig = fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8')

  assert.equal(desktopConfig.appName, 'Independence View Loft Business Manager')
  assert.equal(desktopConfig.defaultAppUrl, OFFICIAL_PRODUCTION_URL)

  assert.ok(mainSource.includes('nodeIntegration: false'))
  assert.ok(mainSource.includes('contextIsolation: true'))
  assert.ok(mainSource.includes('sandbox: true'))
  assert.ok(mainSource.includes('webSecurity: true'))
  assert.ok(mainSource.includes('allowRunningInsecureContent: false'))
  assert.ok(!mainSource.includes('certificate-error'))
  assert.ok(!mainSource.includes('server-delete-auth'))
  assert.ok(!mainSource.includes('DELETE_DOCUMENT_PASSWORD'))

  assert.ok(builderConfig.includes('productName: Independence View Loft Business Manager'))
  assert.ok(builderConfig.includes('createDesktopShortcut: true'))
  assert.ok(builderConfig.includes('icon: build/icon.ico'))
  assert.ok(builderConfig.includes('!node_modules/**/*'))
  assert.ok(fs.existsSync(path.join(root, 'build', 'icon.ico')))
  assert.ok(fs.existsSync(path.join(root, 'build', 'icon.png')))
  assert.ok(fs.existsSync(path.join(root, 'electron', 'icon.png')))
})
