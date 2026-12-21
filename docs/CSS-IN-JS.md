# CSS-in-JS width tracing and scoped edits

This is an opt-in engine path for trusted React/Vite projects. The bundled two-card desktop example still uses its original CSS path. The examples below specify exactly what the Linux tests prove.

## Follow a width from the browser back to code

1. Call `createMapper(root, approvedFiles, buildInputs, {react:true, cssInJs:true})` in the trusted host. Add the returned development plugin to the Vite server. Include the relevant build inputs in the approved snapshot.
2. [The source index](../src/engine/runtime/css-in-js.ts) resolves the lexical default import and installed package at the importing file. It accepts a named constant created with `styled.article`. Emotion 11.14.1 uses an object. Styled-components 6.7.0 uses a tagged template. Each can have one width per supported minimum viewport width. Unsupported definitions have their own failure reason.
3. Attach the mapper, select the element and call `session.cssInJsWidth(observation)`. [Inspection](../src/engine/inspection/browser.ts) collects the matched width rules, active conditions, sheet identities, order, cache markers and current consumers. [Mapping](../src/engine/mapping/css-in-js.ts) checks them against the original declaration and checks the selection again before returning a read-only trace. Offsets are UTF-16, end exclusive.
4. A single-use module constant containing a pixel string can supply a whole width. A direct projection such as `p => p.$size` can be followed through a single committed React call with a unique literal ID. [Caller tracing](../src/engine/mapping/callers.ts) checks the parameter, single use, attribute and exact literal. The host never invokes the expression. Caller evidence cannot authorize a global definition change.
5. [The desktop resolver](../desktop/component.mjs) additionally requires an independent, revision-bound inventory and exact source slots. The selected route's mounted consumers must match the approved component inventory. A clean production render must confirm each available scope before the prompt. [The coordinator](../desktop/scoped.mjs) requires a new decision, rechecks before saving and verifies the saved file. Reopen with fresh evidence after the revision changes.

## Supported edit fixture

[The fixture](../tests/css-in-js.mjs) uses a literal caller prop, a page constant and the component's nested CSS fallback `var(--local, var(--page, 320px))`. The first two slots start at `initial`. An active override blocks use of the fallback as the width owner, even if it also renders as 320px. A private token and a direct projection are separate read-only tracing cases.

| Adapter | Exact static owner | Instance | Page | Component |
|---|---|---|---|---|
| Emotion | main.jsx [220,225) | b1 | b1, b2, b3 | b1, b2, b3, r1, r2 |
| styled-components | main.jsx [214,219) | b1 | b1, b2, b3 | b1, b2, b3, r1, r2 |

For each library the static owner, single-use token and projected caller were located in 3/3 checks. Each library passed 3/3 scope cases. The fixture replaces exactly one original range. Width changes from 320px to 336px at 768, 900 and 1023px. At 767, 1024 and 1280px the original dimensions must remain. Both routes include a protected control. The harness compares all item IDs, text, positions and dimensions, including unaffected siblings.

[The build harness](../tests/injected-build.mjs) uses a separate Node process for the known fixture's server render and Vite for production client assets. It checks for leaked instrumentation, hydrates the original node, clicks it and checks the count across viewport changes. Every candidate, save, undo and redo gets a clean render. This verifies interaction after hydration. It does not establish preservation of arbitrary unsaved app state across a live HMR session.

## Refusals and recovery

| Evidence | Required behavior |
|---|---|
| Unknown package version, compiler, import alias, unsupported syntax or runtime theme callback | Leave that operation read-only. Inspect the original property and use supported syntax or a tested compiler. |
| Equal values from distinct definitions, deduplication, reused classes, cache mismatch, duplicated rules, competing sizing, ambiguous consumers | Require independent ownership. Reinspect after resolving the conflict. A shared selector alone grants nothing. |
| Changed stylesheet order or identity, remount, debugger loss, source change or hot replacement | Drop the old observation. Reconnect or reopen and collect fresh evidence. Same-byte hot replacement also expires approval. |
| No page slot, incomplete inventory, missing confirmation, cancellation or stale approval | Disable unavailable choices or stop before saving. A cancellation creates no history. |
| Hydration mismatch, wrong target or protected geometry change | Reject unsafe candidates. A persisted receipt with inconsistent output stays saved-unverified. Retry verification against that receipt without a second write. |
| Interrupted write or external edit during undo | Reconcile the journal or report a conflict. Keep external bytes and history intact. |

