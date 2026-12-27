# M10 · History and protected decisions

Local checks for [issue 10](https://github.com/EO7dev/Quil-Canvas/issues/10) on Linux x64, Node 24.24.0 and Chromium 156 through a local offscreen Electron adapter. The [release gates](Hybrid-Acceptance.md) still apply.

## Scope

Native edits and a single eligible reviewed change share one project history. The trusted host can consume an exact M08 approval. The public studio and agent still cannot invoke reviewed Apply. Draft undo, sampling and external review do not advance the cursor.

Version 4 pairs the review and command in one M09 transaction. Replay checks both patches against the recorded bytes and validates command, site, property, scope, values and dependencies. Earlier native records still replay. Pre-M10 reviewed receipts lack a command ordinal and remain readable without assigning a speculative undo position. Reopen with a compatible host to read version 4.

## Evidence

The [browser fixture](../tests/hybrid-browser.mjs) loads an owned Vite app with a conditional width and protected height. A pending draft blocks unrelated undo. The host applies the reviewed diff, disconnects the agent and the studio requests undo and redo. The test checks exact file contents, dimensions, stack positions and duplicate command identity.

| Action | Width × height | Undo | Redo |
| --- | --- | ---: | ---: |
| Validate only | 180 × 64 | 0 | 0 |
| Apply one active branch | 204 × 64 | 1 | 0 |
| Undo offline | 180 × 64 | 0 | 1 |
| Redo offline | 204 × 64 | 1 | 0 |

[Command tests](../tests/commands.test.mjs) cover lost replies, duplicate requests, fresh registries, interrupted undo, failed history publication, disk full, changed protected values, mismatched paired records, missing receipts and external revisions. A confirmed but unverified reversal moves once. An uncertain reversal blocks writes. A third revision stays untouched. The next confirmed edit clears redo. Reversals use the recorded bytes and recheck current ownership and evidence.

An early browser run exposed a project index refresh during undo. [Revision 19d02b2](https://github.com/EO7dev/Quil-Canvas/commit/19d02b2bbc8479c2e20d1cde278c59baf110debf) repeats inspection once only for a retired reviewed lease before reservation. The regression retires the index with unchanged and externally modified source. Only the unchanged case writes, exactly once.

## Local runs

A second intermittent refusal occurred when a background studio rescan competed with undo or redo. [Revision 2304a3a](https://github.com/EO7dev/Quil-Canvas/commit/2304a3a5d36bef8d42c89a294aae894378f5171c) defers that rescan and keeps external file notifications active. Five consecutive isolated Chromium runs verified both reversals. The final build and 218 distinct tests passed with no skips, including 199 unit tests, 16 coordination tests and 3 hybrid browser tests. Earlier M10 runs also exercised coordination and subprocess recovery, real MCP stdio pairing, runtime and state checks, native mixed-property history, Vite instance and page matrices, visual scopes and the strict 10,000-element benchmark. The local browser adapter initially ran out of windows during independent reloads. Reruns with enough windows passed without changing assertions or timeouts.

The browser fixture uses a controlled proposal and private host handoff. Full agent-to-studio release qualification, instrumented external attachments for reviewed editing, multiple simultaneous changes, general state-specific writes, Next.js, Windows and macOS remain outside this result. M09 publication can still briefly expose a missing pathname.
