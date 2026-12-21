const { app, BrowserWindow } = require("electron");
app.whenReady().then(() => {
  new BrowserWindow({
    show: false,
    width: 1280,
    height: 800,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  }).loadURL("about:blank");
});
