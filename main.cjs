const { app, BrowserWindow, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// Detect portable mode: check if portable.flag exists next to the exe.
// If yes → store data beside the exe (USB portable, data travels with drive).
// If no → store data in AppData (normal installed version).
const exeDir = path.dirname(app.getPath('exe'));
const portableFlag = path.join(exeDir, 'portable.flag');
const isPortable = fs.existsSync(portableFlag);

if (isPortable) {
  const portableDataPath = path.join(exeDir, 'ERP-Data');
  app.setPath('userData', portableDataPath);
} else {
  app.setPath('userData', path.join(app.getPath('appData'), 'ERP Application'));
}

// Disable hardware acceleration to prevent GPU compositor stalls.
// Previously VizDisplayCompositor was disabled which caused the inverse problem.
// Disabling HW acceleration uses CPU-based software rendering which is reliable.
app.disableHardwareAcceleration();

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'Shop ERP',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
      partition: 'persist:shoperp',
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  if (process.env.NODE_ENV === 'development' || process.argv.includes('--dev')) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, 'dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.maximize();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC handler: renderer asks main process to force-repaint the window.
// webContents.invalidate() tells Chromium's compositor to schedule a full
// repaint on the next frame — the reliable fix for post-delete visual stalls.
ipcMain.on('force-repaint', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.invalidate();
  }
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
