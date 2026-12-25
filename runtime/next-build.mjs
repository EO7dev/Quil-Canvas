// Webpack's public compiler lifecycle is the mirror-to-build barrier.
// Only used in the disposable Next directory. No private Next hooks.
export function nextBuildBarrier() {
  let generation = 0;
  const active = new Map();
  let pending = [];
  return {
    plugin: {
      apply(compiler) {
        const state = { started: -1, completed: -1, error: false, files: new Set() };
        active.set(compiler, state);
        compiler.hooks.thisCompilation.tap("QuilPreviewRevision", () => {
          state.started = generation;
        });
        compiler.hooks.done.tap("QuilPreviewRevision", stats => {
          state.completed = state.started;
          state.error = stats.hasErrors();
          state.files = new Set(stats.compilation.fileDependencies);
        });
        compiler.hooks.failed.tap("QuilPreviewRevision", () => {
          state.completed = state.started;
          state.error = true;
        });
      },
    },
    changed(paths) {
      generation++;
      pending = [...active].filter(([compiler, state]) => compiler.watching &&
        (pending.some(([c]) => c === compiler) || paths.some(path => state.files.has(path))));
      // A document request can arrive before Watchpack sees the writes.
      // Explicitly invalidate the affected running compiler(s).
      for (const [compiler] of pending) compiler.watching.invalidate();
    },
    async ready() {
      const deadline = Date.now() + 15000;
      while (pending.some(([, state]) => state.completed !== generation)) {
        if (Date.now() >= deadline) throw Error("NEXT_BUILD_TIMEOUT");
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      if (pending.some(([, state]) => state.error)) throw Error("NEXT_BUILD_FAILED");
      pending = [];
    },
  };
}
