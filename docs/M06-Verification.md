# M06 · Live padding verification

> Historical snapshot from PR #68. Pending checks and issue status below describe that revision only. See [current connector verification](Connect-Verification.md) for later local results.

**Implementation revision:** [`d30439314be417c69d677040c59452aebcb1fcfc`](https://github.com/EO7dev/Quil-Canvas/commit/d30439314be417c69d677040c59452aebcb1fcfc). **Baseline:** merged M05 `237721deb08da516469c79cfdf726de78fb58153`. **Contract:** 0.12, retaining explicitly supported 0.11 operations. Related: [plan](M06-Plan.md), [issue #6](https://github.com/EO7dev/Quil-Canvas/issues/6), [PR #68](https://github.com/EO7dev/Quil-Canvas/pull/68).

## Execution evidence

Local build/type checking passed, with **97/97 unit tests**, **7/7 coordination tests**, and the four focused local authentication/scope/shutdown tests passing. The full browser and platform matrix for this implementation revision is being collected from [Engine release verification](https://github.com/EO7dev/Quil-Canvas/actions/runs/51358712906) and [Windows runtime ownership](https://github.com/EO7dev/Quil-Canvas/actions/runs/51358712984). This section must be updated with completed results before handoff.

Browser execution uses Chromium in GitHub Actions on Ubuntu with Node 24. Windows ownership runs separately on Windows. Local Chromium installation was unavailable, so local build/unit results alone are not evidence of browser behavior.

## Delivered workflow and architecture

In an imported React/Vite application, select **Padding → Adjust padding live**, choose an eligible scope, then enter a whole pixel value, use arrow keys, drag the inspector scrubber, or drag the canvas padding handle. Numeric Apply/Enter or pointer release commits one source transaction. Escape, Cancel, pointer cancellation and unexpected capture loss cancel before persistence. Undo/redo use the same guarded source writer.

The browser sends only intent, opaque identities, scope, sequence and absolute values. The Node controller owns source authority and command state. A private guest stylesheet changes the selected mount during the draft; source stays unchanged. The source proposal shows the intended eventual scope. Before saving, Quil removes that stylesheet, rechecks the frozen context and source, runs M05 validation, and submits through the existing coordinator. Render verification occurs afterward and cannot use the temporary draft as evidence.

The coordinator remains the only writer and recovery journal. Command metadata extends that journal with bounded forward/inverse patches and identity. Legacy visual edits and cooperative MCP writes share its ownership gate. Unresolved restoration or recovery also blocks those mutation entry points. Persisted source transactions are reconciled immediately after host restart; in-memory recovery blocks survive catalog rediscovery within that host. Read-only queries, cleanup retry and shutdown remain available.

## Source and scope matrix

| Source case | Scope exercised | Evidence |
| --- | --- | --- |
| Static React component with a literal padding default and supported instance override | Instance | Real browser numeric/scrubber/canvas gestures, reload, unaffected route and explicit compact override; real-writer exact inverse history. |
| Same React component on multiple routes | Page | 150 numeric updates; no source write during preview; one save; Checkout-like route changes while the other route and compact override remain unchanged; undo/redo restores exact source. |
| Same React component default | Global | Real browser reload of both routes; explicit compact override remains 8px; exact source/undo/redo/journal assertions. Repeated mounts correctly remain saved-unverified when no unique render check exists. |
| Unconditional CSS Module padding declaration | Proven shared/global scope | Real browser checks advertised scope, preserved explicit compact-class override, both-route reload and undo. Host tests verify the same writer and exact inverse bytes. |
| One mounted React component with a unique source target | Global | Actual rebuilt browser must establish verified/matched, bound to the saved file and revision, with no remaining preview stylesheet. |

These fixtures establish the supported paths; they do not authorize a scope when the resolver cannot prove it in another application. Drafts affect only the selected mounted element even for page/global scope. Source expansion takes effect after save and rebuild.

## Coverage by boundary

| Boundary | Assertions and fault injection | Primary tests |
| --- | --- | --- |
| Ordering and duplicate requests | 150 absolute updates; delayed identical duplicates; conflicting payload reuse; wrong commit sequence; simultaneous duplicate completion; newest accepted value; one journal transaction and one history entry. Duplicate requests cannot revive a retired command. | [Host commands](../tests/commands.test.mjs), [guest preview](../tests/command-preview.mjs), [browser workflow](../tests/live-commands.mjs) |
| User cancellation | Escape, Cancel, pointercancel, unexpected lost capture, cancellation during preparation, delayed begin response, no-op return to starting value. Source/history remain unchanged and the owned stylesheet is removed. | [Browser workflow](../tests/live-commands.mjs), [host commands](../tests/commands.test.mjs) |
| Context invalidation | Selection, viewport, layout/DOM, native pointer state, source context, CSS pin/state substitutions, frame/session changes and disposal cannot retain authorization. Real native hover is preserved when it invalidates a command. | [Guest preview](../tests/command-preview.mjs), [frame](../tests/command-frame.test.mjs), [host commands](../tests/commands.test.mjs) |
| Cleanup and shutdown | Drop real restoration acknowledgements, then explicitly retry cancellation. Inject guest stylesheet-removal failure and require RESET_FAILED. Host shutdown must receive cleanup acknowledgement before closing the authenticated transport. | [Browser workflow](../tests/live-commands.mjs), [guest preview](../tests/command-preview.mjs), [private channel](../tests/command-channel.test.mjs) |
| Competing work and source conflicts | Cooperative writer contention; source/dependency changes before final persistence; external writes preserved; stale history refuses without moving its cursor; blocked recovery applies to legacy/MCP mutation routes. | [Host commands](../tests/commands.test.mjs), [coordination](../tests/coordination.mjs), [browser workflow](../tests/live-commands.mjs) |
| Lost or malformed transport | Wrong target/session/action/sequence/value, late replies, throwing frame listeners, missing acknowledgement, malformed requests, old protocol version, foreign origin and credentials. Recovery uses the original command ID. | [Private channel](../tests/command-channel.test.mjs), [frame](../tests/command-frame.test.mjs), [transport](../tests/command-transport.test.mjs), [browser workflow](../tests/live-commands.mjs) |
| Persistence interruption | Actual writer/journal with faults before/after staging and rename, lost save reply, failed journal finalization, pending records after restart, unchanged/confirmed-saved/third-revision classification, malformed metadata. No automatic second save. | [Host commands](../tests/commands.test.mjs), [transactions](../tests/transaction.test.mjs), [coordination](../tests/coordination.mjs) |
| History recovery | Known save followed by history-recording failure retains a real receipt and blocks mutations; host restart replays durable history. Fresh registries and renewed file/project IDs rebind history without carrying forward old render verification. | [Host commands](../tests/commands.test.mjs) |
| History after own rebuild | Direct Undo/Redo after an own save can recover missing selection only through the current history request and exact leased source/parent/index/count/value binding. Explicit selection, mode or navigation changes revoke automatic restoration. Guest capability and source-proof binding are checked independently. | [Host commands](../tests/commands.test.mjs), [private channel](../tests/command-channel.test.mjs), [share guard](../tests/command-share.test.mjs), [frame](../tests/command-frame.test.mjs), [browser workflow](../tests/live-commands.mjs) |
| Undo/redo | Exact BOM, CRLF, Unicode, comments and unrelated bytes; introduced instance/page overrides; global defaults; CSS Modules; duplicate history requests; multiple entries; failed new edits retain redo; successful new edits clear it; external conflicts preserve cursor. | [Host commands](../tests/commands.test.mjs), [browser workflow](../tests/live-commands.mjs) |
| Render success and recovery | Real unique mount must reach verified. Withhold the identified private verification reply only after source and journal are durably saved; require saved-unverified, retained receipt/history/status, then real verify-again reaches verified with identical source/journal and no extra begin/commit. Managed and legacy value overlays cannot satisfy render checks. | [Browser workflow](../tests/live-commands.mjs), [guest preview](../tests/command-preview.mjs) |
| M05 follow-ups | Actual geometry and sibling order at 390/768/1440; failed layout simulation restoration leaves source unchanged and reports RESET_FAILED; strict 10,000-element performance budgets remain enabled. | [Layout follow-ups](../tests/layout-followups.mjs), [layout performance](../tests/layout-performance.mjs) |

The 150-update coverage includes numeric UI, host and guest protocol paths. Pointer cases exercise eight move steps at 100% and 50% zoom and verify the same command/persistence boundary; they are not described as a 150-event pointer benchmark.

Host command tests use real temporary source files, the coordinator and its journal, with simulated private browser callbacks for targeted failure injection. Actual rebuilt-render evidence comes from the dedicated Chromium suites. These are complementary coverage layers.

## Recovery outcomes

| Observed outcome | Preserved facts | Required next action |
| --- | --- | --- |
| Preparing | Registered command identity; no accepted draft value yet | Query status or cancel an edit. A late begin reply cannot reopen a cancelled command. |
| Cancelled/no-op before persistence | Original source, no new history entry, application state and unrelated styles | Continue once owned-preview cleanup is confirmed. |
| RESET_FAILED | Desired value and command identity; source has not been saved by that draft | Retry restoring padding. If the guest itself experienced a restoration failure, reload that preview document before another edit. |
| Source/context conflict | External changes, desired value and history cursor | Review the new context and start a fresh authorized command. |
| Lost commit reply | Original command identity; outcome initially unknown | Query status. A known saved receipt must be returned without another transaction. |
| Saved-unverified | Durable source receipt and history entry | Fix the rendering/connection issue and verify again, or use guarded history when available. This is not a failed save. |
| Saved-unverified with RECOVERY_REQUIRED | Durable source receipt; journal needed for history reconstruction | Restart the local host. New source mutations and history remain blocked; verify-again cannot repair history recording. |
| Unknown third source revision | Current disk bytes and unresolved transaction evidence | Resolve the source/journal conflict before further writes. No automatic overwrite or replay. |

## Defects found during verification

The CI checkpoints exposed these causes in the new browser suite:

- A reload helper closed its temporary page before its asynchronous read finished. Awaiting the read fixes that helper lifecycle without changing its assertions.
- Releasing a canvas handle removed its hit target before validation, exposing the application to native hover. The same inert handle now remains at its captured screen rectangle until completion. Real context validation remains strict; a separate guest test confirms actual native hover still invalidates a draft.
- HMR cleared selection mode and hid the recovery panel. Padding status, desired value and errors now remain visible independently of selection mode, with stable sidebar geometry.
- Immediate undo after a shared saved-unverified edit claimed a dirty registry before refreshing it. The controller now reserves preparation, refreshes the lease, then claims ownership.
- Subsequent browser runs isolated a separate undo problem: own HMR/full reload cleared selection before the history check. The guarded history lookup now re-establishes the exact recorded target only with current own-save continuity, then recaptures and validates it. Direct Undo/Redo assertions remain intact; the tests do not insert a manual reselect to hide this defect.

Review also identified shutdown revoking transport before cleanup acknowledgement, inspection reads occupying the cleanup channel, post-save history recording losing truthful recovery state, and terminal recovery states reopening other writer entry points. Dedicated tests cover their fixes. Existing test files and assertions were not rewritten or weakened; the new command suites are additive.

## Explicit limits

- This slice supports existing uniform integer pixel padding in the base rule. It does not complete independent edges/axes, margins, arbitrary units/tokens, conditional live padding, layout repositioning, or the broader editor toolkit.
- Active registered scenarios and pinned CSS states are refused for this live base edit. The existing discrete state/responsive tools remain separate.
- A saved shared edit can remain unverified when no unique current render target exists. A retry cannot manufacture missing uniqueness or prove unvisited routes/states.
- Live-padding history is separate from legacy visual-edit and cooperative-agent history. Intervening edits can correctly produce HISTORY_CONFLICT.
- Automatic selection recovery applies only to the mounted studio's own save/rebuild. After deliberate selection/mode/navigation changes or reopening the studio, select the intended current element before requesting history; restored journal data alone cannot authorize changing the user's selection.
- Pre-persistence draft IDs, cancellation tombstones and document-local restoration failures are kept in memory. The source journal reconstructs persisted command identities/history and unresolved source transactions, not abandoned draft UI state. Abrupt disconnect cleanup relies on the guest watchdog and a new host session requires fresh authorization.
- Browser tests exercise real HMR, lost verification replies and stale context. Some compile-failure/inactive/missing-frame outcome variants and crash/restart cases use lower-layer fault injection or existing runtime/state tests; they are not all separate new browser fault fixtures.
- Each visual transaction changes one file. Multi-file atomic edits remain deferred.

Issue #6 remains open for review of this evidence and the implementation. Broader controls remain listed separately in the [editor toolkit](Editor-Toolkit.md) and [editor scope](Editor-Scope.md).
