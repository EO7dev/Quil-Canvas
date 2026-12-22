# M05 · Browser layout intelligence

A person selecting a card should see what can change, which box owns the space, and what else may move. The browser supplies layout evidence. The local host decides whether a particular source edit can proceed. An assessment alone grants no write access.

## Delivery sequence

| Phase | Deliverable | Acceptance |
| --- | --- | --- |
| 0 · Integration | Upgrade the host, studio and MCP to contract 0.11. Retain M01 leases, M02 instrumented frames, M02.5 coordination and M04.5 single-file undo. | Mixed versions fail explicitly. Unverified frames cannot authorize edits. |
| 1 · Snapshots | Capture the selected box, content and border sizes, overflow, constraints, parent space, relevant siblings, layout, viewport, route, identity, motion and state. Bind authored ownership separately through mapping. | Use viewport CSS pixels. Do not traverse the application on each pointer movement. Bound sibling work and identify incomplete evidence. |
| 2 · Adapters | Classify block, flex, grid, inline, positioned and scroll contexts independent of React. Treat transforms, ambiguous cells and coupled tracks conservatively. | Test nested layouts, scroll, wrapping, clipping, hidden elements and transformed ancestors. |
| 3 · Constraints | Return finite bounds, typed options or an actionable refusal. Separate illegal edits from intentional reflow and new overflow. | Respect box sizing, padding, min/max, ratio and source units. Never coerce 50% to fixed pixels implicitly. |
| 4 · Sizing | Assess fixed, fill, hug, relative and auto strategies. Preserve authored expressions and sizing mode unless explicitly changed. | Detect a clamped size before save. Treat actual reflow separately from a hard CSS constraint. |
| 5 · Space and alignment | Distinguish padding, margins, container gaps, distribution and child alignment. Assess grid alignment only for supported independent cells. | For 302px in 360px, start, center and end yield offsets 0, 29 and 58. Do not move siblings to imitate alignment. |
| 6 · Simulation | Apply a temporary proposal in the live browser, measure reflow, compare nearby boxes and restore original styles. | No writes. Reject unstable or failed restoration. Preserve original priorities, styles and unrelated work. |
| 7 · Dynamic context | Bind assessment to scenario activation, identity, viewport and relevant source and layout evidence. Distinguish inactive rules from active measurements. | Invalidate changed dependencies, recycled nodes, navigation and motion. Never infer unvisited scenario coverage. |
| 8 · MCP | Expose read-only layout context, constraints, editable properties, proposed change assessment, impact, verification and issues. | Validate both directions, return bounded redacted summaries and refuse stale targets. Cooperative writes still use existing reservations. |
| 9 · Editor | Provide the [toolkit](Editor-Toolkit.md) with capability descriptions and warnings. Route supported scoped changes through host validation. | Distinguish geometric eligibility from source support. Controls must never promise unsupported writes. |
| 10 · Regression | Exercise React/Vite, both supported Next.js routers, browser zoom, state changes and competing edits. | Test malformed inputs, invalid numbers, timeouts, cancellation, restoration, revision drift, overrides and verification mismatches. |

## Release exercise

Use a shared dashboard card on two routes with one intentional override. Assess dimensions and padding, compare sibling movement, change viewport, then change source through the agent between assessment and commit. Confirm stale work cannot persist. Reassess, save one supported edit, reload both routes, and undo. Repeat with a narrow viewport, long content, an inactive rule, a loading state, a virtualized row and a disconnected frame.

## Performance and boundaries

Benchmark on a 10,000-element page. Aim for under 5 ms for cached assessment, 50 ms for selection and local impact, 8 ms for recalculation, a frame for preview and 150 ms for a complete assessment. Report observations separately from goals. Bound work, coalesce reads and invalidate dependency caches on relevant changes.

Follow [editor scope](Editor-Scope.md). M05 evaluates future toolkit operations. M06 owns continuous gestures and command history. M07 owns broader source rewrites. No arbitrary positioning, multi-file transaction, cloud sandbox, unapproved scenario replay or automatic claim of product-wide verification.
