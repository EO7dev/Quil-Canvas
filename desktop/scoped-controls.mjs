// Only the trusted process retains the command handle and raw source.
export function scopedControls(engine) {
  let active = null;
  return {
    async preview(pixels) {
      const handle = await engine.begin();
      if (!handle) return null;
      active = handle;
      try {
        engine.update(handle, 1, pixels);
        const preview = await engine.preview(handle);
        if (active !== handle) throw Error("STALE_TARGET");
        return { scope: preview.scope, affected: preview.affected };
      } catch (e) {
        if (active === handle) {
          engine.cancel();
          active = null;
        }
        throw e;
      }
    },
    cancel() {
      engine.cancel();
      active = null;
    },
    async commit() {
      const handle = active;
      active = null;
      return engine.commit(handle, 1);
    },
  };
}
