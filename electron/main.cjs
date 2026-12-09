'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  screen,
  session,
  shell,
} = require('electron')
const desktopConfig = require('./desktop-config.json')
const {
  isAllowedMainNavigation,
  isSafeExternalUrl,
  sanitizeDownloadFilename,
  validateDesktopAppUrl,
} = require('./url-policy.cjs')

const APP_NAME = desktopConfig.appName || 'Independence View Loft Business Manager'
const APP_ID = 'com.independenceviewloft.businessmanager'
const PARTITION_NAME = 'persist:ivl-business-manager'
const STATUS_PAGE_PATH = path.join(__dirname, 'status.html')
const STATUS_PAGE_URL = pathToFileURL(STATUS_PAGE_PATH).href
const ICON_PATH = path.join(__dirname, 'icon.png')

const ALLOW_LOCALHOST =
  process.argv.includes('--dev') || process.env.ELECTRON_ALLOW_LOCALHOST === '1'
const ENABLE_DEVTOOLS = process.argv.includes('--dev')

let mainWindow = null
let activeAppUrl = ''
let activeAppOrigin = ''
let statusState = {
  title: 'Unable to connect to Business Manager',
  detail: 'An active internet connection is required to access your business records securely over HTTPS.',
  appUrl: '',
  openConfig: false,
}

app.setName(APP_NAME)
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID)
}

function getServerConfigPath() {
  return path.join(app.getPath('userData'), 'server-config.json')
}

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json')
}

function readSavedAppUrl() {
  try {
    const raw = fs.readFileSync(getServerConfigPath(), 'utf8')
    const parsed = JSON.parse(raw)
    if (typeof parsed?.appUrl === 'string' && parsed.appUrl.trim()) {
      return parsed.appUrl.trim()
    }
  } catch {
    // No saved override yet
  }
  return ''
}

function writeSavedAppUrl(url) {
  const filePath = getServerConfigPath()
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, JSON.stringify({ appUrl: url }, null, 2), 'utf8')
}

function clearSavedAppUrl() {
  try {
    fs.unlinkSync(getServerConfigPath())
  } catch {
    // File already absent
  }
}

function resolveInitialAppUrl() {
  const candidates = [
    process.env.IVL_APP_URL,
    readSavedAppUrl(),
    desktopConfig.defaultAppUrl,
  ]
  for (const candidate of candidates) {
    if (!candidate) continue
    const validated = validateDesktopAppUrl(candidate, { allowLocalhost: ALLOW_LOCALHOST })
    if (validated.ok) return validated
  }
  return { ok: false, url: '', origin: '' }
}

function loadWindowBounds() {
  const fallback = { width: 1366, height: 860, isMaximized: false }
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8')
    const saved = JSON.parse(raw)
    const width = Number.isFinite(saved.width) ? Math.max(1024, Math.min(3840, Math.round(saved.width))) : fallback.width
    const height = Number.isFinite(saved.height) ? Math.max(680, Math.min(2160, Math.round(saved.height))) : fallback.height
    const isMaximized = Boolean(saved.isMaximized)

    if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      const visible = screen.getAllDisplays().some(display => {
        const area = display.workArea
        return (
          saved.x >= area.x - 100 &&
          saved.x < area.x + area.width - 100 &&
          saved.y >= area.y - 40 &&
          saved.y < area.y + area.height - 100
        )
      })
      if (visible) {
        return { width, height, x: Math.round(saved.x), y: Math.round(saved.y), isMaximized }
      }
    }
    return { width, height, isMaximized }
  } catch {
    return fallback
  }
}

function saveWindowBounds(win) {
  if (!win || win.isDestroyed()) return
  try {
    const isMaximized = win.isMaximized()
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds()
    const payload = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized,
    }
    const filePath = getWindowStatePath()
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8')
  } catch {
    // Non-fatal persistence skip
  }
}

function showStatusPage(nextState) {
  statusState = {
    title: nextState.title || 'Unable to connect to Business Manager',
    detail:
      nextState.detail ||
      'An active internet connection is required to sign in and access your business records securely over HTTPS.',
    appUrl: nextState.appUrl ?? activeAppUrl,
    openConfig: Boolean(nextState.openConfig),
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    void mainWindow.loadFile(STATUS_PAGE_PATH)
  }
}

function loadAppUrl(validated) {
  activeAppUrl = validated.url
  activeAppOrigin = validated.origin
  if (mainWindow && !mainWindow.isDestroyed()) {
    void mainWindow.loadURL(activeAppUrl)
  }
}

function isTrustedStatusSender(event) {
  const frameUrl = event?.senderFrame?.url || ''
  return frameUrl === STATUS_PAGE_URL || frameUrl.startsWith(`${STATUS_PAGE_URL}?`)
}

function configureAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Print Document',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.print({ silent: false, printBackground: true })
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Configure Server URL…',
          click: () => {
            showStatusPage({
              title: 'Server Connection Settings',
              detail: 'Configure the deployed HTTPS address for Independence View Loft Business Manager.',
              appUrl: activeAppUrl,
              openConfig: true,
            })
          },
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (!mainWindow || mainWindow.isDestroyed()) return
            const current = mainWindow.webContents.getURL()
            if (current.startsWith('file://') && activeAppUrl) {
              void mainWindow.loadURL(activeAppUrl)
            } else {
              mainWindow.webContents.reload()
            }
          },
        },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: `About ${APP_NAME}`,
          click: () => {
            if (!mainWindow || mainWindow.isDestroyed()) return
            void dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: `About ${APP_NAME}`,
              message: APP_NAME,
              detail: [
                `Version: ${app.getVersion()}`,
                `Connected URL: ${activeAppUrl || 'Not configured'}`,
                '',
                'Secure HTTPS desktop client for Independence View Loft Tours and Shuttle.',
                'An active internet connection is required to sign in and synchronize records.',
              ].join('\n'),
              buttons: ['OK'],
            })
          },
        },
      ],
    },
  ]

  if (ENABLE_DEVTOOLS) {
    template[2].submenu.push({ type: 'separator' }, { role: 'toggleDevTools' })
  }

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function configureSessionHandlers(appSession) {
  // Deny browser hardware permissions (matches web app Permissions-Policy)
  appSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false)
  })

  // Handle PDF downloads (e.g. jsPDF pdf.save) cleanly with a native Save dialog
  appSession.on('will-download', (_event, item) => {
    const safeName = sanitizeDownloadFilename(item.getFilename(), 'document.pdf')
    const defaultPath = path.join(app.getPath('downloads'), safeName)
    item.setSaveDialogOptions({
      title: 'Save Document',
      defaultPath,
      filters: safeName.toLowerCase().endsWith('.pdf')
        ? [{ name: 'PDF Document', extensions: ['pdf'] }]
        : [{ name: 'All Files', extensions: ['*'] }],
    })
  })
}

function createMainWindow() {
  const bounds = loadWindowBounds()
  const appSession = session.fromPartition(PARTITION_NAME)
  configureSessionHandlers(appSession)

  mainWindow = new BrowserWindow({
    title: APP_NAME,
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#f5f6f8',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      partition: PARTITION_NAME,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: ENABLE_DEVTOOLS,
      spellcheck: true,
    },
  })

  if (bounds.isMaximized) {
    mainWindow.maximize()
  }

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show()
    }
  })

  mainWindow.on('page-title-updated', event => {
    event.preventDefault()
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle(APP_NAME)
    }
  })

  mainWindow.on('close', () => {
    saveWindowBounds(mainWindow)
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  // Prevent navigation to unapproved origins
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (targetUrl === STATUS_PAGE_URL) return
    if (!isAllowedMainNavigation(targetUrl, activeAppOrigin, { allowLocalhost: ALLOW_LOCALHOST })) {
      event.preventDefault()
      if (isSafeExternalUrl(targetUrl)) {
        void shell.openExternal(targetUrl)
      }
    }
  })

  // Prevent arbitrary popup windows; open safe external HTTPS/mailto links in OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  // Detect offline / network failures cleanly
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, _errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return // Ignore subframe errors and aborted navigations
    if (validatedURL === STATUS_PAGE_URL) return
    showStatusPage({
      title: 'Unable to connect to Business Manager',
      detail:
        'Check your internet connection and verify that the Business Manager server is online. An active HTTPS internet connection is required to access your records.',
      appUrl: activeAppUrl,
      openConfig: false,
    })
  })

  // Detect 404/5xx on main document so users can verify or update their deployed URL
  mainWindow.webContents.on('did-navigate', (_event, url, httpResponseCode) => {
    if (url.startsWith('file://')) return
    if (httpResponseCode >= 400) {
      showStatusPage({
        title: `Server returned status ${httpResponseCode}`,
        detail:
          'The configured Business Manager web address could not be reached. Confirm that the web application is deployed and verify the HTTPS URL below.',
        appUrl: activeAppUrl,
        openConfig: true,
      })
    }
  })

  const initial = resolveInitialAppUrl()
  if (initial.ok) {
    loadAppUrl(initial)
  } else {
    showStatusPage({
      title: 'Configure Business Manager URL',
      detail: 'Enter the deployed HTTPS URL of your Independence View Loft Business Manager to connect.',
      appUrl: '',
      openConfig: true,
    })
  }
}

// IPC handlers strictly gated to our bundled status page
ipcMain.handle('ivl-status:get-state', event => {
  if (!isTrustedStatusSender(event)) return null
  return { ...statusState }
})

ipcMain.handle('ivl-status:retry', event => {
  if (!isTrustedStatusSender(event)) return { ok: false }
  const validated = validateDesktopAppUrl(activeAppUrl || desktopConfig.defaultAppUrl, {
    allowLocalhost: ALLOW_LOCALHOST,
  })
  if (validated.ok) {
    loadAppUrl(validated)
    return { ok: true }
  }
  return { ok: false, error: validated.error }
})

ipcMain.handle('ivl-status:save-url', (event, rawUrl) => {
  if (!isTrustedStatusSender(event)) return { ok: false, error: 'Unauthorized request.' }
  const validated = validateDesktopAppUrl(rawUrl, { allowLocalhost: ALLOW_LOCALHOST })
  if (!validated.ok) {
    return { ok: false, error: validated.error }
  }
  try {
    writeSavedAppUrl(validated.url)
  } catch {
    return { ok: false, error: 'Could not save server configuration.' }
  }
  loadAppUrl(validated)
  return { ok: true, appUrl: validated.url }
})

ipcMain.handle('ivl-status:reset-url', event => {
  if (!isTrustedStatusSender(event)) return { ok: false }
  clearSavedAppUrl()
  const validated = validateDesktopAppUrl(desktopConfig.defaultAppUrl, {
    allowLocalhost: ALLOW_LOCALHOST,
  })
  if (validated.ok) {
    activeAppUrl = validated.url
    activeAppOrigin = validated.origin
    statusState.appUrl = validated.url
    return { ok: true, appUrl: validated.url }
  }
  return { ok: false }
})

const singleInstanceLock = app.requestSingleInstanceLock()
if (!singleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    configureAppMenu()
    createMainWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow()
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
