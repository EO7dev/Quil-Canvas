const { contextBridge, ipcRenderer } = require("electron");
if (process.isMainFrame)
  contextBridge.exposeInMainWorld("quil", {
    load: () => ipcRenderer.invoke("cards:load"),
    execute: (request) => ipcRenderer.invoke("cards:execute", request),
    history: () => ipcRenderer.invoke("cards:history"),
    verifyAgain: (transaction) =>
      ipcRenderer.invoke("cards:verifyAgain", transaction),
  });
if (process.isMainFrame)
  contextBridge.exposeInMainWorld("quilProjects", {
    choose: () => ipcRenderer.invoke("project:request", "choose"),
    select: (id, manager) =>
      ipcRenderer.invoke("project:request", "select", id, manager),
    rescan: (id) => ipcRenderer.invoke("project:request", "rescan", id),
    close: () => ipcRenderer.invoke("project:request", "close"),
    listen: (fn) => {
      const notify = (_, id) => fn(id);
      ipcRenderer.on("project:changed", notify);
      return () => ipcRenderer.removeListener("project:changed", notify);
    },
  });
