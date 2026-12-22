# M02 · Live preview verification (historical)

For the current protocol, supported scripts, instrumentation, Windows cleanup and expanded sample suite, see [M02.5 verification](M02.5-Verification.md).

[Plan](M02-Runtime-Plan.md) · [Engine contract](../contracts/Quil-Engine-Contract.md#m02--runtime) · [Parent issue](https://github.com/EO7dev/Quil-Canvas/issues/2)

## What runs

- The browser and local host both use protocol 0.5. Rebuild both if serving your own studio. Only the CLI grants access to a folder. In the discovery dialog review the selected app, package manager, manifest fingerprint and script before approving.
- Launch accepts an installed React/Vite workspace with index.html and an exact vite, vite dev or vite serve script without pre/post hooks. The one-use review lasts 60 seconds. The host rechecks the selected lease and reads the manifest again. It forks a dedicated Node child that calls the project's installed Vite API. It does not invoke a shell, install dependencies or rewrite project source. Vite can write caches and run project code with local privileges. Use trusted projects only. The first profile assumes a root base path and HTTP loopback.
- Attach expects an explicit HTTP 127.0.0.1 origin on ports 1024–65535. The host compares up to two served JS/TS inputs against the current project index and disk. It rejects redirects and mismatches. Identical copies can share these fingerprints. This is a compatibility check, not authentication of server ownership. Attach always stays interaction-only. Frameworks that do not expose matching raw sources or permit framing require their own adapter.
- A private MessageChannel targets the imported frame at its exact origin. The guest checks the parent origin and window. A new challenge, project, session and document precede content reports. The host does not pass a bearer to the guest. A live report means the bridge observed visible layout content. It does not validate business data, authentication or full application correctness.
- Navigation stays local. The inspector shows route candidates, supports manual paths and observes local navigation for instrumented apps. Substitute concrete values for parameters. To expose a scenario, the application can declare `<meta name="quil-scenario" content="/empty">`. Motion comes from active document animations. Static hints never activate arbitrary component state. HMR preserves state when the underlying app supports it. Full reloads can reset it.
- Close and restart are explicit. A lost reply can be reconciled through the current project's recover operation. A temporary transport failure leaves the frame available with a warning. A broken app may replace its own DOM or display Vite's overlay. There is no guaranteed frozen screenshot. Stop the CLI for immediate revocation. Idle expiry after a tab closes can take 15 minutes.

## Verification boundary

The internal frame adapter binds draft messages to one marked JSX instance. CSS size properties and uniform radius use transient inline overrides. Only a matching command and sequence can clear a draft. Timeouts and stale acknowledgements are failures. No browser operation exposes disk mutation for imported projects.

The receipt check currently supports a single plain CSS file present at launch whose bytes match an enabled Vite style tag after removal of the draft and two animation frames. It binds an opaque file ID, transaction, request and current frame to the observed digest. A transformed sheet, JS receipt, missing style, background frame without animation ticks or lost connection cannot establish a successful proof. The transaction owner still verifies persisted bytes and layout. The runtime test supplies a synthetic receipt after a real CSS file change. Full editor save integration belongs to later modules.

## Repeat the checks

Use Node 24, npm and a recent local Chromium. The test environment used Linux x64, Node 24.24.0, Chromium 158 and Vite 8.4.4. Browser tests use local HTTP. The Electron compatibility tests use the locked desktop dependency. Windows process-tree behavior and macOS were not exercised. On Windows the current supervisor signals only the direct child. POSIX cleanup targets the owned process group.

```sh
npm ci
export CHROMIUM=/path/to/chromium HEADLESS=1
npm run build
npm test
npm run check:runtime
npm run check:local
npm run check:project
npm run check:browser
npm run check:desktop
npm run check:mapping
npm run check:scope
npm run check:chromium
```

The [runtime tests](../tests/runtime.mjs) exercise real child processes, port conflict, foreign source, timeout, approval expiry, stale manifest, missing Vite, process crash, repeated shutdown, previous-session replies, route changes, a broken JSX build, repair, a removed frame, and out-of-order draft and clear messages. The observed CSS revision after changing the width to 319px matched the expected `7ff7cca1a1fb5b1135a1c5a42bcbabba9faaf916bbca0ba4e0a496b7fcb24253`. A different expected revision timed out. An intentionally crashing fixture reported failure in 305 ms including its 250 ms deliberate delay.

## External application sources

For [the sample suite](../tests/runtime-samples.mjs) supply the two pinned src directories 3 and 4 from [M01 verification](M01-Verification.md#independent-source-samples) and the src directory from create-vite 9.4.2 template-react as 5/src. Use `QUIL_SAMPLES=/path/to/samples npm run check:runtime-samples`. The suite copies each source tree into a disposable project, provides a minimal entry document and Vite alias config, uses Quil's installed dependencies and blocks off-machine browser requests. This tests independent frontends under controlled tooling. It does not test their original dependency installations or remote APIs.

One run in milliseconds follows. Attachment ends at the open preview shell. The test separately checks the application heading. Notification measures the first observed change packet. CSS timing includes Vite and rendering. These are observations, not percentile guarantees.

| Source | Approval to visible content | Server response to studio frame | CSS write to visible | Notification | Attach |
|---|---:|---:|---:|---:|---:|
| CryptoLens | 1800 | 148 | 43 | 135 | 485 |
| TodoMVC | 1773 | 328 | 46 | 138 | 200 |
| Vite React starter | 1259 | 250 | 39 | 316 | 190 |

Each application launched, rendered, refreshed CSS, stopped, attached and disconnected with the external server still alive. The TodoMVC case additionally stopped the external server, observed the failure and reopened the workspace through an approved local launch.
