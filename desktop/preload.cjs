const { contextBridge, ipcRenderer } = require("electron");
if (process.isMainFrame)
  contextBridge.exposeInMainWorld("quil", {
    load: () => ipcRenderer.invoke("cards:load"),
    execute: (request) => ipcRenderer.invoke("cards:execute", request),
    history: () => ipcRenderer.invoke("cards:history"),
    verifyAgain: (transaction) =>
      ipcRenderer.invoke("cards:verifyAgain", transaction),
  });
