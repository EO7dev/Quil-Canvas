# Engineering experience library

21 case-based memories from Quil-Canvas. Each preserves the situation, failed approach, alternative, observed outcome, transfer cues, exceptions and original evidence. Unlike rules or a coding prompt, these entries are examples to reason from. Retrieve the closest episodes by failure shape, compare similarities and differences to the current situation, and update conclusions when new evidence contradicts them.

No assumption that a historical test result establishes current release readiness.

## Experience catalogue

- **E001: One complete resize beat dozens of superficial controls** — prototype, vertical slice, feature scope, interface boundaries. [Read account](experiences/E001-one-complete-resize-beat-dozens-of-superficial-controls.md).
- **E002: The right number was not proof of the right owner** — source provenance, CSS, identity, scope, negative controls. [Read account](experiences/E002-the-right-number-was-not-proof-of-the-right-owner.md).
- **E003: Transform chains and runtime abstractions changed ownership** — compiler, source maps, aliases, CSS modules, Tailwind, React props. [Read account](experiences/E003-transform-chains-and-runtime-abstractions-changed-ownership.md).
- **E004: Watchers missed changes that invalidated a permission** — staleness, filesystem, caching, dependency invalidation, workspace boundaries. [Read account](experiences/E004-watchers-missed-changes-that-invalidated-a-permission.md).
- **E005: Discovery, launch, attachment and execution were different rights** — process lifecycle, trust boundary, permission, MCP. [Read account](experiences/E005-discovery-launch-attachment-and-execution-were-different-rights.md).
- **E006: A mounted node was not a durable identity** — DOM recycling, logical identity, asynchronous responses, UI events. [Read account](experiences/E006-a-mounted-node-was-not-a-durable-identity.md).
- **E007: Reproducible state was not arbitrary control of app logic** — state playback, synthetic fixtures, restore, side effects, safety. [Read account](experiences/E007-reproducible-state-was-not-arbitrary-control-of-app-logic.md).
- **E008: A valid CSS value could still produce the wrong layout** — layout, simulation, fixed/relative values, performance. [Read account](experiences/E008-a-valid-css-value-could-still-produce-the-wrong-layout.md).
- **E009: 150 preview changes should equal one durable edit** — gesture, idempotency, cancellation, lifecycle, uncertainty. [Read account](experiences/E009-150-preview-changes-should-equal-one-durable-edit.md).
- **E010: Undo broke after our own correct save** — background races, HMR, stale selection, recovery, history. [Read account](experiences/E010-undo-broke-after-our-own-correct-save.md).
- **E011: A width proof could be substituted for height** — contract, type safety, property identity, cross-boundary validation. [Read account](experiences/E011-a-width-proof-could-be-substituted-for-height.md).
- **E012: 199 failures were two architectural problems** — root cause clustering, framework adapter, real Next.js, matrix tests. [Read account](experiences/E012-199-failures-were-two-architectural-problems.md).
- **E013: Webpack success concealed a Turbopack and custom-config gap** — compilers, false verification, config provenance, CI. [Read account](experiences/E013-webpack-success-concealed-a-turbopack-and-custom-config-gap.md).
- **E014: AI produced a candidate, not an authorization** — AI assisted engineering, provenance, approvals, minimal patch. [Read account](experiences/E014-ai-produced-a-candidate-not-an-authorization.md).
- **E015: Compare-and-rename had a lost-update race** — transaction, filesystem, TOCTOU, crash recovery, external writer. [Read account](experiences/E015-compare-and-rename-had-a-lost-update-race.md).
- **E016: Saved, verified and recoverable were different facts** — durability, verification, uncertain outcome, history, truthful status. [Read account](experiences/E016-saved-verified-and-recoverable-were-different-facts.md).
- **E017: Successful synthetic deployment wasn't real release qualification** — deployment, connector, environment, OS, capability, evidence. [Read account](experiences/E017-successful-synthetic-deployment-wasn-t-real-release-qualification.md).
- **E018: Fast engine probes did not guarantee a smooth canvas** — performance, latency, virtual artboards, user research, UX. [Read account](experiences/E018-fast-engine-probes-did-not-guarantee-a-smooth-canvas.md).

- **E019: Drafts worked alone but blanked in parallel** — concurrency, optimizer 504, isolation. [Read account](experiences/E019-drafts-worked-alone-but-blanked-in-parallel.md).
- **E020: File changed but Code said no edits** — divergent write producers, ledger, missing UI history. [Read account](experiences/E020-file-changed-but-code-said-no-edits.md).
- **E021: Render proof was pending after correct write** — delayed dependencies, truthful outcome, restoration usability. [Read account](experiences/E021-render-proof-was-pending-even-after-correct-write.md).

## Finding a relevant past experience

- **Unknown source or identity:** E002, E003, E004, E006.
- **Trust or external execution:** E005, E007, E014, E017.
- **Preview and state:** E007, E008, E009, E010, E018.
- **Extending features:** E001, E011, E012, E013.
- **Concurrent or ambiguous effects:** E004, E009, E010, E015, E016, E019, E020.
- **Verification, delivery and resource cost:** E012, E013, E017, E018, E021.

## A useful recall pattern

When an engineering problem occurs, look for a similar symptom or violated invariant. Read the relevant episode, especially its conditions. Form a hypothesis, check it against the actual code and current evidence, test the smallest decisive experiment, and preserve what it teaches. A situation may combine multiple experiences; it may also have a new root cause. Do not apply an old intervention automatically.

## Adding future experience

New entries can use the same structure: concrete situation; attempted approaches; observed failure or success; changed mechanism; measurable outcome; applicability; limitations; evidence and date. Keep counterexamples and unresolved results alongside successes. A previous lesson may be revised by later evidence, without erasing the original event.

[Follow-up accounts and evidence updates](MEMORY.md)
