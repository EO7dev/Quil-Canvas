# E007 · Reproducible state was not arbitrary control of app logic

**Origin:** Quil-Canvas, M03.5 state provider. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** state playback, synthetic fixtures, restore, side effects, safety

## Situation

The designer wanted to inspect loading, empty, dialog and other interactive states without manually repeating a business journey.

## What failed or did not establish the goal

Finding a condition in source did not prove a playable state. Arbitrarily forcing store values or replaying events could cause real network operations. Failed restoration could leave the view contaminated.

## What was tried instead

The agent registered named, reviewed dev-only scenario providers and dependencies. Providers captured safe state, rendered synthetic cases, supplied bounded evidence, cancelled delayed work and restored with acknowledgment. Failed restoration withheld further playback until recovery.

## Observed outcome

The real-state suite exercised held requests, duplicate keys, stale registrations, missing adapters, conflicting activations, hidden evidence, incorrect restoration and sibling animation isolation.

## How this experience may transfer

When reproducing a real workflow for testing/design, design an explicitly isolated adapter with a lifecycle. Verify that the intended state was actually observed and returned to a known baseline.

## Conditions and limitations

Visible marker evidence did not prove business correctness or total app isolation; the injected client could not control unrelated global requests or workers.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/pull/65
- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M03.5-Verification.md

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E006](../experiences/E006-a-mounted-node-was-not-a-durable-identity.md) · [E025](../experiences/E025-parallel-preview-recovery.md)

Further reading · [runtime-and-frameworks](../04-runtime-and-frameworks/README.md)
