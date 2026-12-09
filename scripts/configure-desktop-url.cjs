'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { validateDesktopAppUrl } = require('../electron/url-policy.cjs')

const configPath = path.resolve(__dirname, '..', 'electron', 'desktop-config.json')
const override = (process.env.DESKTOP_APP_URL || '').trim()

if (!override) {
  process.exit(0)
}

const validated = validateDesktopAppUrl(override, { allowLocalhost: false })
if (!validated.ok) {
  console.error(`Invalid DESKTOP_APP_URL: ${validated.error}`)
  process.exit(1)
}

const existing = JSON.parse(fs.readFileSync(configPath, 'utf8'))
existing.defaultAppUrl = validated.url
fs.writeFileSync(configPath, `${JSON.stringify(existing, null, 2)}\n`, 'utf8')
console.log(`Configured desktop defaultAppUrl -> ${validated.url}`)
