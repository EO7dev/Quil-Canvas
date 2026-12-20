const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
app
  .whenReady()
  .then(async () => {
    const { store } = await import("./store.mjs");
    const file = store(path.resolve(__dirname, "../example/cards.css"));
    const url = pathToFileURL(
      path.resolve(__dirname, "../dist/index.html"),
    ).href;
    const win = new BrowserWindow({
      width: 1140,
      height: 760,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    const wc = win.webContents;
    wc.on("will-navigate", (e) => e.preventDefault());
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    wc.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    for (const action of ["load", "save"]) {
      ipcMain.handle("cards:" + action, (event, ...args) => {
        if (
          event.sender !== wc ||
          event.senderFrame !== wc.mainFrame ||
          event.senderFrame.url !== url
        )
          throw Error("Unexpected sender");
        return file[action](...args);
      });
    }
    await win.loadURL(url);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
app.on("window-all-closed", () => app.quit());
