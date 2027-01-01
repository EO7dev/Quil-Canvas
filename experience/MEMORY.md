# Find the closest experience

Start with the decision you face. Read one account, name a condition that differs today and test it before borrowing the fix. [Failure symptoms](failures/README.md) · [Decisions](DECISION-INDEX.md) · [Principles](PRINCIPLES.md)

| Task | Question | Procedure |
|---|---|---|
| [production engineering](01-production-engineering/README.md) | When the process dies after writing | [Diagnose a missing undo or a lost reply](playbooks/recovery.md) |
| [design software](02-design-software/README.md) | What a ten-pixel drag means | [Profile a gesture without losing the edit](playbooks/interaction.md) |
| [code native editing](03-code-native-editing/README.md) | Which 300 belongs to this card? | [Profile a gesture without losing the edit](playbooks/interaction.md) |
| [runtime and frameworks](04-runtime-and-frameworks/README.md) | Which application produced this proof? | [Separate startup, compilation and proof](playbooks/framework.md) |
| [performance](05-performance/README.md) | What is on the path from input to a frame? | [Profile a gesture without losing the edit](playbooks/interaction.md) |
| [user experience](06-user-experience/README.md) | Count the work the user has to repeat | [Observe a first edit without coaching](playbooks/onboarding.md) |
| [agent integration](07-agent-integration/README.md) | Follow a proposal all the way back to disk | [Reproduce a blank comparison and check the merge](playbooks/drafts.md) |
| [testing and verification](08-testing-and-verification/README.md) | Make a failure distinguish two explanations | [Separate startup, compilation and proof](playbooks/framework.md) |
| [architecture](09-architecture/README.md) | Put state where it can outlive the view | [Diagnose a missing undo or a lost reply](playbooks/recovery.md) |
| [product judgment](10-product-judgment/README.md) | Choose a demo that can disprove the promise | [Observe a first edit without coaching](playbooks/onboarding.md) |

## Accounts in recording order

IDs are stable references. Follow-up accounts group related investigations. Their numbering does not indicate commit order. [Evidence status](EVIDENCE.md)

