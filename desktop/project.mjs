import { discoverySession } from "../runtime/discovery.mjs";

export function projectController({ win, url, dialog }) {
  const wc = win.webContents;
  const session = discoverySession({
    async chooseFolder() {
      const choice = await dialog.showOpenDialog(win, {
        properties: ["openDirectory"],
      });
      if (!choice.canceled && choice.filePaths.length === 1)
        return choice.filePaths[0];
    },
    changed(id) {
      if (!wc.isDestroyed() && wc.getURL() === url)
        wc.send("project:changed", id);
    },
  });
  return {
    async handle(event, ...args) {
      if (
        event.sender !== wc ||
        event.senderFrame !== wc.mainFrame ||
        event.senderFrame?.url !== url
      )
        return {
          ok: false,
          error: {
            module: "project",
            code: "OUTSIDE_ROOT",
            message: "Unauthorized sender.",
            nextAction: "Open the studio window.",
            retryable: false,
          },
        };
      return session.handle(...args);
    },
    close: session.close,
  };
}
