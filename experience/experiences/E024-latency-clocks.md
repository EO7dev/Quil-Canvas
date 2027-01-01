# E024 · The stopwatch included the test driver

**Retrieval cues** — p95, latency, preview, profiling, frame, Chromium

## What happened

On the same final run the field-to-frame measurement was 35.3 ms and Playwright took 118.7 ms. The first starts at input in the editor and samples computed padding in an iframe animation callback. The second starts before fill and includes remote locator and polling work. Both answer useful questions.

## What changed and what we saw

We retained both clocks. The browser samples use a common time origin and check that all 20 values arrived in order. We also changed between two named cards and checked their outlines. Across three final runs the alternating selection p95 stayed under 50 ms. Preview crossed it once. See the run ledger for all three samples.

## When to reconsider

A callback precedes presentation. Neither clock establishes physical input-to-display time. A profile overlapping command tests reached 157.4 ms for the in-page preview on an earlier iteration. Preserve scheduling and machine details when comparing branches.

## Evidence

[Implementation b5d05a6](https://github.com/EO7dev/Quil-Canvas/commit/b5d05a67da530eff670145c91595f2538f7752da) · [tests/workspace.mjs](../../tests/workspace.mjs)

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E018](../experiences/E018-fast-engine-probes-did-not-guarantee-a-smooth-canvas.md) · [E022](../experiences/E022-selection-and-dialog-locking.md) · [E023](../experiences/E023-numeric-preview.md) · [E029](../experiences/E029-inspector-race.md)

Further reading · [performance](../05-performance/README.md) · [testing-and-verification](../08-testing-and-verification/README.md)