| Account | Status | Search terms |
|---|---|---|
| [E001 · One complete resize beat dozens of superficial controls](experiences/E001-one-complete-resize-beat-dozens-of-superficial-controls.md) | Observed | prototype, vertical slice, feature scope, interface boundaries |
| [E002 · The right number was not proof of the right owner](experiences/E002-the-right-number-was-not-proof-of-the-right-owner.md) | Observed | source provenance, CSS, identity, scope, negative controls |
| [E003 · Transform chains and runtime abstractions changed ownership](experiences/E003-transform-chains-and-runtime-abstractions-changed-ownership.md) | Observed | compiler, source maps, aliases, CSS modules, Tailwind, React props |
| [E004 · Watchers missed changes that invalidated a permission](experiences/E004-watchers-missed-changes-that-invalidated-a-permission.md) | Observed | staleness, filesystem, caching, dependency invalidation, workspace boundaries |
| [E005 · Discovery, launch, attachment and execution were different rights](experiences/E005-discovery-launch-attachment-and-execution-were-different-rights.md) | Observed | process lifecycle, trust boundary, permission, MCP |
| [E006 · A mounted node was not a durable identity](experiences/E006-a-mounted-node-was-not-a-durable-identity.md) | Observed | DOM recycling, logical identity, asynchronous responses, UI events |
| [E007 · Reproducible state was not arbitrary control of app logic](experiences/E007-reproducible-state-was-not-arbitrary-control-of-app-logic.md) | Observed | state playback, synthetic fixtures, restore, side effects, safety |
| [E008 · A valid CSS value could still produce the wrong layout](experiences/E008-a-valid-css-value-could-still-produce-the-wrong-layout.md) | Observed | layout, simulation, fixed/relative values, performance |
| [E009 · 150 preview changes should equal one durable edit](experiences/E009-150-preview-changes-should-equal-one-durable-edit.md) | Observed | gesture, idempotency, cancellation, lifecycle, uncertainty |
| [E010 · Undo broke after our own correct save](experiences/E010-undo-broke-after-our-own-correct-save.md) | Observed | background races, HMR, stale selection, recovery, history |
| [E011 · A width proof could be substituted for height](experiences/E011-a-width-proof-could-be-substituted-for-height.md) | Observed | contract, type safety, property identity, cross-boundary validation |
| [E012 · 199 failures were two architectural problems](experiences/E012-199-failures-were-two-architectural-problems.md) | Observed | root cause clustering, framework adapter, real Next.js, matrix tests |
| [E013 · Webpack success concealed a Turbopack and custom-config gap](experiences/E013-webpack-success-concealed-a-turbopack-and-custom-config-gap.md) | Observed | compilers, false verification, config provenance, CI |
| [E014 · AI produced a candidate, not an authorization](experiences/E014-ai-produced-a-candidate-not-an-authorization.md) | Observed | AI assisted engineering, provenance, approvals, minimal patch |
| [E015 · Compare-and-rename had a lost-update race](experiences/E015-compare-and-rename-had-a-lost-update-race.md) | Observed | transaction, filesystem, TOCTOU, crash recovery, external writer |
| [E016 · Saved, verified and recoverable were different facts](experiences/E016-saved-verified-and-recoverable-were-different-facts.md) | Observed | durability, verification, uncertain outcome, history, truthful status |
| [E017 · Successful synthetic deployment wasn't real release qualification](experiences/E017-successful-synthetic-deployment-wasn-t-real-release-qualification.md) | Observed | deployment, connector, environment, OS, capability, evidence |
| [E018 · Fast engine probes did not guarantee a smooth canvas](experiences/E018-fast-engine-probes-did-not-guarantee-a-smooth-canvas.md) | Observed | performance, latency, virtual artboards, user research, UX |
| [E019 · Drafts worked alone but blanked in parallel](experiences/E019-drafts-worked-alone-but-blanked-in-parallel.md) | Observed | concurrency, Vite, optimizer, 504, independent sessions, shared dependencies, resource contention, parallel load. |
| [E020 · The file changed but Code said no edits](experiences/E020-file-changed-but-code-said-no-edits.md) | Observed | multiple write producers, agent merge, event ledger, missing UI history, observable truth, incomplete integration test. |
| [E021 · A correct write still lacked render proof](experiences/E021-render-proof-was-pending-even-after-correct-write.md) | Unresolved | saved-unverified, delayed resources, font loading, false success, render verification, usability. |
| [E022 · A click locked the whole editor](experiences/E022-selection-and-dialog-locking.md) | Observed | selection, React, focus, dialog, latency |
| [E023 · A padding change had two deadlines](experiences/E023-numeric-preview.md) | Verified | gesture, preview, debounce, sequence, commit, input |
| [E024 · The stopwatch included the test driver](experiences/E024-latency-clocks.md) | Observed | p95, latency, preview, profiling, frame, Chromium |
| [E025 · Two drafts had to survive the same load schedule](experiences/E025-parallel-preview-recovery.md) | Verified | parallel, Vite, 504, React, mount, retry, cache |
| [E026 · The merge needed a second witness](experiences/E026-merge-history.md) | Verified | Code, merge, history, reversal, extra.css, snapshots |
| [E027 · Passing a rerun left the cause open](experiences/E027-next-retries.md) | Unresolved | Next.js, Turbopack, webpack, saved-unverified, align-self, align-items, timeout |
| [E028 · Correct undo still interrupted every edit](experiences/E028-undo-without-reselection.md) | Observed | undo, redo, HMR, HTTP 400, selection, history, focus |
| [E029 · The previous card still owned the property menu](experiences/E029-inspector-race.md) | Observed | automation, stale inspector, balance card, race, property menu |
| [E030 · A selected edit could still be loading](experiences/E030-interrupted-diff.md) | Observed | diff, outage, Code review, selected edit, patch, retry |
| [E031 · The imported theme and the opaque font were different problems](experiences/E031-imported-global-owner.md) | Observed | imported CSS, Vite source maps, Tailwind, shadcn, opaque CSSOM, ownership |
| [E032 · A batch needed the same honesty as a one-file write](experiences/E032-group-capture-recovery.md) | Verified | grouped journal, exclusive publication, external writer, kill recovery |
| [E033 · A correct preview was not a settled frame](experiences/E033-settled-global-render.md) | Verified | CSS transitions, delayed fonts, HMR, compiler generation, read-only verification |
