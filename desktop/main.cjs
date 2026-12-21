const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
app
  .whenReady()
  .then(async () => {
    const { store } = await import("./store.mjs");
    const { layoutCheck } = await import("./layout.mjs");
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
    const file = store(path.resolve(__dirname, "../example/cards.css"), {
      dependencies: [
        "../example/base.css",
        "../example/cards.tsx",
        "../dist/index.html",
      ].map((name) => path.resolve(__dirname, name)),
      preflight: async (before, next) => layoutCheck(wc, next, false),
      verify: async (after) => layoutCheck(wc, after, true),
    });
    for (const action of ["load", "history", "execute", "verifyAgain"]) {
      ipcMain.handle("cards:" + action, (event, ...args) => {
        if (
          event.sender !== wc ||
          event.senderFrame !== wc.mainFrame ||
          event.senderFrame.url !== url
        )
          throw Error("Unexpected sender");
        if (action === "execute")
          return file
            .execute(...args)
            .catch((error) => ({ state: "rejected", error: error.message }));
        return file[action](...args);
      });
    }
    const { projectController } = await import("./project.mjs");
    const projects = projectController({ win, url, dialog });
    ipcMain.handle("project:request", projects.handle);
    wc.once("destroyed", () => {
      ipcMain.removeHandler("project:request");
      projects
        .close()
        .then((result) => {
          if (!result.ok) console.error(result.error.message);
        })
        .catch(console.error);
    });
    await win.loadURL(url);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
app.on("window-all-closed", () => app.quit());
