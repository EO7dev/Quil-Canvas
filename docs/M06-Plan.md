# M06 · Live command lifecycle

**Refined 23 December 2026.** Baseline: merged M05 at `237721deb08da516469c79cfdf726de78fb58153`, contract 0.11. This work extends the contract to 0.12. [Issue #6](https://github.com/EO7dev/Quil-Canvas/issues/6) tracks delivery. The broader product sequence remains [IXDE Stage B](IXDE-Plan.md#5-delivery-sequence-reuse-the-existing-engine).

## Goal and first acceptance slice

A designer can select an element in a real imported React/Vite application, choose a proven scope, adjust existing uniform integer pixel padding from 16 to 24, see the live result without writing source, cancel safely or save once, then undo and redo. A lost reply, stale selection, IDE edit, interrupted write or failed rebuild must never produce a false saved/verified message or overwrite unrelated work.

The first live property is `padding` in the base rule. Reuse the source forms and instance/page/global choices already proved by the static React and CSS Module resolver. Return an actionable refusal for asymmetric padding, expressions, unsupported units, tokens without a proven transform, unknown/ambiguous ownership and unsupported conditional contexts. Do not convert an unsupported value to zero. Preserve existing discrete visual edits, state preview, scenario playback, Tailwind/CSS-in-JS/Next profiles and the bundled demo.

M06 supplies the command lifecycle across existing M04/M05 and M07–M10 paths. It does not declare all editor-toolkit controls, responsive/state-specific live edits, motion editing or multi-file visual transactions complete. Those controls must adopt this same lifecycle as separate vertical slices.

## Architectural fit

| Responsibility | Existing boundary and M06 change |
| --- | --- |
| User intent | `LivePreview` owns the command across inspector/selection remounts. Inspector number entry, arrows and scrubber/spacing handle submit absolute padding values. No browser path, patch, source offset or replacement text is accepted. |
| Local authority | A new host command controller binds capability, command ID, selected project, preview session, target, scope and frozen source. Authenticated `StudioRuntime.command` extends the browser/Node RPC. Status and duplicate recovery remain readable during persistence. |
| Live rendering | A private guest command preview uses an owned temporary stylesheet. It preserves authored inline shorthand/longhands and the separate CSS interaction-state pin. It cannot grant permission to write. |
| Source transformation | Reuse `runtime/visual.mjs` and its static React/CSS Module source strategies. Derive every proposal from the frozen starting source. Preserve explicit overrides and untouched bytes. |
| Validation | Reuse the existing M05 source/layout evidence and write guard. Restore the command's temporary value first, establish a fresh proof against the frozen semantic target, then validate the proposed source. The command's overlay cannot establish render success. |
| Persistence | `runtime/coordination.mjs` remains the single writer for visual and cooperative MCP edits. Extend its reservation/journal with command ownership and bounded forward/inverse patch metadata; do not create a second writer or journal. |
| History and recovery | Reconstruct settled command outcomes/history from the same journal. Undo/redo compare exact expected source revision and patch bytes, then use the same authorization and persistence boundary. Reverification is read-only. |
| Compatibility | New command RPC uses protocol 0.12. Explicitly retain 0.11 for existing operations; never infer support from a timeout. The guest advertises its managed padding-draft capability. |

Source mapping, layout assessment, disk persistence and rendered evidence remain separate claims. Mounted-only evidence does not prove unvisited routes or states. Shared edits without unique current render evidence can remain saved-unverified; retrying verification does not create missing target uniqueness.

The temporary draft affects only the selected mount, including page/global edits. The proposed source diff describes the wider change that will take effect after save. Active registered scenarios and CSS state pins are refused for this first base-padding control and remain intact. Live-padding history does not absorb legacy visual edits or cooperative agent writes; their later changes can produce a guarded history conflict.

## Lifecycle and invariants

1. **Capabilities.** Inspect the selected live mount, source revisions, uniform current value and supported scopes. Issue a bounded, expiring, project/session-bound capability. A capability is not a write receipt. Inspection failures and unsupported edits have distinct actionable errors.
2. **Begin.** Reserve a `preparing` command while collecting fresh source evidence; this phase does not claim an accepted draft value. An explicit scope selection freezes the authorized source transformation, dependency revisions, target identity, semantic state, viewport and starting geometry. Claim one active mutation for the project, including against cooperative agent writes. Reads remain available. A second owner receives `BUSY`.
3. **Update.** Accept absolute bounded integer values with monotonic sequence numbers. Compute source preview from the frozen baseline, not the previous draft. Identical duplicates replay the known result; conflicting payloads for an already-used identity receive `ID_REUSED`. Delayed updates cannot replace the newest accepted value or revive a finished command.
4. **Cancel.** Escape, pointer cancellation, unexpected lost capture, navigation, selection invalidation or disposal removes only the owned preview and retires the command. Known external changes are preserved and reported as stale. An unverifiable cleanup produces `RESET_FAILED` and blocks further edits. Retry cancellation to obtain the cleanup acknowledgement; a document that experienced a genuine guest restoration failure requires a reload before editing resumes. Before persistence, cancellation produces zero source writes and zero history entries. Host shutdown preserves the authenticated inspection channel until cleanup settles.
5. **Commit.** Commit only the latest accepted sequence. Stop further updates; restore the preview; verify the frozen semantic context and source; run fresh M05 checks; submit one coordinated write. Duplicate completion requests share the same operation/result. Returning to the original value is a no-op with no write/history. Cancellation after persistence starts reports pending or the real outcome, never a fabricated rollback.
6. **Verify.** Check the saved revision and expected appearance after HMR with the value preview removed. Missing, inactive, moving, ambiguous or mismatched render evidence is saved-unverified. A verification failure does not erase the durable receipt or undo entry. `verifyAgain` cannot submit source.
7. **Recover.** On a lost response, keep the same command ID and desired value; ask status before any new write. Reconcile journal before/after hashes. Known saved/unchanged outcomes are replayable; a third disk state requires recovery. Reconnecting/restarting reconstructs persisted command outcomes and settled history without replaying an edit. Pre-persistence drafts and cancellation tombstones remain in memory, rather than being written to the source journal; abrupt disconnect cleanup uses the guest watchdog. A known durable save followed by history-recording failure retains its receipt as saved-unverified with `RECOVERY_REQUIRED`; restart the local host to replay the durable journal before more edits/history. Reverification cannot repair that history failure. Do not treat a new document as proof for an old receipt automatically.
8. **Undo/redo.** Give each history action its own command ID. Guard the expected file revision, source bytes, active project and currently supportable validation. If Quil's own save/rebuild cleared selection, the studio may authorize recovery only for the current history request while its own-save continuity remains intact. The host supplies exact current source/parent references and recorded position/count/value bindings; an explicitly capable guest must find one unambiguous target before restoring selection. Recapture and revalidate the result through the same source and M05 guards. Explicit selection, mode or navigation changes revoke automatic recovery. Move the history cursor only on a known durable save. External edits cause `HISTORY_CONFLICT`; source and cursor remain unchanged. A new edit after undo invalidates the redo branch only after its save succeeds.

All command-specific outcomes carry command identity; successful command API result variants carry history counts. Capability and history reads do not require a command ID. The UI distinguishes preparing, editing, saving/verifying, unchanged, rejected, uncertain, saved-unverified and verified. Read-only status cannot create transactions. Old-session events, failed UI listeners and transport failures must not change authoritative disk outcomes.

## User workflow

Select **Padding → Adjust padding live**, review the eligible source scopes, and select one. The numeric control supports arrow keys and explicit Apply/Enter. A scrubber/spacing handle previews throughout the gesture and commits on release. Escape and Cancel restore the original appearance. Intentional pointer-capture release after pointer-up must not cancel a completed edit; unexpected capture loss must cancel.

Keep the desired value visible and retain the same command identity internally through network failures. The recovery panel stays visible when hot reload clears selection. Keep the canvas handle's hit target stable through final validation so releasing it cannot change native hover underneath. Show a pending check or a saved-but-unverified result with an actionable recovery button. Make undo/redo availability reflect the authoritative history. Do not enable a new mutation while the previous outcome is unknown. Do not clear real application state or a CSS preview pin to make a check pass.

## Required verification matrix

| Boundary | Required cases and assertions |
| --- | --- |
| First full edit | Real imported React/Vite fixture, 16→24 draft; source unchanged during draft; one write and history entry on release; correct reload result; explicit compact override and unaffected route preserved for any advertised scope. Numeric and pointer entry share the lifecycle. |
| Ordering/idempotency | 150 updates, delayed/duplicate updates, conflicting duplicate payload, stale sequence commit, double completion, concurrent completion/status/cancel. Latest accepted value wins; one durable transaction; no resurrection. |
| Inputs/authority | Malformed UUID/sequence/value, fractional/NaN/out-of-range value, wrong property, unknown fields, forged or expired capability, scope substitution, changed project/session, arbitrary path/patch. No writer call on rejection. |
| Cancellation | Escape, Cancel, pointercancel, unexpected lostpointercapture, selection/remount, route, viewport, app state, scenario, source/dependency changes, disconnect/disposal. Exact owned-overlay cleanup, original authored styles preserved, zero writes/history before persistence. |
| Conflicts | Competing visual/cooperative MCP mutation; external source edit between begin and commit, between validation and rename, before undo/redo. Preserve external bytes, desired intent and history cursor. |
| Persistence/recovery | Failure before staging, after staging, after rename, lost HTTP reply, duplicate replay, host restart with pending/saved journal, unexpected third disk revision, malformed journal metadata. No false rollback or second save. |
| History | Multiple edits; undo/redo round trip exact source bytes; duplicate history action; empty history; external conflict; new edit after undo; failed new edit retains redo; restart reconstruction. |
| Render evidence | Own overlay removed before final validation and render check; HMR wait, compile failure, mismatch, inactive context, missing frame and retry. Saved-unverified retains receipt/history; reverify adds zero writes. |
| Existing boundaries | Preserve M05/inspection/native states/scenarios/mapping/visual/coordinator/runtime/Next/Windows regression gates and strict layout performance budgets. Add the narrow M05 390/768/1440 geometry/sibling-order matrix and a direct layout restoration-failure regression. |

Tests must assert user-visible outcome, precise fault, source preservation, preview cleanup, durable transaction count and history count where relevant. Fault injection belongs at the failing boundary. Do not rewrite assertions to accept weaker behavior. Report unsupported scenarios as unsupported, never as passing verification.

## Delivery and closure

Implement and review on a separate branch, publish a draft PR, and run the full CI matrix. Record the exact tested commit, fixture, platform, test counts and outstanding limits in `M06-Verification.md` and the PR. Update issue acceptance with actual evidence; do not close it merely because the plan/contract is merged. Retain explicit follow-ups for controls and source patterns outside this slice.
