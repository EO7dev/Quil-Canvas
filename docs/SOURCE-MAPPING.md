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
2. [Runtime](../src/engine/runtime/instrument.ts) marks intrinsic JSX elements during Vite development. The plugin runs before JSX compilation and skips already transformed input. JS and TS files containing JSX require a compatible loader in the host app. Production builds omit the plugin.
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

Dynamic labels, unverified transforms, library internals, CSS variables, inline conflicts, unsupported selectors, generated sheets and ambiguous fallbacks can prevent a binding. An unknown active sheet can block CSS mapping for the document while literal text remains inspectable. Scope describes the current light DOM only. Other routes, future data, shadow trees and component prop flow remain unknown.

The host rechecks approved files and scans the document on demand. This prioritizes correctness on small fixtures. There is no general project launcher, file watcher, Electron IPC, layout engine or write path here.

See [browser scenarios](../tests/mapping.mjs) and [source and bridge tests](../tests/mapping.test.mjs) for failure cases and assertions.
