# E016 · Saved, verified and recoverable were different facts

**Origin:** Quil-Canvas, M06–M10. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** durability, verification, uncertain outcome, history, truthful status

## Situation

A write could succeed while the browser failed to reload, a private proof reply disappeared, or history publication failed. One result flag could not represent all these facts.

## What failed or did not establish the goal

Calling this a failed save would invite duplicate edits. Calling it verified would mislead the user; a temporary overlay could hide persistently wrong source. Undo from a stale revision could overwrite an external change.

## What was tried instead

Separate durable receipt, history and independently observed render. Saved-unverified preserved the receipt and used verify-again without another write. Unknown outcomes used status and blocked mutations. History replay used recorded bytes and fresh ownership; new confirmed edits cleared redo.

## Observed outcome

M10 fixture applied width 180→204 with height 64 protected, undid offline to 180, redid to 204. A dropped reply recovered via status; readback failure after publication yielded an uncertain transaction without an undo entry. A confirmed but unverified reversal advanced only once.

## How this experience may transfer

Use independent outcome dimensions for business operations involving effects, acknowledgment, verification and bookkeeping. Model ambiguous state explicitly; let read-only recovery proceed without repeating the effect.

## Conditions and limitations

Real render verification remained limited to tested observed cases; absence of required evidence could not be fixed merely by retrying reads.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M06-Verification.md
- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M10-Verification.md
- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/Hybrid-Apply-Verification.md

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E028](../experiences/E028-undo-without-reselection.md) · [E030](../experiences/E030-interrupted-diff.md)

Further reading · [production-engineering](../01-production-engineering/README.md) · [user-experience](../06-user-experience/README.md) · [agent-integration](../07-agent-integration/README.md) · [architecture](../09-architecture/README.md)
