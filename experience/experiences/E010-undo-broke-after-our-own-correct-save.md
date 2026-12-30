# E010 · Undo broke after our own correct save

**Origin:** Quil-Canvas, M06 and M10. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** background races, HMR, stale selection, recovery, history

## Situation

A visual edit could persist exactly once and trigger a reload. We expected immediate Undo and Redo to remain usable.

## What failed or did not establish the goal

CI reproduced three direct Undo failures: own HMR cleared selection before verification. A dirty index and background catalog rescan also competed with reversed operations. Hiding the issue behind manual reselect or random sleeps would have changed the user's workflow.

## What was tried instead

We recovered only the exact own-save recorded target after fresh authorized history lookup, binding source, parent and intent. Deliberate selection/navigation retired recovery. Rescans deferred while the live/history command owned its view; external notifications still mattered.

## Observed outcome

The final M07b command suite recorded 35/35; M10 tested five consecutive isolated Chromium undo/redo runs, with 218 distinct checks passing in the final local run. Earlier failures were retained as evidence.

## How this experience may transfer

When a correct effect invalidates the UI's own handle, build an explicit continuation using fresh identity proof. Serialize background refresh against effectful user workflows; don't disable real conflicts.

## Conditions and limitations

Recovery was restricted to exact known continuity; external changes and unproved identities still refuse. Local M10 browser adapter differed from standalone Chrome.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M06-Verification.md
- https://github.com/EO7dev/Quil-Canvas/pull/69
- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M10-Verification.md

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E016](../experiences/E016-saved-verified-and-recoverable-were-different-facts.md) · [E028](../experiences/E028-undo-without-reselection.md)

Further reading · [production-engineering](../01-production-engineering/README.md) · [architecture](../09-architecture/README.md)
