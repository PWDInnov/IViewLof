'use strict'

const { contextBridge, ipcRenderer } = require('electron')

// Expose desktop recovery/configuration IPC strictly on the local bundled status page.
// Remote web pages receive no Node.js or privileged Electron IPC APIs.
if (typeof window !== 'undefined' && window.location && window.location.protocol === 'file:') {
  contextBridge.exposeInMainWorld('ivlDesktopStatus', Object.freeze({
    getState: () => ipcRenderer.invoke('ivl-status:get-state'),
    retry: () => ipcRenderer.invoke('ivl-status:retry'),
    saveUrl: (nextUrl) => ipcRenderer.invoke('ivl-status:save-url', String(nextUrl ?? '')),
    resetUrl: () => ipcRenderer.invoke('ivl-status:reset-url'),
  }))
}
