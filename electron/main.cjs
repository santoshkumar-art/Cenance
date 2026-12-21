const { app, BrowserWindow, Menu, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

let mainWindow = null;
let serverProc = null;

function findOpenPort(preferred = 3421) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => {
      const random = net.createServer();
      random.listen(0, '127.0.0.1', () => {
        const addr = random.address();
        const port = typeof addr === 'object' && addr ? addr.port : preferred;
        random.close(() => resolve(port));
      });
    });
    tester.listen(preferred, '127.0.0.1', () => {
      tester.close(() => resolve(preferred));
    });
  });
}

function waitForServer(url, timeoutMs = 15000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - started >= timeoutMs) {
          reject(new Error('Local server timed out while starting.'));
        } else {
          setTimeout(check, 200);
        }
      });
    };
    check();
  });
}

async function startLocalBackend() {
  const devUrl = process.env.CADENCE_DEV_URL;
  if (devUrl) return devUrl;

  const port = await findOpenPort(3421);
  const serverEntry = path.join(__dirname, '..', 'dist', 'server.js');
  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');

  if (!fs.existsSync(serverEntry)) {
    return `file://${distIndex}`;
  }

  serverProc = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      ELECTRON_RUN_AS_NODE: '1',
      PORT: String(port),
      HOST: '127.0.0.1',
    },
    stdio: 'ignore',
  });

  const url = `http://127.0.0.1:${port}`;
  await waitForServer(`${url}/api/assistant/status`);
  return url;
}

function buildAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Calendar',
          accelerator: 'CmdOrCtrl+1',
          click: () => mainWindow?.loadURL(`${mainWindow.webContents.getURL().split('#')[0]}#/calendar`),
        },
        {
          label: 'Day Clock',
          accelerator: 'CmdOrCtrl+2',
          click: () => mainWindow?.loadURL(`${mainWindow.webContents.getURL().split('#')[0]}#/clock`),
        },
        {
          label: 'Flowchart',
          accelerator: 'CmdOrCtrl+3',
          click: () => mainWindow?.loadURL(`${mainWindow.webContents.getURL().split('#')[0]}#/flowchart`),
        },
        {
          label: 'Tasks',
          accelerator: 'CmdOrCtrl+4',
          click: () => mainWindow?.loadURL(`${mainWindow.webContents.getURL().split('#')[0]}#/tasks`),
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createWindow() {
  const targetUrl = await startLocalBackend();
  const iconPath = path.join(__dirname, '..', 'public', 'cadence-icon.svg');

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 960,
    minHeight: 640,
    title: 'Cadence — Task Planner',
    backgroundColor: '#FAF7F2',
    autoHideMenuBar: false,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  buildAppMenu();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  await mainWindow.loadURL(targetUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function stopBackend() {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
    serverProc = null;
  }
}

app.whenReady().then(() => {
  void createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('before-quit', stopBackend);
app.on('window-all-closed', () => {
  stopBackend();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
