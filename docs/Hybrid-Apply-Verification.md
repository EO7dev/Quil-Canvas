# Studio Apply verification

Local run on Linux x64, Node 24.24.0. [Implementation and tests](https://github.com/EO7dev/Quil-Canvas/commit/a46154c81f782f5b6325a6e7e27de6a3e84208ce) under the [reviewed studio contract](../contracts/Quil-Engine-Contract.md#reviewed-studio-apply). See [usage](Hybrid-Editing.md#try-the-hybrid-workflow).

| Local check | Result |
| --- | --- |
| npm run build | Passed |
| npm test | 201 passed |
| node --test tests/coordination.mjs | 16 passed |
| tests/hybrid-browser.mjs | 6 passed |
| tests/live-commands.mjs, selected cases | 5 passed |

The browser cases used Playwright with an offscreen Electron 45.8.2 Chromium adapter. The adapter was local to the test environment. Standalone Chrome and hosted CI were not run. The five live regressions covered a unique mounted source, render retry, mixed history, lost copy acknowledgment and interrupted readback.

The public path edited an active JSX width from 180 to 204 while preserving height 64. The tests checked source before confirmation, edited bytes, rendered dimensions, a single history entry, duplicate transaction identity and offline undo/redo. A dropped reply recovered through status. A forced readback error after publication returned an uncertain transaction with no undo entry. The studio offered Check width status.

Negative cases covered unauthorized requests, 0.11 pairing and requests, ordinary mode, unexpected fields, wrong version or digest, missing positive confirmation, stale session, disconnect, cancellation, expiry and changed dependencies. The command tests also exercised native and assisted padding. The MCP SDK test checked that the proposal client lacked write tools.

This run covers a single eligible base edit on an owned instrumented React/Vite preview. It does not qualify every property in every browser, other operating systems, Next.js, attached previews, shared or stateful changes, multi-file edits or combined layout verification. Keep the [remaining acceptance checks](Hybrid-Acceptance.md) open.
