const previewDriver = {
  excluded: "#__next,nextjs-portal",
  root: () => document.querySelector("#__next") ?? document.body,
  failed: () => !!document.querySelector("#__next_error__"),
  modules: () => records,
  styles: () => [],
  subscribe({ before }) {
    if (module.hot) module.hot.dispose(before);
  },
};
const records = new Map(settings.records);
