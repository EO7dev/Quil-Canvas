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
  globalOwner(rule,item,revision) {
    const records=globalThis.__quilLoaded;
    if(!records)return false;
    for(const [owner,record] of records){
      if(!record.css||record.moduleCss||record.style!==rule.parentStyleSheet?.ownerNode||record.text!==record.style?.textContent)continue;
      if(owner===item.owner&&record.revision===revision&&record.direct)return true;
      if(record.globals?.some(e=>e.owner===item.owner&&e.revision===revision&&e.scope===item.scope&&e.name===item.name))return true;
    }
    return false;
  },
  subscribe({ failed, before, after }) {
    hot.on("vite:error", failed);
    hot.on("vite:ws:disconnect", failed);
    hot.on("vite:beforeUpdate", before);
    hot.on("vite:afterUpdate", after);
  },
};
