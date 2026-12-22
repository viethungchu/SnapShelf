// Full-screen "target" window used by the E2E scrolling / window-picker tests.
// It is a separate Electron process so SnapShelf does not treat it as one of its
// own windows when listing capture sources.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

app.setPath('userData', process.env.DEMO_USER_DATA || path.join(os.tmpdir(), 'snapshelf-demo-ud'));
app.commandLine.appendSwitch('no-sandbox');

app.whenReady().then(() => {
  const win = new BrowserWindow({
    x: 0,
    y: 0,
    width: 1440,
    height: 900,
    frame: false,
    resizable: false,
    movable: false,
    backgroundColor: '#f4efe5',
    title: 'Fieldnotes Demo',
    webPreferences: { backgroundThrottling: false },
  });
  win.loadFile(path.join(__dirname, 'demo.html'));
  win.webContents.once('did-finish-load', () => {
    win.show();
    win.focus();
    if (process.env.DEMO_READY_FILE) {
      try {
        fs.writeFileSync(process.env.DEMO_READY_FILE, 'ready');
      } catch {
        // ignore
      }
    }
  });
});

app.on('window-all-closed', () => app.quit());
