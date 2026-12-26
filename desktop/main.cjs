const { app, BrowserWindow, dialog, session } = require('electron');
const { spawn } = require('node:child_process');
const { join } = require('node:path');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let window;
  let server;
  let closing = false;
  let output = '';

  app.on('second-instance', () => {
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  function start() {
    const web = app.isPackaged ? join(process.resourcesPath, 'web') : join(__dirname, '..');
    window = new BrowserWindow({
      title: 'AudioNorm', width: 1360, height: 900, minWidth: 840, minHeight: 600,
      backgroundColor: '#f5f4ed', show: false,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    window.once('ready-to-show', () => window.show());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event, url) => {
      if (!url.startsWith('http://127.0.0.1:')) event.preventDefault();
    });
    session.defaultSession.on('will-download', (_event, item) => {
      item.setSaveDialogOptions({ title: 'Enregistrer le rapport AudioNorm', defaultPath: item.getFilename() });
    });

    server = spawn(process.execPath, [join(web, 'server.mjs')], {
      windowsHide: true,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1', AUDIONORM_PORT: '0', AUDIONORM_ASSETS: web,
        AUDIONORM_PARENT_PID: String(process.pid),
      },
    });
    server.stdout.setEncoding('utf8');
    server.stdout.on('data', (chunk) => {
      output += chunk;
      const match = output.match(/AudioNorm · (http:\/\/127\.0\.0\.1:\d+\/)/);
      if (match) {
        window.loadURL(match[1]);
        output = '';
      }
    });
    let errorOutput = '';
    server.stderr.setEncoding('utf8');
    server.stderr.on('data', (chunk) => { errorOutput += chunk; });
    server.on('error', (error) => dialog.showErrorBox('AudioNorm ne peut pas démarrer', error.message));
    server.on('exit', (code) => {
      if (!closing) dialog.showErrorBox('Service local interrompu', errorOutput || `Le service s’est arrêté (code ${code}). Rouvre AudioNorm.`);
    });
  }

  app.whenReady().then(start);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    closing = true;
    server?.kill();
  });
}
