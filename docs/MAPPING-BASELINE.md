# Mapping regression baseline

[Phase 0](https://github.com/EO7dev/Quil-Canvas/issues/12) characterizes the read-only engine from [8225b41](https://github.com/EO7dev/Quil-Canvas/tree/8225b417503b2a67798c1cc8205e691956049685). This is a set of controlled experiments. The three scope options are future product work.

## Run locally

Use Node 24 and the committed lockfile. The recorded run used Linux x64, Node 24.24.0, Electron 45.8.2 with Chromium 156.0.8078.159, Playwright Core 1.66.1, React 19.3.1, Vite 8.4.4, Babel parser 7.29.21 and esbuild 0.28.2.

```sh
npm ci
npm run build
npm test
HEADLESS=1 npm run check:scope
HEADLESS=1 QUIL_TEST_ELECTRON=1 npm run check:mapping
HEADLESS=1 npm run check:desktop
```

On a desktop with a display, omit HEADLESS. The new fixture uses the pinned Electron browser. Existing mapping tests keep their standalone Chromium path by default. Set QUIL_TEST_ELECTRON=1 to run the same assertions in Electron.

## Independent expectations

[The manifest](../tests/scope-manifest.mjs) fixes the exact original file, UTF-16 start and exclusive end, expected substring, breakpoints and route membership. Review the code and fixture by hand before changing those values. LF endings keep spans stable. [The runner](../tests/scope.mjs) compares every fixture file before and after inspection and fails on unexpected console errors, exceptions or failed requests.

[The fixture](../tests/fixtures/scope) renders three product Cards on Billing, two on Reports, and an unrelated same-named Card from another module on each page. For each control the runner starts from a fresh temporary copy, changes the specified CSS **before** launching Vite, and measures the result with instrumentation disabled. These changes never pass through a Quil editor or writer.

| Intended scope | CSS control | Exact IDs changing from 320px to 336px | Limitation under v0.1 |
|---|---|---|---|
| This instance only | Set the first caller’s local variable | b1 | The mapper cannot yet trace the variable. A single call inside a loop would also need a stable record association. |
| Entire page | Set the Billing root variable | b1, b2, b3 | Billing is a page template. Both /billing/42 and /billing/99 share it. An isolated URL or DOM count cannot establish page ownership. |
| Global component | Change the product rule’s final fallback | b1, b2, b3, r1, r2 | A shared read cannot authorize a global edit. An unrelated Card keeps its own rule. |

The extra override run preserves b3 at 300px. A real page operation intended to change every card must report this exclusion and withhold incomplete strategies. A separate hidden mount participates in the text scope check. Instrumentation on/off comparisons cover coordinates, size, text, button state and remount behavior. The engine has no history or mutation port here.

Three negative controls must be caught. Changing b2 instead of b1 keeps the same count. Moving the Billing variable to every main element leaks into Reports. Substituting the other 302px rule gives identical pixels but the wrong source span.

## Observed behavior and follow-up

| Classification | Evidence | Required follow-up |
|---|---|---|
| Correct resolution | Width is 302px at 600, 767, 768 and 900px. The value span changes at 768px. A remount rejects the old observation. | Retain the exact owner assertions. |
| Fixed refusal | An unrelated generated stylesheet or CSS Module used to block the probe width. The suite now requires its exact source span. | [#13](https://github.com/EO7dev/Quil-Canvas/issues/13) recovers the correct owner while refusing genuinely competing opaque rules. |
| Unsupported or unknown | An inherited alias remains 12px despite a 28px local variable and inactive 42px fallback. Composed styles come from two classes. A rewritten JSX module has no proven original location. | [#14](https://github.com/EO7dev/Quil-Canvas/issues/14) and [#15](https://github.com/EO7dev/Quil-Canvas/issues/15) must verify provenance before exposing a choice. |
| Unsafe if used as edit permission | The same layout literal resolves as one mounted target independently on three URLs. The binding discloses unknown routes. This is insufficient evidence of local isolation. | [#17](https://github.com/EO7dev/Quil-Canvas/issues/17) must detect shared definitions. [#19](https://github.com/EO7dev/Quil-Canvas/issues/19) and [#20](https://github.com/EO7dev/Quil-Canvas/issues/20) must enforce distinct permissions. |
| Correct refusal | Duplicate callers and one site repeated twenty times require explicit shared inspection. Page and global requests fail under the current two-scope contract. | Keep rejecting unauthorized and ambiguous requests when the contract evolves. |

A passing characterization test means the recorded behavior was reproduced. When a linked issue lands, replace its old characterization with the stronger exact assertion in the same change. Do not allow either outcome indefinitely. This baseline does not establish editing support or cross-platform compatibility.
