'use strict';

const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const { fork } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// Single-instance lock so two copies never open the same SQLite database simultaneously
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;
let serverProc = null;
let serverPort = null;
let isQuitting = false;

const WINDOW_STATE_FILE = () => path.join(app.getPath('userData'), 'window-state.json');

function loadWindowState() {
  try {
    const raw = fs.readFileSync(WINDOW_STATE_FILE(), 'utf8');
    const parsed = JSON.parse(raw);
    if (
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number' &&
      parsed.width >= 900 &&
      parsed.height >= 600
    ) {
      return parsed;
    }
  } catch {
    // use defaults
  }
  return { width: 1366, height: 820, isMaximized: true };
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    fs.writeFileSync(
      WINDOW_STATE_FILE(),
      JSON.stringify({ ...bounds, isMaximized }, null, 2),
      'utf8',
    );
  } catch {
    // ignore non-critical state save errors
  }
}

function resolveResourcePaths() {
  const isPackaged = app.isPackaged;
  const appRoot = isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked') : path.resolve(__dirname, '..');
  const asarRoot = isPackaged ? app.getAppPath() : path.resolve(__dirname, '..');

  const serverScriptCandidates = [
    path.join(appRoot, 'dist-server', 'server.cjs'),
    path.join(asarRoot, 'dist-server', 'server.cjs'),
  ];
  const distCandidates = [
    path.join(appRoot, 'dist'),
    path.join(asarRoot, 'dist'),
  ];

  const serverScript = serverScriptCandidates.find((p) => fs.existsSync(p));
  const distDir = distCandidates.find((p) => fs.existsSync(path.join(p, 'index.html')));

  return { serverScript, distDir };
}

function startEmbeddedServer() {
  return new Promise((resolve, reject) => {
    const { serverScript, distDir } = resolveResourcePaths();
    if (!serverScript || !distDir) {
      reject(new Error('Application bundle files are missing (server.cjs or dist/index.html).'));
      return;
    }

    const userDataDir = app.getPath('userData');
    const clinicDataDir = path.join(userDataDir, 'data');
    fs.mkdirSync(clinicDataDir, { recursive: true });

    let resolved = false;
    let stderrBuf = '';

    // Run bundled server with Electron's built-in Node 22 runtime (supports node:sqlite natively)
    serverProc = fork(serverScript, [], {
      cwd: clinicDataDir,
      silent: true,
      execArgv: ['--no-warnings'],
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ELECTRON_DESKTOP: '1',
        PORT: '0',
        CLINIC_DATA_DIR: clinicDataDir,
        APP_DIST_DIR: distDir,
      },
    });

    const timeout = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        reject(new Error(`Embedded server startup timed out.\n${stderrBuf}`));
      }
    }, 20000);

    serverProc.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      const match = text.match(/READY_PORT=(\d+)/);
      if (match && !resolved) {
        resolved = true;
        clearTimeout(timeout);
        serverPort = Number(match[1]);
        resolve(serverPort);
      }
    });

    serverProc.stderr.on('data', (chunk) => {
      stderrBuf = (stderrBuf + chunk.toString()).slice(-2000);
    });

    serverProc.on('exit', (code) => {
      if (!resolved) {
        resolved = true;
        clearTimeout(timeout);
        reject(new Error(`Embedded server exited early (code ${code}).\n${stderrBuf}`));
      }
    });

    serverProc.on('error', (err) => {
      if (!resolved) {
        resolved = true;
        clearTimeout(timeout);
        reject(err);
      }
    });
  });
}

function stopEmbeddedServer() {
  return new Promise((resolve) => {
    if (!serverProc || serverProc.killed) {
      resolve();
      return;
    }
    const proc = serverProc;
    serverProc = null;

    const forceTimer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // already dead
      }
      resolve();
    }, 3500);

    proc.once('exit', () => {
      clearTimeout(forceTimer);
      resolve();
    });

    try {
      if (proc.connected) {
        proc.send('shutdown');
      } else {
        proc.kill('SIGTERM');
      }
    } catch {
      try {
        proc.kill('SIGTERM');
      } catch {
        clearTimeout(forceTimer);
        resolve();
      }
    }
  });
}

function createWindow(port) {
  const state = loadWindowState();
  const iconCandidate = path.join(__dirname, '..', 'build', 'icon.png');
  const iconPath = fs.existsSync(iconCandidate) ? iconCandidate : undefined;

  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 1100,
    minHeight: 680,
    title: 'DR MAYSAM — Dental Clinic Management System',
    backgroundColor: '#0F2A5C',
    show: false,
    autoHideMenuBar: true,
    icon: iconPath,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
      spellcheck: false,
    },
  });

  if (state.isMaximized) {
    mainWindow.maximize();
  }

  // Open WhatsApp and external URLs safely in the user's default browser / desktop app
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      const isLocal = url.startsWith(`http://127.0.0.1:${port}`);
      if (!isLocal) {
        shell.openExternal(url);
        return { action: 'deny' };
      }
    }
    return { action: 'allow' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`http://127.0.0.1:${port}`)) {
      event.preventDefault();
      if (url.startsWith('https://') || url.startsWith('http://')) {
        shell.openExternal(url);
      }
    }
  });

  // Convenient desktop shortcuts (F11 fullscreen, Ctrl+R reload, Ctrl+Shift+I devtools only in dev)
  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    } else if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
      mainWindow.reload();
    } else if (input.control && input.shift && input.key.toLowerCase() === 'i' && !app.isPackaged) {
      mainWindow.webContents.toggleDevTools();
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on('close', () => {
    saveWindowState(mainWindow);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}/`);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  try {
    const port = await startEmbeddedServer();
    createWindow(port);
  } catch (err) {
    dialog.showErrorBox(
      'DR MAYSAM Dental Clinic — Startup Error',
      `Failed to launch the local clinic database engine.\n\n${err && err.message ? err.message : String(err)}`,
    );
    await stopEmbeddedServer();
    app.quit();
  }
});

app.on('before-quit', async (event) => {
  if (isQuitting) return;
  event.preventDefault();
  isQuitting = true;
  await stopEmbeddedServer();
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
