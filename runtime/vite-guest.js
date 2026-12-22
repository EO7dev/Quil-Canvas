// Bundled in the preview module only. Keep bundler lifecycle out of the shared guest.
import { createHotContext } from "/@vite/client";
const hot = createHotContext(import.meta.url);
const previewDriver = {
  excluded: "#root,#app,vite-error-overlay",
  failed: () => !!document.querySelector("vite-error-overlay"),
  root: () => document.querySelector("#root,#app") ?? document.body,
  modules: () => globalThis.__quilLoaded,
  styles(file) {
    return [...document.querySelectorAll("style[data-vite-dev-id]")].filter(
      (el) => settings.styles[el.getAttribute("data-vite-dev-id")] === file,
    );
  },
  subscribe({ failed, before, after }) {
    hot.on("vite:error", failed);
    hot.on("vite:ws:disconnect", failed);
    hot.on("vite:beforeUpdate", before);
    hot.on("vite:afterUpdate", after);
  },
};
