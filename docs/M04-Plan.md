# M04 · Explain what controls a live selection

[Issue #4](https://github.com/EO7dev/Quil-Canvas/issues/4) · [Engine contract](../contracts/Quil-Engine-Contract.md) · [M03.5](M03.5-Plan.md) · [Mapping baseline](MAPPING-BASELINE.md) · [Modern frontend mapping](Quil-Modern-Frontend-Mapping-Plan.md)

## Current delivery

[Live implementation and remaining gates](M04-Verification.md) · Contract v0.10 adds [scoped studio edits](Scoped-Editing.md) and a limited Next.js 16 preview. Sections below also describe future adapter and coverage work.

## Product outcome

Select a payment button in the failed checkout state at 900 px. For each requested property, show the authored value, computed value, winning condition, where the component was called and what else a change would affect. If only a shared owner exists, explain the reason before a user starts editing. Inspection continues even when a property cannot be resolved.

The first vertical slice is width on a React/Vite button, with two identical callers and a responsive shared component. Also prove the direct JSX text path. Preserve the original responsive Tailwind fixture as the first compiled utility case. M04 produces a read-only trace and, when proven, a binding. M05 checks layout constraints. M06 owns persistence, undo and recovery.

## Changes to existing work

| Area | Reuse | Required change |
| --- | --- | --- |
| Discovery and registry | Source leases, UTF-16 offsets, revisions, dependency graph | Track build inputs, invocation sites and unvisited consumers. Partial reachability can deny a scope but cannot prove it complete. |
| Browser preview | Document-scoped handles, private port and geometry | Send one bounded property query for the selected handle. Keep stylesheet traversal off hover. Never use legacy site fallback for binding. |
| Vite | Serve-only markers, module digests and receipts | Join a marker to an exact authored span and transform chain. Reject missing maps or changed outputs. Verify production builds are clean. |
| Mapping | createMapper, cascade, callers, styles, Tailwind and CSS-in-JS profiles | Extract the evidence-consuming resolver from the Playwright/Vite connection. Supply browser evidence directly. Keep Electron and fixture probes as independent regression oracles. |
| States | Provider, marker, dependency versions, logical identity | Extend the binding context with scenario ID, definition version, activation epoch, verification status and observed pseudo-states. Today a label alone cannot prove active state. |
| Shared editing | Single-use reviews and scope fixtures | Move authority from the desktop dialog to the local host. The trusted studio collects consent. Separate read-only review, mapping approval and future write approval. |
| MCP | Paired application, inspection tools and change coordination | Add redacted trace reads and proposal invalidation. A coordinated source patch never grants a visual scope or vice versa. |

## 1. Define the evidence contract

Use v0.9 for live inspection. Keep the existing scope types compatible. A separate MappingTrace contains requested longhand, computed and authored values, source operation, JSX site, invocation, declaration owner, dependency versions, active conditions, affected scope options, coverage and a typed reason when blocked. A trace can exist without a binding.

The host creates an opaque, expiring query ID bound to project and source generation, runtime session, document, frame generation, route instance, viewport, selected mount, logical identity revision, scenario activation, state, layout, relevant motion and property. The guest cannot supply a filesystem path, trusted offset, digest authority or write grant. Recheck both browser context and source lease after asynchronous work and again at use. A changed render with identical pixels still expires old evidence.

## 2. Bridge the browser and local runtime

The Properties panel asks the host about the current selection. The host requests fresh evidence via the paired studio and private MessagePort. The guest checks the mounted node and returns bounded matched rules, ancestor evidence, inline attributes, condition results and module IDs. The host joins only IDs in its own approved index. Reject malformed, duplicate, late, oversized or cross-session replies. Cancel on selection changes, lost connection or navigation.

Use browser-accessible stylesheet evidence where sufficient. Never require DevTools access, a browser extension or a second rendering of the application. An unreadable potentially competing rule blocks that property. A proven unrelated sheet must not disable the entire inspector. Cache parsed sources by revision and transform identity. Do not reuse a winner across unverified contexts.

## 3. Resolve a property and preserve provenance

1. Capture the selected mount and current declaration candidates. Resolve cascade origin, importance, layers, specificity, order, inheritance, shorthands, variables and active media conditions within supported profiles.
2. Trace output to exact authored file, revision, UTF-16 span and original substring. Preserve the entire chain from JSX caller through props, tokens, selectors and definitions. If the winning value comes from a token, expose the token's consumers separately.
3. Distinguish “where this renders” from “where this value is defined”. Equal computed values provide no tie-breaker. Generated or third-party output without an authored owner stays read-only.
4. Expand from direct width and literal text to height, padding longhands, radius, alignment, typography and colour in independently tested slices. Keep style adapters separate from framework drivers. Promote CSS Modules, Tailwind, inline props and CSS-in-JS only per proven profile.

## 4. Separate state from edit scope

Show a condition such as “Failed payment · hover · 768–1023 px” independently of the set of affected elements. A scenario is a way to reach a render. Only a proven authored condition permits a state-specific change. A base rule visible during failure may also style success. Report that impact. Never turn a scenario fixture, synthetic label or mock data into the application source target.

Reject stale registrations, ambiguous repeated identity, moving values, transient hydration or unresolved conditional expressions when they affect proof. Unrelated animations remain independent. Recheck after asynchronous data, theme, media/container changes, animation completion, provider replacement, hot update, list recycling and identical remount. Semantic data changes with no observable key remain unknown.

## 5. Calculate shared impact

| Studio choice | Eligibility | Example |
| --- | --- | --- |
| This instance | A unique authored owner affects only the selected use | Literal prop at a unique caller |
| This page | A page-local owner and complete page membership are proven | Rule limited to the checkout page |
| Shared component or token | Consumers and protected overrides are accounted for | Existing shared Button default |

One JSX expression rendering 20 rows is one source site with 20 occurrences. If the only owner is shared, deny instance scope with SCOPE_REQUIRED. Never introduce selectors, duplicate components or rewrite data to isolate one row. Show mounted counts separately from known off-screen consumers, other pages, unverified routes and protected overrides. If coverage is incomplete, withhold the affected choice and explain the missing evidence.

The host issues a single-use review tied to the exact property, owner revision, scope, affected set, conditions and dependency fingerprint. Expire on cancellation, timeout or drift. The approval authorizes one shared resolution. A later write requires its own intent, re-resolution, preview, layout checks and independent verification.

## 6. MCP and competing changes

Proposed tools are quil.explain_property, quil.get_edit_scopes and quil.get_impact. Require the current selected instance, an allowlisted property and fresh trace ID for follow-ups. Return opaque owner IDs, scope summaries, conditions, uncertainty and recovery steps. Exclude raw DOM, source bodies, credentials, selectors and approval tokens. Do not expose a confirm tool.

When an agent edits a dependency, revoke affected traces and reviews immediately. For unrelated changes reuse evidence only after validation. A late agent response cannot move selection, accept scope or restore obsolete context. Re-resolve on demand. Conflicting external writes surface a fresh review.

## 7. Framework integration gates

The M03.5 follow-up separates static profiles, trusted host drivers and preview hooks. React/Vite is the live reference. Ordinary Vite attachment remains interaction-only. Next.js also supports an owned development preview for plain version 16 projects.

A future driver must provide reviewed launch and external identity checks, browser-only instrumentation, lifecycle callbacks, source and transform evidence and capability reporting. Keep credentials, process ownership, approval, scenario policy and mapping in the shared core. Treat bundler and styling transforms separately from routing. Test a driver through both launch paths before advertising it.

For Next.js exercise App Router and Pages Router independently. Test dynamic segments, route groups, nested layouts, parallel and intercepted routes, rewrites, base paths, server rendering, hydration, streaming, Suspense, client transitions and Fast Refresh. Track persistent layout mounts independently of route ownership. Prove server-generated markup separately from a client invocation. Never ship host credentials or server code to the browser. Validate each supported bundler/version independently. Withhold mapping during incomplete hydration or streaming. Compare production artifacts with instrumentation disabled.

## 8. Release tests

- Pin expected declaration ranges by hand in real browser fixtures. Cover JS, JSX, TS, TSX, CRLF, Unicode, duplicate values, equal-specificity ordering, inheritance, responsive utilities, missing maps, unsupported expressions and third-party internals.
- Use the same component across two pages, 20 repeated rows, two states, three breakpoint ranges and a protected local override. Check exact scope, excluded members, expired approvals and unchanged source bytes for every refusal.
- Exercise both owned and agent-registered Vite, interaction-only attachment, malformed MCP requests, simultaneous requests, dropped replies, provider reset failure, agent hot edits, stale sessions and source paths outside the lease.
- No source writes during mapping. Fail tests on false attribution, scope escalation, secret leakage, swallowed errors or production instrumentation. Return actionable errors including STALE_TARGET, STALE_REVISION, SCOPE_REQUIRED, DYNAMIC_SOURCE, AMBIGUOUS_SOURCE, UNMAPPED and UNSUPPORTED.
- Measure cold and warm lookup p95, invalidation and hover separately at 100, 1,000 and 10,000 nodes. Proposed targets are 250 ms cold, 50 ms warm and no additional whole-sheet work on pointer movement. Publish misses and unsupported cases.
- Gate M05 on the first end-to-end browser trace, scope denial and approval expiry, exact span evidence, a clean production build and agent invalidation. Gate B still requires M05.
