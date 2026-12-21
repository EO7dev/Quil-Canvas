# React caller inspection

Opt in with `createMapper(root, files, inputs, { react: true })`. Include approved JSX and TSX files for inactive routes. Use the development plugin in a trusted Vite preview. After selection call `session.reactCaller(observation, "text")` or request `"className"` for a direct class property.

The React and React DOM 19.3.1 experiment uses a preview-local WeakMap. A development helper returns the original JSX element unchanged. It remembers the identity of its props object and a random call reference. A function receiving that exact object can read the reference into a host DOM marker. The helper stores no prop values. The mapper uses the committed marker, the original module binding and the exact property path. It never accesses private Fiber fields. A marker cannot authorize a write.

## Evidence and interpretation

| Case | Result |
| --- | --- |
| Two direct calls with equal labels | Two invocation spans and two mounted instances |
| Twenty rows from one map call | One invocation span and twenty mounted instances. Record isolation is unavailable |
| Named relative import with alias, local function or direct forwarded prop | Follow lexical binding and prop path |
| Unloaded approved JSX route | Include static consumers. Keep unknown routes explicit |
| Literal pathname comparison around an invocation | Report the verified active guard. Shared layout ownership remains unknown |
| Constant with one reference | Return the initializer after checking the binding |
| Conditional with two distinct literal branches | Identify the displayed literal and protect predicate and other branch |
| Clone, memo wrapper, missing marker, ambiguous alias, spread, getter or data shared with logic | Decline the caller or value claim |
| API data, total, translation, mutable variable | Keep the nearest JSX site. Offer a disposable sample |
| Reorder, remount, route or revision change | Invalidate the old selection before returning a result |

For an unsupported expression, `session.displaySample(observation, text)` returns a preview-only string and the closest verified host opening for display in an inspector. Passing null returns the current observed text. The operation has no app-side effects, network requests, history entries or file writes.

## Verification

Run `npm run check:callers` using CHROMIUM or QUIL_TEST_ELECTRON=1 and HEADLESS=1 on Linux. The script creates independent temporary app copies. Editing the first caller, repeated caller and definition affects exactly 1, 20 and 22 Buttons. It compares traced and ordinary renders, click and reorder behavior, defaults, refs, visible prop keys, Suspense fallback, portal and production output. Negative cases verify stale replies and unsupported logic.

## Boundaries

This diagnostic is version-pinned and read-only. Props identity is an experimental signal and may disappear. The first adapter uses named top-level functions with an intact props parameter, direct local declarations and explicit relative named imports. Re-exports, wrapper-specific forwarding, destructured receivers, tracked transform chains, inferred router boundaries, mutable data and unknown module paths need separate evidence. No scope is enabled. Identifying a caller does not prove that every future use or record is isolated.
