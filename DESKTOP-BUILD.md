# Independence View Loft Business Manager — Windows Desktop Build Guide

## Architecture & Security Overview

The Windows desktop application packages **Independence View Loft Business Manager** using **Electron** as a dedicated native desktop window connecting directly to your deployed HTTPS web application.

- **Exact UI & Features Preserved:** Opens the exact same Business Manager interface, branding, PDF generation, financial calculations, administrator sign-in, and real-time Cloud Firestore synchronization.
- **No Secrets Inside the `.exe`:** Next.js server routes (such as permanent document deletion password verification) stay on your HTTPS server. No deletion passwords, `.env` secrets, or Firebase Admin credentials are ever bundled into the installer.
- **Internet Connection Required:** Because authentication, Cloud Firestore synchronization, and server-side document deletion operate over encrypted HTTPS, an active internet connection is required when using the desktop application.
- **Configurable HTTPS URL:** The default HTTPS address is set in `electron/desktop-config.json` and can also be updated directly inside the installed desktop app via **File → Configure Server URL…** without rebuilding the installer.

## Requirements

- Node.js 20+ and npm
- Windows 10 or Windows 11 (x64) for native executable signing/icon embedding, or Linux x64 for cross-building the NSIS installer

## Build the Windows Installer (`.exe`)

1. Install dependencies:
   ```bash
   npm install
   ```

2. *(Optional)* Point the installer at your live production HTTPS domain before building:
   - **Windows PowerShell:**
     ```powershell
     $env:DESKTOP_APP_URL="https://your-deployed-business-manager-domain.com"
     npm run desktop:build:win
     ```
   - **Linux / macOS:**
     ```bash
     DESKTOP_APP_URL="https://your-deployed-business-manager-domain.com" npm run desktop:build:win
     ```
   *(If cross-building on Linux without Wine, pass `-c.win.signAndEditExecutable=false` to `electron-builder`.)*

3. Locate the Windows installer output:
   ```text
   dist-desktop/Independence-View-Loft-Business-Manager-Setup-1.0.0.exe
   ```

## Local Desktop Testing (Development)

1. Start the Next.js server in one terminal:
   ```bash
   npm run dev
   ```
2. Launch the desktop window against your local server in a second terminal:
   ```bash
   npm run desktop:dev
   ```

## Regenerating the Desktop Icon

The Windows desktop icon (`build/icon.ico` and `build/icon.png` / `electron/icon.png`) is generated directly from `public/company-logo.jpg` while preserving its exact proportions and branding.
