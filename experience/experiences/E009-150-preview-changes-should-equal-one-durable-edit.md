# E009 · 150 preview changes should equal one durable edit

**Origin:** Quil-Canvas, M06 live padding. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** gesture, idempotency, cancellation, lifecycle, uncertainty

## Situation

A user could drag a handle or scrub a value rapidly. The preview needed to feel responsive while the source edit remained reversible.

## What failed or did not establish the goal

Releasing the handle prematurely exposed native hover and invalidated the draft; HMR could hide recovery UI; replacing every preview value on disk would produce unnecessary writes and fragmented history. Lost acknowledgments and duplicate completion were possible.

## What was tried instead

We froze original evidence, used absolute ordered values and private preview styles, then removed the draft before final authorization. Cancel restored the preview and wrote no source; commit produced one durable transaction plus history. Cleanup and status stayed available independent of the selection.

## Observed outcome

The 150-update tests included numeric UI and host/guest protocol paths with one transaction; pointer gestures had separate tested steps. Tests exercised duplicate replies, cancellation, stale context, real writer interruption and verified reload.

## How this experience may transfer

For rapid continuous interactions, separate ephemeral previews from committed state, coalesce intent, and distinguish cancellation before effect from uncertain completion after effect.

## Conditions and limitations

The original live command supported bounded base padding only; pointer and protocol performance should not be conflated with full continuous frame-rate evidence.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/pull/68
- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M06-Verification.md

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E023](../experiences/E023-numeric-preview.md) · [E028](../experiences/E028-undo-without-reselection.md)

Further reading · [design-software](../02-design-software/README.md)
