# Cadence Desktop (Windows & Linux)

Cadence ships with full cross-platform desktop packaging powered by Electron (`electron/main.cjs` + `electron-builder.yml`) as well as an installable web app manifest (`public/manifest.json`).

## Option 1: Native Desktop Installer (Windows `.exe` & Linux `.AppImage` / `.deb`)

1. Install dependencies once:
   ```bash
   npm install
   npm install -D electron electron-builder
   ```
2. Build the production web + local API bundle:
   ```bash
   npm run build
   ```
3. Run Cadence in a native desktop window:
   ```bash
   npm run desktop:dev
   ```
4. Build distributable desktop packages (output goes into `release/`):
   - **Windows** (`.exe` NSIS installer + portable executable):
     ```bash
     npm run desktop:build:win
     ```
   - **Linux** (`.AppImage` + `.deb`):
     ```bash
     npm run desktop:build:linux
     ```

### Keyboard Shortcuts in Desktop Mode
- `Ctrl + 1` — Calendar
- `Ctrl + 2` — Day Clock
- `Ctrl + 3` — Flowchart
- `Ctrl + 4` — Tasks

## Option 2: Instant Install via Browser (No Packaging Needed)

1. Run `npm run build && npm run start:local`.
2. Open `http://localhost:3000` in Chrome, Edge, or Brave on Windows or Linux.
3. Click the **Install Cadence** icon in the address bar to pin it as a standalone desktop window with its own dock/taskbar icon.

## Notes
- Your tasks and flowcharts stay stored locally on your machine.
- To use the built-in Gemini provider inside the desktop app, place `GEMINI_API_KEY=...` in a `.env` file alongside the app, or enter any provider key under **Plugins**.
