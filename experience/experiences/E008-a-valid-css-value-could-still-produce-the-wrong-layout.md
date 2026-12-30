# E008 · A valid CSS value could still produce the wrong layout

**Origin:** Quil-Canvas, M05 layout assessment. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** layout, simulation, fixed/relative values, performance

## Situation

We wanted to validate sizes, spacing and alignment before changing source. CSS authored values, computed CSS, actual rectangle and painted shape can diverge.

## What failed or did not establish the goal

A fixed size could be clamped; gap edits could resize children or cause overflow; a simulation could leave behind temporary CSS. A viewport change could retire the original proof.

## What was tried instead

The host separately validated intent and observed geometry, simulated the minimal change, checked target and protected layout, and proved restoration before issuing a short-lived one-use scoped ticket. A failed restoration blocked mutation rather than hiding the overlay.

## Observed outcome

M05 release verification recorded 143/143 regression checks, all five layout performance budgets and 6/6 Windows runtime checks for the specified revision. The later gap tests explicitly rejected changes causing child resize/overflow.

## How this experience may transfer

For any domain where an accepted input can produce a constrained observable result, distinguish requested intent from effective outcome. A dry run is useful only when its effects are isolated and restoration is known.

## Conditions and limitations

One mounted viewport is not proof of all states or shared consumers. Arbitrary grid rewrites and other unsupported sizing contexts were separate work.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/pull/67
- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M05-Read-Only-Assessment.md
- https://github.com/EO7dev/Quil-Canvas/pull/69

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E009](../experiences/E009-150-preview-changes-should-equal-one-durable-edit.md) · [E011](../experiences/E011-a-width-proof-could-be-substituted-for-height.md)

Further reading · [design-software](../02-design-software/README.md)
