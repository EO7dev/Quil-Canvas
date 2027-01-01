# Give each draft a separate optimizer lifetime

**Inferred decision** · Retrospective reconstruction from [E007](../experiences/E007-reproducible-state-was-not-arbitrary-control-of-app-logic.md) [E019](../experiences/E019-drafts-worked-alone-but-blanked-in-parallel.md) [E025](../experiences/E025-parallel-preview-recovery.md). The alternatives below explain the trade-off. Some were risks considered during this review rather than experiments that ran.

## Pressure

Separate directories for dependencies alone did not repair the simultaneous schedule. Serializing every launch would hide the condition users encountered when comparing alternatives.

## Choice and cost

Allocate a temporary cache per Vite child, verify a mounted result, and let one failed preview retry independently. This adds cold work and cleanup obligations. A behavior assertion is still needed for a claimed interaction.

## Reopen the decision when the evidence changes

Revisit when changing Vite, dependency staging or React renderers. Compare both schedules and intentionally blank applications. Keep failed attempts and errors before retry.

[Decision index](../DECISION-INDEX.md) · [Task index](../MEMORY.md)
