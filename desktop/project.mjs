import { createRegistry } from "../dist/project.cjs";
const fault = (code, message, nextAction) => ({
  ok: false,
  error: { module: "project", code, message, nextAction, retryable: true },
});
export function projectController({ win, url, dialog }) {
  const registry = createRegistry();
  const wc = win.webContents;
  let busy = false,
    closed = false,
    unsubscribe,
    selected,
    projects = [];
  const invalid = () =>
    fault(
      "INVALID_INPUT",
      "Invalid project request.",
      "Choose an application from the project picker.",
    );
  async function handle(event, ...args) {
    if (
      closed ||
      event.sender !== wc ||
      event.senderFrame !== wc.mainFrame ||
      event.senderFrame?.url !== url
    )
      return fault(
        "OUTSIDE_ROOT",
        "Unauthorized sender.",
        "Open the studio window.",
      );
    if (busy)
      return fault(
        "BUSY",
        "Project discovery is running.",
        "Wait for discovery to finish.",
      );
    const [action, id, manager] = args;
    busy = true;
    try {
      if (action === "choose" && args.length === 1) {
        const choice = await dialog.showOpenDialog(win, {
          properties: ["openDirectory"],
        });
        if (closed || choice.canceled || choice.filePaths.length !== 1)
          return fault(
            "CANCELLED",
            "No folder selected.",
            "Choose a folder when ready.",
          );
        const grant = await registry.grant(choice.filePaths[0]);
        if (!grant.ok) return grant;
        const result = await registry.port.discover(grant.value);
        if (!result.ok) return result;
        unsubscribe?.();
        unsubscribe = undefined;
        selected = undefined;
        for (const old of projects) {
          const done = await registry.port.close(old.id);
          if (!done.ok) return done;
        }
        projects = result.value;
        return result;
      }
      if (action === "close" && args.length === 1) {
        unsubscribe?.();
        unsubscribe = undefined;
        projects = [];
        selected = undefined;
        return await registry.shutdown();
      }
      if (!projects.some((p) => p.id === id)) return invalid();
      if (
        action === "select" &&
        args.length === 3 &&
        (manager === undefined || ["npm", "pnpm", "yarn"].includes(manager))
      ) {
        const result = await registry.port.selectWorkspace(id, manager);
        if (!result.ok) return result;
        unsubscribe?.();
        const watched = await registry.port.watch(id, () => {
          if (!closed && !wc.isDestroyed() && wc.getURL() === url)
            wc.send("project:changed", id);
        });
        if (!watched.ok) return watched;
        unsubscribe = watched.value;
        selected = id;
        return result;
      }
      if (action === "rescan" && args.length === 2 && id === selected)
        return await registry.port.rescan(id);
      return invalid();
    } catch {
      return fault(
        "INTERNAL",
        "Project discovery failed.",
        "Reopen the folder or restart Quil.",
      );
    } finally {
      busy = false;
      if (closed) await registry.shutdown();
    }
  }
  return {
    handle,
    async close() {
      closed = true;
      unsubscribe?.();
      return registry.shutdown();
    },
  };
}
