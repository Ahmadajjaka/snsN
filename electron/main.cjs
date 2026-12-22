const { app, BrowserWindow, dialog } = require('electron');
const net = require('node:net');
const path = require('node:path');

let mainWindow;

function reservePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 3210;
      probe.close(() => resolve(port));
    });
  });
}

async function waitForServer(url) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url + '/api/health');
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 350));
  }
  throw new Error('تعذر تشغيل خادم العيادة المحلي. أعد تشغيل التطبيق أو تواصل مع الدعم.');
}

async function createWindow() {
  const port = await reservePort();

  // Keep clinic data and backups outside the installed application directory.
  const dataHome = path.join(app.getPath('userData'), 'DR-MAYSAM');
  require('node:fs').mkdirSync(dataHome, { recursive: true });
  process.chdir(dataHome);

  process.env.NODE_ENV = 'production';
  process.env.DESKTOP_MODE = '1';
  process.env.PORT = String(port);
  process.env.APP_DIST_DIR = path.join(app.getAppPath(), 'dist');

  // Starts the existing Express + SQLite backend inside the desktop app.
  require(path.join(app.getAppPath(), 'build', 'server.cjs'));

  await waitForServer('http://127.0.0.1:' + port);

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f7f8fa',
    title: 'DR MAYSAM — Dental Clinic',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  await mainWindow.loadURL('http://127.0.0.1:' + port);
}

app.whenReady().then(createWindow).catch(async error => {
  dialog.showErrorBox('DR MAYSAM', error && error.message ? error.message : String(error));
  app.quit();
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  const server = globalThis.__DR_MAYSAM_HTTP_SERVER__;
  if (server && server.listening) server.close();
});
