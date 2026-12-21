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
      offscreen:
        process.env.QUIL_BENCH === "1" || process.env.QUIL_OFFSCREEN === "1",
    },
  }).loadURL("about:blank");
});
