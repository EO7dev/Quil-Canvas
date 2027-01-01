# Separate change visibility from reversal authority

**Inferred decision** · Retrospective reconstruction from [E010](../experiences/E010-undo-broke-after-our-own-correct-save.md) [E016](../experiences/E016-saved-verified-and-recoverable-were-different-facts.md) [E020](../experiences/E020-file-changed-but-code-said-no-edits.md) [E026](../experiences/E026-merge-history.md) [E030](../experiences/E030-interrupted-diff.md). The alternatives below explain the trade-off. Some were risks considered during this review rather than experiments that ran.

## Pressure

Code could observe a cooperative writer while a draft merge changed bytes outside its view. Routing all reversals through the last visible diff would lose producer-specific protections.

## Choice and cost

Record agent effects in session history with bounded detail. Show the changed files alongside other edits, preserve reversal events, and keep the merge reversal separate from manual Undo. An earlier patch can remain visible during a failed refresh when marked stale.

## Reopen the decision when the evidence changes

Revisit for cross-session history, large snapshots or overlapping writers. Require a mixed-producer test and external divergence checks before combining reversal mechanisms.

[Decision index](../DECISION-INDEX.md) · [Task index](../MEMORY.md)
