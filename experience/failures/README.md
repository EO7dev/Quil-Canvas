# Diagnose by symptom

Start with one observation that would distinguish the alternatives. Preserve the failed attempt before resetting state.

| Symptom | First distinction to make | Evidence | Next step |
|---|---|---|---|
| Correct number, wrong card | Compare caller identities and explicit overrides, including repeated mounts | [E002](../experiences/E002-the-right-number-was-not-proof-of-the-right-owner.md) [E003](../experiences/E003-transform-chains-and-runtime-abstractions-changed-ownership.md) [E006](../experiences/E006-a-mounted-node-was-not-a-durable-identity.md) | [Scope](../decisions/scope.md) |
| Width looks right but height changed | Substitute a different property with the same value at the request boundary | [E011](../experiences/E011-a-width-proof-could-be-substituted-for-height.md) | [Gesture checks](../playbooks/interaction.md) |
| App resets while scrubbing | Count writes before release, inspect overlay cleanup and pointer capture | [E008](../experiences/E008-a-valid-css-value-could-still-produce-the-wrong-layout.md) [E009](../experiences/E009-150-preview-changes-should-equal-one-durable-edit.md) [E023](../experiences/E023-numeric-preview.md) | [Gesture checks](../playbooks/interaction.md) |
| Menu belongs to the previous selection | Check the inspector target before using a still-mounted field | [E022](../experiences/E022-selection-and-dialog-locking.md) [E029](../experiences/E029-inspector-race.md) | [Input timing](../playbooks/interaction.md) |
| A 504 leaves the second draft blank | Compare module responses with a mounted interaction under both loading orders | [E019](../experiences/E019-drafts-worked-alone-but-blanked-in-parallel.md) [E025](../experiences/E025-parallel-preview-recovery.md) | [Draft isolation](../playbooks/drafts.md) |
| Code reports no edits | Read the real bytes, identify the producer and query the session list | [E020](../experiences/E020-file-changed-but-code-said-no-edits.md) [E026](../experiences/E026-merge-history.md) | [Review history](../decisions/history.md) |
| Patch disappears on outage | Determine whether the selected patch had ever loaded | [E030](../experiences/E030-interrupted-diff.md) | [Review history](../decisions/history.md) |
| Undo disabled after HMR | Separate a retired binding from missing history and a transaction with unknown outcome | [E010](../experiences/E010-undo-broke-after-our-own-correct-save.md) [E016](../experiences/E016-saved-verified-and-recoverable-were-different-facts.md) [E028](../experiences/E028-undo-without-reselection.md) | [Recovery](../playbooks/recovery.md) |
| Crash leaves the file absent | Check the durable installation marker before treating absence as accidental | [E015](../experiences/E015-compare-and-rename-had-a-lost-update-race.md) | [Publication](../decisions/publication.md) |
| Next saved-unverified | Separate route startup, obsolete generation and pending render proof | [E012](../experiences/E012-199-failures-were-two-architectural-problems.md) [E013](../experiences/E013-webpack-success-concealed-a-turbopack-and-custom-config-gap.md) [E021](../experiences/E021-render-proof-was-pending-even-after-correct-write.md) [E027](../experiences/E027-next-retries.md) | [Framework checks](../playbooks/framework.md) |
| Fast probe, slow canvas | Compare driver, input, frame intervals and target changes under the same load | [E018](../experiences/E018-fast-engine-probes-did-not-guarantee-a-smooth-canvas.md) [E024](../experiences/E024-latency-clocks.md) | [Profile](../playbooks/interaction.md) |

[All accounts](../MEMORY.md)
