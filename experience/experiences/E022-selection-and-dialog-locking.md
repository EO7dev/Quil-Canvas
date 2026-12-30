# E022 · A click locked the whole editor

**Retrieval cues** — selection, React, focus, dialog, latency

## What happened

A repeated click and a change of target can look identical to a stopwatch. On one run the same board took 52.4 ms p95 and alternating between the balance and cash flow cards took 75.9 ms. We needed to see the chosen layer and its outline. A click dispatch alone could finish with the old inspector still visible.

## What changed and what we saw

We buffered the selection published before the guest pick reply, delivered intent to history immediately, and blocked competing actions while the pick resolved. Setting the whole dialog inert disturbed focus and made the browser reconsider interaction across the dialog. We switched to a temporary event guard, disabled the pick button and released both in cleanup. A later software-rendered run measured 18.6 and 22.7 ms respectively. Several changes and varying load prevent attributing that difference to one line.

## When to reconsider

Keep the history guard even for the same visible element. A second explicit click can cancel permission to restore an older selection. Recheck keyboard shortcuts, cancellation, frame expiry and a switch between two boards before reusing the lock.

## Evidence

[Implementation b5d05a6](https://github.com/EO7dev/Quil-Canvas/commit/b5d05a67da530eff670145c91595f2538f7752da) · [src/editor/Artboards.tsx](../../src/editor/Artboards.tsx) · [src/editor/LivePreview.tsx](../../src/editor/LivePreview.tsx) · [tests/workspace.mjs](../../tests/workspace.mjs)

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E006](../experiences/E006-a-mounted-node-was-not-a-durable-identity.md) · [E010](../experiences/E010-undo-broke-after-our-own-correct-save.md) · [E018](../experiences/E018-fast-engine-probes-did-not-guarantee-a-smooth-canvas.md) · [E024](../experiences/E024-latency-clocks.md)

Further reading · [performance](../05-performance/README.md)
