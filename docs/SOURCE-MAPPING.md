# Trace a rendered property to source

The [M04 contract](../contracts/Quil-Engine-Contract.md#m04--mapping) describes how a selected element leads to an exact declaration. This engine runs in the Node host. The existing Electron editor and its sample writer are separate. A binding grants no permission to edit.

## Try the bundled example

Use Node 24 and a local Chromium executable. After `npm ci`, run the following from the repository root. Set `CHROMIUM` to your browser path if it differs.

```sh
export CHROMIUM=/usr/bin/chromium
npm run inspect:example
npm run check:mapping
npm test
```

[The example script](../scripts/inspect-example.mjs) starts Vite on loopback, opens the bundled app, selects the operating card and prints JSON. Look for the `Card` opening element in `cards.tsx` and the winning width in `cards.css`. Use `source.slice(span.start, span.end)` on that exact revision to see the value. Offsets count UTF-16 units. In the original example the value is `302px`.

## Follow a selection through the code

1. [Project](../src/engine/project/sources.ts) reads a trusted host's explicit list of project-relative UTF-8 sources. Each file has a content revision. The whole approved list forms the dependency set for this first version.
2. [Runtime](../src/engine/runtime/instrument.ts) marks intrinsic JSX elements during Vite development. The plugin runs before JSX compilation and skips transformed input without a verified chain. JS and TS files containing JSX require a compatible loader in the host app. Production builds omit the plugin.
3. [Inspection](../src/engine/inspection/browser.ts) hit-tests in viewport CSS pixels. Mounted elements receive separate in-memory identities. The browser reports active stylesheets, rule matches and geometry. The host checks the approved loopback origin and session marker. Use only with a trusted app. The marker correlates sessions and does not sandbox project code.
4. [Mapping](../src/engine/mapping/index.ts) checks the selection and source revisions around browser calls. [Cascade](../src/engine/mapping/cascade.ts) compares matched rules with authored CSS. [Binding](../src/engine/mapping/binding.ts) returns the exact owner, span, dependencies and mounted impact or a typed fault with a recovery action.

A single `<Row />` call in a loop can mount 20 different elements. The selection includes the intrinsic JSX opening and enclosing component name. Same-file names and direct named imports with exact paths supply possible invocation locations. These are navigation hints only. Quil never assumes that one call supplies a particular element's props.

## Use the host API

- Await `createMapper(root, files)`, register its `plugin` with Vite, then call `attach(page, origin)` with an existing Playwright page. Check each result's `ok` field before accessing `value`.
- Call `session.select({ x, y })`. A miss returns a successful null. Pass the returned observation object to `session.mapping.resolve(observation, property, "instance")`. Keep the JSX provenance alongside the returned binding.
- On `SCOPE_REQUIRED`, request `session.reviewShared(observation, property)`. Display the summary and affected IDs. Only after explicit confirmation call `session.confirmShared(id)` and resolve with `"shared"`. Confirmation is single-use and tied to that binding. It only allows inspection.
- On `STALE_TARGET`, select again. After navigation, reconnect. A changed dependency or `mapping.invalidate(project, file)` requires reopening the mapper with fresh sources and reloading the preview. Call `session.detach()` and `mapper.close()` during teardown.

## Supported boundary

The mapper accepts a single matching JSX text literal, direct pixel values for width, height, padding and border radius, and start, center or end for justify-self. Plain CSS supports type, class, ID, universal, descendant and child selectors, lists, source order, specificity, importance, media queries and explicit inheritance.

Dynamic labels, unverified transforms, library internals, CSS variables, inline conflicts, unsupported selectors, generated sheets and ambiguous fallbacks can prevent a binding. Readable third-party sheets now block affected properties on matching targets. Unreadable sheets or unhandled CSS rule structures can still prevent a document-wide CSS proof. Literal text remains independently inspectable. Scope describes the current light DOM only. Other routes, future data, shadow trees and component prop flow remain unknown.

The host rechecks approved files and scans the document on demand. This prioritizes correctness on small fixtures. There is no general project launcher, file watcher, Electron IPC, layout engine or write path here.

See [browser scenarios](../tests/mapping.mjs) and [source and bridge tests](../tests/mapping.test.mjs) for failure cases and assertions.


## Electron property inspection

From an approved Electron main process, call `await mapper.attachElectron(webContents, origin)` after the Vite preview loads. The returned session supports the same selection and read-only mapping operations as Playwright. The bundled editor remains separate. Run `npm run check:chromium` for a real Electron fixture.

The [Chromium adapter](../src/engine/inspection/chromium.ts) refuses to displace another debugger. It checks the loopback origin and session marker, installs a probe in an isolated main-frame world and resolves the selected DOM object to its backend node ID. A frame boundary or remount cannot silently redirect the selection. Call `await session.detach()` and `await mapper.close()` during teardown. Navigate or reconnect only through a newly approved document.

Inspect `selection.chromium` in the trusted host to see matched and inherited rules, inline styles, property ranges, layer order evidence, media conditions and computed values. The DOM probe supplies bounds and mounted scope. Keep this diagnostic data in the host. It may include application source. No debugger interface or filesystem callback is installed in the preview.

The cascade handles flat named layers, reversed important order, simple selectors including escaped colons and explicit inheritance. The Electron path also requires a unique exact stylesheet text match and the correct declaration range in Chromium. Transformed sheets with missing proof, duplicate sheet contents, unknown origins, unsupported layer nesting, active property animations and conflicting overrides can prevent a binding. A disconnection never triggers a silent downgrade. The separate Playwright path uses its own CSSOM checks.

Scope evidence explains why this instance, entire page and global component are still read-only. Mounted IDs only cover the current document, including hidden matches. No route inventory or mutation permission is inferred.

## Tracing development JSX transforms

The host can opt in supported JSX-preserving Vite pre-transforms. Supply build-only dependencies such as the current lockfile, theme and Vite config in the third argument to `createMapper(root, sources, buildInputs)`. The host must list all relevant files. They participate in stale checks and binding revisions but cannot become source owners.

Register each adapter in actual execution order, followed by `mapper.plugin`. The [integration fixture](../tests/transforms.mjs) demonstrates three live adapters.

```js
const plugins = [
  mapper.trackTransform("first", firstCompiler),
  mapper.trackTransform("middle", secondCompiler),
  mapper.trackTransform("last", finalCompiler),
  mapper.plugin,
]
```

Each compiler accepts the module text and Vite ID. Return null for untouched inputs or return code and a serialized v3 source map. The compiler still runs in production. Only the development client records evidence. Do not register the original compiler twice. The adapter is intended for trusted, simple transform callbacks. It cannot transparently wrap arbitrary third-party plugin hooks.

The verifier requires an exact single-source identity, matching embedded input, continuous UTF-16 positions across the element, unchanged unique JSX and a matching parsed component boundary. It never opens map-specified paths. Ordinary sparse, external, multi-source, generated JS and unsupported rewrites stay unmapped. One narrow manifest exception handles a verified single-line comment banner when the complete output equals the banner plus the original input. A supplied conflicting map always blocks that exception.

Read the selected element’s `jsx.trace` for the original range and each recorded intermediate range. The host can inspect `mapper.traceFor(file)` by approved relative filename to diagnose a gap. The record contains input, output and map digests, module environment, configuration fingerprint and generation. It cannot distinguish multiple invocations or grant a scope. Recreate the mapper after a build dependency, plugin order, alias, approved hot update or relevant compiler configuration changes.

### Reproduce the boundary

Run `npm test` and `npm run check:transforms` with the same Chromium configuration used for mapping. The integration fixture includes a BOM, CRLF, an escaped attribute and astral Unicode. It follows one heading through the following half-open ranges.

| Step | Range | SHA-256 digest prefix |
| --- | --- | --- |
| Original | [65, 101) | 1b61597d3a11 |
| First | [74, 110) | b7a741bdd5c4 |
| Middle | [84, 120) | ac006e353a40 |
| Last | [92, 128) | 6fab0d509e1c |

The neighboring module loses its middle map. It still renders, exposes no invented owner and returns UNMAPPED. The trace identifies the missing stage. The fixture checks production assets and byte preservation as well as a delayed resolution racing an alias change. The [unit cases](../tests/transforms.test.mjs) exercise malformed data, offset bias, duplicate spans, misleading roots and stale dependencies.
