# E012 · 199 failures were two architectural problems

**Origin:** Quil-Canvas, M07f/g. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** root cause clustering, framework adapter, real Next.js, matrix tests

## Situation

We ran a 900-case property matrix across Vite, Next Pages Router and Next App Router at three viewports.

## What failed or did not establish the goal

701 passed, 199 failed: 180 CSS Module capability refusals, plus 19 forwarded-page lifecycle failures. Fixing individual test cases without understanding compiler ownership and generation boundaries would have duplicated work.

## What was tried instead

We bound compiled CSS Module tokens to canonical authored declarations and local AST imports; used a disposable Webpack generation barrier and request-time mirror refresh; independently verified repeated mounted group and protected values with exact parent/source markers.

## Observed outcome

The subsequent exact-head hosted matrix passed 900/900 across 27 jobs, zero skipped or failed, and 108 page save/undo/redo receipts verified. The same-head release run needed one retry for an intermittent Vite render-proof failure.

## How this experience may transfer

When failures cluster by architecture dimension, group by cause and find the common violated invariant. Targeted reproductions first; then repeat the full matrix to verify the correction did not introduce regressions.

## Conditions and limitations

Plain supported Next Webpack profiles, not Turbopack or arbitrary setup. A single intermittent run remained a reliability signal.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/actions/runs/51741974658
- https://github.com/EO7dev/Quil-Canvas/actions/runs/51750087895
- https://github.com/EO7dev/Quil-Canvas/pull/69

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E013](../experiences/E013-webpack-success-concealed-a-turbopack-and-custom-config-gap.md) · [E027](../experiences/E027-next-retries.md)

Further reading · [runtime-and-frameworks](../04-runtime-and-frameworks/README.md) · [testing-and-verification](../08-testing-and-verification/README.md)