The source index is conservative. Other host tags, mixed declarations, arbitrary theme math, custom caches, alternate CSS compilers, generated-only transforms and unverified package combinations remain outside this support claim. Cache and version attributes are evidence in a trusted project. They are insufficient as a security boundary for arbitrary application code.

## Reproduce

Validated on Debian 13 Linux x64, Node 24.24.0, Electron 45.8.2, Playwright Core 1.66.1, Vite 8.4.4, React and React DOM 19.3.1. See the [dependency lock](../package-lock.json). Windows, Intel macOS and Apple Silicon macOS are individually unverified.

```sh
npm ci
export HEADLESS=1 QUIL_TEST_ELECTRON=1
npm run build
npm test
npm run check:chromium
npm run check:transforms
npm run check:callers
npm run check:component
npm run check:injected
QUIL_BENCH=1 node --test --test-name-pattern=benchmark tests/css-in-js.mjs
```

The Chromium, transaction and transform suites exercise debugger loss, process interruption and missing maps at their shared engine boundaries. These are separate from the adapter-specific browser tests.

## Independent projects

Place clean checkouts of these revisions under the numbered directories of a common samples folder. Run `QUIL_SAMPLES=/absolute/path/to/samples node --test tests/injected-projects.mjs` with the Electron environment above. The harness checks source hashes, copies only selected files into temporary projects and uses Quil's locked toolchain. No third-party build scripts or Vite configs run.

| Directory | Pinned source | What ran |
|---|---|---|
| 0 | [react-storybook-tailwind](https://github.com/dev-divein/react-storybook-tailwind/tree/1f3c30e1055a186e463d029dc71887d493a51491) | Original library entry point, Card component, prefixed utility class and selectable title. No Storybook or Tailwind v3 compilation. |
| 1 | [Dark-Mode-Toggle](https://github.com/Mister2314/Dark-Mode-Toggle/tree/52d3af8805540c57416b0f123ae4b643cda9d923) | Layout CSS Module and theme stylesheet in a test host. Switching themes changes the computed logo color. |
| 2 | [todo-app](https://github.com/joaosmendess/todo-app/tree/85a6d45a5ba198548315bb0c4c4899d77f9643cc) | Original styled Flex component and runtime gap in a test host. |
| 3 | [CryptoLens](https://github.com/brmendez/crypto-lens/tree/8b81df89e33bc48e5dd35595d5fd79889d12edac) | React entry point, CSS Modules, heading source and theme switching. Market requests return an empty fixture. No analytics script. |
| 4 | [TodoMVC](https://github.com/fancn21th/1-004-TodoMVC-Plus-React/tree/faa96a082f14d5f842b87cffc7c7b4807c9a180a) | React entry point, styled-components theme, heading source and task entry. The percentage-width input stays read-only. |

The two entry-point tests use an isolated HTML shell, validate the [source file hashes](../tests/fixtures/injected-projects.json) before and after, and block external traffic. The five checks establish compatibility and safe refusal on those samples. No third-party application received an authorized source edit. Only the two controlled fixtures establish positive edit support.

## Performance

All times are milliseconds. Index measures the first Vite transform of the source module. Cold includes startup through first selection. Selection p95 includes 20 warm selections with ownership verification. Frame p95 measures 60 offscreen animation intervals while applying DOM width previews. It excludes compilation. RSS is a point sample for the Node harness, including earlier tests in the same process. Build is a fresh production bundle. Reload includes reattachment. Verify is a separate selection and owner check after reload. The benchmark ran alongside other tests before isolating each test server's Vite dependency cache. These are single-run observations, not a release performance guarantee.

| Library | Cards | Index | Cold | Selection p95 | Frame p95 | RSS MiB | Build | Reload | Verify |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| @emotion/styled | 100 | 87 | 1432 | 114.4 | 16.8 | 294 | 308 | 309 | 68 |
| @emotion/styled | 1000 | 35 | 2006 | 552.8 | 16.7 | 354 | 402 | 409 | 389 |
| @emotion/styled | 10000 | 121 | 5041 | 5133.2 | 16.8 | 435 | 479 | 1878 | 4514 |
| styled-components | 100 | 121 | 2052 | 72.2 | 16.8 | 412 | 429 | 218 | 50 |
| styled-components | 1000 | 92 | 2064 | 610.3 | 16.7 | 489 | 281 | 443 | 598 |
| styled-components | 10000 | 71 | 5756 | 6846.7 | 50 | 316 | 920 | 2096 | 4064 |

The current probe walks the document and transfers per-node evidence repeatedly. Large selections are too slow for pointer updates. Keep selection verification outside the frame loop. Future caching must preserve invalidation on document, style, mount, consumer and revision changes.
