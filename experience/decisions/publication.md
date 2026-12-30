# Preserve competing writes even during recovery

**Inferred decision** · Retrospective reconstruction from [E004](../experiences/E004-watchers-missed-changes-that-invalidated-a-permission.md) [E015](../experiences/E015-compare-and-rename-had-a-lost-update-race.md) [E016](../experiences/E016-saved-verified-and-recoverable-were-different-facts.md). The alternatives below explain the trade-off. Some were risks considered during this review rather than experiments that ran.

## Pressure

A final byte comparison immediately before rename still left time for a different process to save. Blindly restoring the original could then destroy the new work.

## Choice and cost

Capture the previous file and publish with exclusive installation. Recover by durable phase and identity. This can briefly leave the path absent and can require human review after a crash. Do not silently fall back to an overwriting rename.

## Reopen the decision when the evidence changes

Revisit for a new filesystem only after real process races, unsupported primitives, pre-opened descriptors and crash points have been tested there.

[Decision index](../DECISION-INDEX.md) · [Task index](../MEMORY.md)
