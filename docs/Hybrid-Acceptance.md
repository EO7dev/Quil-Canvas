# M08–M10 implementation and release gates

Applies to [hybrid editing](Hybrid-Editing.md) under [contract 0.13](../contracts/Quil-Engine-Contract.md). See [M08 local evidence and remaining release checks](M08-Verification.md). Unchecked items still require qualification. Retain earlier acceptance cases in [#8](https://github.com/EO7dev/Quil-Canvas/issues/8), [#9](https://github.com/EO7dev/Quil-Canvas/issues/9) and [#10](https://github.com/EO7dev/Quil-Canvas/issues/10). Audit the merged command path first. Reuse existing checks and demonstrate missing behavior with failing tests before extending it.

## M08 · Validate intent, proposed source and rebuilt outcome

- [x] Separate preview eligibility from write authorization. Validate bounded typed values, current identity, applicable condition, layout and restoration before preview. Remove draft styles and prove restoration before deriving final evidence. Block on uncertain restoration.
- [ ] Host validates both native and assisted plans. Reject unknown fields, duplicate IDs, wrong protocol, stale generations, expired approvals, mismatched files, substituted scope or property, extra statements, path escapes and changed dependencies. Reject non-minimal replacements. A parser success alone is insufficient. For a proposal outside a supported semantic check, require external review.
- [ ] Establish an assisted case where validation is simpler than synthesis. For example, allow a proposed substitution in a uniquely resolved static variant value only after proving the active branch, unchanged surrounding syntax, permitted tokens and affected callers. First inject an extra handler, then a shared-default edit and a hidden-state change. Each must yield zero tickets. If reach cannot be established, exercise review-only behavior and leave the automated gate open.
- [x] After diff review, issue one host-owned single-use ticket for the exact candidate, before bytes, dependencies, frozen intent set, protected checks, scope decisions and approval generation. Revoke on edits, cancellation before commit, selection changes or lost pairing. Never return the ticket to the agent.
- [ ] After save, require the actual receipt, observed build revision, clean remount, unique target and measured property or text for every intent. Check protected siblings, explicit overrides, registered states and viewport controls. For a breakpoint, test below, at and above. Record passed, failed and unchecked observations separately. A missing required check blocks verification. Never infer application logic correctness from pixels.
- [ ] Force a stale HMR event, failed compiler, unchanged old frame, provider timeout, target replacement and a draft overlay masking wrong source. Persisted bytes yield saved-unverified. Rechecking reads only. Correction requires a fresh proposal and approval.

## M09 · Persist one reviewed file and recover interruptions

See [M09 local results, supported scope and platform limits](M09-Verification.md). These checks cover the Linux host path. [Studio Apply](Hybrid-Apply-Verification.md) is limited to a single eligible instance change on an owned React/Vite preview. Broader qualification remains open.

- [x] Use the existing project serializer, canonical file reservation and private writer. Revalidate ticket, exact bytes, dependency versions, permissions and file identity at the last safe point. Prove native and assisted requests compete for the same reservation. Deny a second destination, create/delete or plan substitution before any write.
- [x] Persist versioned recovery data before replacement, including transaction, batch identity, exact before/after bytes, versions, inverse inputs and required checks. Protect local records. Do not persist reusable grants. Stage a sibling, flush, recheck, replace, confirm bytes, then publish a durable receipt. Surface platform race limits.
- [x] Inject disk-full, permission loss, external save, disconnect, cancel and process termination before staging, after journaling, around replacement and after receipt but before reply. A lost acknowledgment is not evidence of failure. Before commit, cancellation writes no source. After commit starts, reconcile first. Never blindly retry or roll back.
- [x] On restart, compare disk with the journal. Exact expected after bytes with sufficient transaction proof reconcile once. Proven pre-write abort leaves history unchanged. Ambiguous before bytes after possible replacement, third-party content, torn records or missing proof block affected writes pending explicit reconciliation. Preserve newer files. Test duplicate delivery and expired reservations.
- [x] Demonstrate older journals remain readable or enter safe recovery without overwriting data. No raw source in telemetry, error messages or agent traces by default.

## M10 · Reconcile history and protected decisions

See [M10 local evidence](M10-Verification.md) for the qualified host path. These checks apply to one reviewed change and supported native gestures. Wider release qualification is separate.

- [x] Keep preview undo separate. One confirmed native gesture or one confirmed single-file Apply creates one history entry, including saved-unverified. Use transaction identity for deduplication. Reconstruct the exact inverse from confirmed bytes and replacement lengths. Restore prior protected-decision metadata only for the corresponding confirmed revision.
- [x] Undo and redo use the same M08 and M09 path with fresh checks. Replay stored bytes without asking an agent to regenerate. Test mixed properties, text of different lengths, absent declarations, state pins, explicit overrides, older receipts and agent disconnect after save.
- [x] Simulate crash between receipt and history publication, repeated recovery and a lost undo response. Reconcile once. Failed or ambiguous writes never advance stacks. A confirmed but unverified reversal moves once and retains its warning. A new confirmed edit clears the redo branch.
- [x] Edit the same file externally between Apply and undo. Refuse stale replay, preserve external changes and offer comparison. External feature reviews create no Quil undo entries. An unrelated draft must survive a rejected operation without silent rebasing.

## Evidence for release

Run fixtures in real Chromium against an owned React/Vite session and a supported instrumented attachment. Include a plain attachment as a negative control. Use a real paired client for one end-to-end run and deterministic adversarial replies for fault injection. Keep existing regression, framework, performance and ownership checks. Qualify other platforms and Next configurations independently.

Record commit, environment, client, clean and dirty baselines, before/after diffs, build revision, measured controls, refusal reasons, receipt count and history position per case. Restart the app outside Quil and repeat the checks. Require zero unexpected writes and no false Verified result. Report skips, flakes, unvisited states and unavailable platforms explicitly. A mock-only run, screenshot, passing build or agent assertion cannot close a gate.
