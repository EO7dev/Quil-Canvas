# M01 project discovery and verification

[Plan](M01-Project-Plan.md) · [Contract v0.4](../contracts/Quil-Engine-Contract.md) · [Parent issue](https://github.com/EO7dev/Quil-Canvas/issues/1)

## Try it

In the browser, run `npm start -- /absolute/path/to/project` in the Quil checkout. Open the printed link and choose **Open project**. Run the [local integration suite](../tests/local.mjs) with `CHROMIUM=/path/to/chromium npm run check:local` after building. It exercises the default loopback studio and a separately served HTTPS studio using intercepted HTML and real browser-to-host requests.

In Electron, use **Open project** and choose a folder with a package.json. Pick one of the listed workspaces. If package managers conflict, choose the one you intend to inspect. Check the dependency warnings, possible pages, components and counts of state and motion hints. Use **Rescan** after editing files outside Quil. If a manifest or lockfile changed, reopen the folder to review the choices. Close the dialog to release the workspace.

The picker never starts the chosen app. The bundled example remains the editable canvas. M02 must obtain launch approval, validate the app and manage runtime ownership. M03 must verify actual mounted state. A catalog alone cannot enable any edit or prove that a route is reachable. Manual and observed locations are available to trusted engine callers for the current session. The picker currently shows discovered routes and offers no live navigation.

## What to verify

The [engine suite](../tests/project.test.mjs) uses temporary directories on the real filesystem. The [desktop suite](../tests/project-desktop.mjs) exercises the desktop controller, a real Electron window with an injected dialog result, and a separate instrumented React/Vite fixture. The OS folder dialog itself was not automated.

| Issue | Implementation | Evidence and failure boundary |
|---|---|---|
| #33 | [Typed port](../contracts/Quil-Engine-Contract.d.ts) | [Strict consumer](../tests/project-contract.ts) rejects plain paths and swapped project and file IDs. |
| #34 | [Disk adapter](../src/engine/project/disk.ts) | Compare stable workspace IDs with fresh session handles. Distinguish equal filenames, BOM and CRLF. Reject invalid UTF-8. |
| #35 | [Controller](../desktop/project.mjs) and [preload](../desktop/preload.cjs) | Cancel, attempt foreign senders, extra arguments, preview access, revoked IDs, root replacement, links, traversal and directories. |
| #36 | [Discovery](../src/engine/project/discovery.ts) | Four monorepo candidates, explicit npm/Yarn conflict, pnpm exclusions, missing and truncated JSON, invalid patterns. Compare directory entries and exact file bytes before and after. |
| #37 | Discovery and [picker](../src/editor/ProjectPicker.tsx) | Unsupported candidates remain visible. Missing dependencies and an unverified runtime cannot enable edits. The fixture includes a throwing Vite config and scripts that would create a marker. |
| #38 | [Index](../src/engine/project/indexing.ts) | Reuse unchanged parse facts, reconcile edits and removals, reject overlapping or closed scans and keep malformed input visible. |
| #39 | Index and [analysis](../src/engine/project/analysis.ts) | Cycles, unresolved aliases, repeated uses, reverse invalidation and identical exported names in different modules. |
| #40 | Analysis and [registry](../src/engine/project/registry.ts) | Nested JSX, named route arrays, hash routing, wildcard and parameter templates, duplicate and computed paths. Keep manual locations on rescan. |
| #41 | Registry | Exercise actual atomic rename, root lockfile changes, permission denial, missed events, injected watcher loss, re-entry, late callbacks and a rejected write during shutdown. |
| #42 | [Source adapter](../src/engine/project/sources.ts) and [mapper](../src/engine/mapping/index.ts) | Select a real rendered element, change source externally, reject the stale selection and remap after rescan. Reject new config, changed metadata and sibling package inputs. |
| #43 | Analysis | Inspect conditional and attribute evidence separately from motion. Malformed CSS and unknown imports preserve uncertainty. |
| #44 | [Profile builder](../src/engine/project/profile.ts) and [scope verifier](../desktop/component.mjs) | Reject stale project, file, generation, revision, repeated or missing IDs and changed theme. Unknown routes block offers. Keep existing slot, protected use, impact and consent checks. |
| #45 | [Pinned samples](../tests/project-samples.mjs) and lifecycle checks | Inspect the three source snapshots below. Compare hashes and directory entries. Four monorepo cycles each register two watchers and finish with zero watchers and sessions. The combined process and filesystem resource count returns to baseline. |

## Repeat the checks

The verification environment used Debian 13, Linux x64, Node 24.24.0, Electron 45.8.2 and Vite 8.4.4. The checks run as an ordinary user so that filesystem permission denial is effective. Install Quil's locked dependencies in the Quil checkout only.

```sh
npm ci
export HEADLESS=1 QUIL_TEST_ELECTRON=1
npm run build
npm test
npm run check:project
npm run check:desktop
npm run check:mapping
npm run check:chromium
npm run check:scope
npm run check:component
```

The project check compiles the contract consumer, repeats the project tests from the default suite and runs three additional boundary tests. The Vite server runs only in the controlled mapping test, separately from discovery.

### Independent source samples

Use the original package.json and just the authored files listed in [the sample test](../tests/project-samples.mjs) and [its hash manifest](../tests/fixtures/injected-projects.json). Preserve bytes and relative paths. Put each snapshot under the numbered subdirectory below and run `QUIL_SAMPLES=/absolute/path/to/samples npm run check:project-samples`. A missing or changed input fails the test. No dependencies were installed in these samples.

| Directory | Pinned project | Files indexed | Potential components | State hints | Motion hints |
|---|---|---:|---:|---:|---:|
| 0 | [React Storybook Tailwind](https://github.com/dev-divein/react-storybook-tailwind/tree/1f3c30e1055a186e463d029dc71887d493a51491) | 3 | 1 | 0 | 0 |
| 3 | [CryptoLens](https://github.com/brmendez/crypto-lens/tree/8b81df89e33bc48e5dd35595d5fd79889d12edac) | 24 | 15 | 72 | 13 |
| 4 | [TodoMVC](https://github.com/fancn21th/1-004-TodoMVC-Plus-React/tree/faa96a082f14d5f842b87cffc7c7b4807c9a180a) | 10 | 4 | 5 | 0 |

These counts describe partial source snapshots. They give no assurance about full repository startup, interactive states or complete consumer coverage.

## Regressions reproduced before fixes

- A changed config and a newly created Vite config could leave mapping evidence usable after lost notifications. Recheck existing hashes and the set of build inputs.
- Hash routes declared through a named array were missing. Follow supported static array references and keep computed paths unresolved.
- Sibling package metadata could enter mapping as a build input. Bind approved inputs to the selected index.
- A named import from a sibling workspace looked like a regular installed dependency. Flag the unresolved package boundary without indexing its sources.
- Same-named components could inherit each other's callers. Match local imports to the defining module and symbol.
- A lockfile above a selected workspace did not trigger a refresh. Watch workspace metadata in the containing folder too.
- Incomplete page membership could reach a shared profile. Require the mounted consumers to match the declared page set and check the source again.

## Limits

Only common workspace glob patterns and simple pnpm package lists are supported. The scanner skips dependency trees, generated directories, hidden paths and nested package boundaries. Scans have limits including 256 workspaces, 50,000 directory entries per walk, 10,000 authored files, 4 MiB per input and 32 million UTF-16 code units of source (32 × 1,048,576). Rescans reread bytes and reuse unchanged parse results. Recursive filesystem watching can still cost resources on large trees. Permission and watcher behavior on macOS and Windows remains unverified.

Static analysis handles selected React Router, JSX, TypeScript and CSS patterns. Dynamic routes, lazy imports, indirect component references and unverified states can remain unresolved. A trusted runtime must supply the mounted evidence for shared-component profiles. Preserve the instance, page and global choices only where the existing verifier can prove each scope.
