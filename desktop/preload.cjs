const { contextBridge, ipcRenderer } = require("electron");
if (process.isMainFrame)
  contextBridge.exposeInMainWorld("quil", {
    load: () => ipcRenderer.invoke("cards:load"),
    save: (before, after) => ipcRenderer.invoke("cards:save", before, after),
  });
