import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const policy = require('../electron/url-policy.cjs') as {
  validateDesktopAppUrl: (rawUrl: unknown, options?: { allowLocalhost?: boolean }) => { ok: boolean; url?: string; origin?: string; error?: string }
  isAllowedMainNavigation: (targetUrl: string, appOrigin: string, options?: { allowLocalhost?: boolean }) => boolean
  isSafeExternalUrl: (rawUrl: string) => boolean
  sanitizeDownloadFilename: (rawName: string, fallback?: string) => string
}

test('Desktop URL validator enforces HTTPS in production and blocks unsafe schemes or hosts', () => {
  const valid = policy.validateDesktopAppUrl('https://manager.independenceviewloft.com/dashboard#section')
  assert.equal(valid.ok, true)
  assert.equal(valid.origin, 'https://manager.independenceviewloft.com')
  assert.equal(valid.url, 'https://manager.independenceviewloft.com/dashboard')

  assert.equal(policy.validateDesktopAppUrl('http://manager.independenceviewloft.com').ok, false)
  assert.equal(policy.validateDesktopAppUrl('http://localhost:3000').ok, false)
  assert.equal(policy.validateDesktopAppUrl('file:///etc/passwd').ok, false)
  assert.equal(policy.validateDesktopAppUrl('javascript:alert(1)').ok, false)
  assert.equal(policy.validateDesktopAppUrl('https://user:pass@manager.independenceviewloft.com').ok, false)
  assert.equal(policy.validateDesktopAppUrl('https://169.254.169.254/latest/meta-data').ok, false)
  assert.equal(policy.validateDesktopAppUrl('').ok, false)

  // Localhost allowed ONLY with explicit allowLocalhost opt-in
  const devLocal = policy.validateDesktopAppUrl('http://localhost:3000', { allowLocalhost: true })
  assert.equal(devLocal.ok, true)
  assert.equal(devLocal.origin, 'http://localhost:3000')
  assert.equal(policy.validateDesktopAppUrl('http://example.com', { allowLocalhost: true }).ok, false)
})

test('Main-window navigation allowlist permits only configured app origin and trusted Firebase Auth hosts', () => {
  const origin = 'https://manager.independenceviewloft.com'

  assert.equal(policy.isAllowedMainNavigation('https://manager.independenceviewloft.com/', origin), true)
  assert.equal(policy.isAllowedMainNavigation('https://manager.independenceviewloft.com/api/documents/delete', origin), true)
  assert.equal(policy.isAllowedMainNavigation('https://independenceviewloft.firebaseapp.com/__/auth/handler', origin), true)
  assert.equal(policy.isAllowedMainNavigation('https://accounts.google.com/o/oauth2/v2/auth', origin), true)

  assert.equal(policy.isAllowedMainNavigation('https://evil.example.com/', origin), false)
  assert.equal(policy.isAllowedMainNavigation('http://manager.independenceviewloft.com/', origin), false)
  assert.equal(policy.isAllowedMainNavigation('javascript:alert(1)', origin), false)
  assert.equal(policy.isAllowedMainNavigation('file:///C:/Windows/win.ini', origin), false)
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

test('Electron desktop bundle configuration excludes server secrets and ships hardened webPreferences', () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
  const mainSource = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8')
  const builderConfig = fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8')

  assert.ok(mainSource.includes('nodeIntegration: false'))
  assert.ok(mainSource.includes('contextIsolation: true'))
  assert.ok(mainSource.includes('sandbox: true'))
  assert.ok(mainSource.includes('webSecurity: true'))
  assert.ok(mainSource.includes('allowRunningInsecureContent: false'))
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
