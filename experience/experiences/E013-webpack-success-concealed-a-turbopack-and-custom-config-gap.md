# E013 · Webpack success concealed a Turbopack and custom-config gap

**Origin:** Quil-Canvas, M07h/i. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** compilers, false verification, config provenance, CI

## Situation

After verifying the original 900 cells, the user asked to test native Turbopack and custom configurations. We reproduced a hidden PostCSS path that led to a false verified result.

## What failed or did not establish the goal

Changing the compiler or silently using a different config could make the editor verify a rendering different from the user's real app. A fresh Turbo generation can restart/reset runtime state. Config changes mid-draft made old evidence unsafe.

## What was tried instead

We selected the exact approved compiler from the script, fingerprinted bounded supported configurations, used isolated fresh compiler generations, refused unknown executable configs and checked the real uninstrumented application after save and reversal.

## Observed outcome

The expanded recorded local matrix covered 2,700 distinct cases: 2,689 first-pass and 11 exact retry passes, with 324 page receipts, 376 Linux checks and all five performance budgets. Hosted CI allowance and Windows remained blocked at that checkpoint.

## How this experience may transfer

Treat deployment/compiler variants as independent compatibility classes. Check the actual customer environment instead of proving a convenient substitute. Record retries and blocked gates separately from passes.

## Conditions and limitations

Historical local result only; the exact unverified platforms and unsupported custom configurations still matter. Eventual retry success is not stability proof.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/pull/70
- https://github.com/EO7dev/Quil-Canvas/pull/69

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

**Evidence qualification.** The detailed totals above come from the preserved account. PR #70 describes the matrix and a narrower follow-up. We could not independently corroborate the full local breakdown during this import.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E012](../experiences/E012-199-failures-were-two-architectural-problems.md) · [E027](../experiences/E027-next-retries.md)

Further reading · [runtime-and-frameworks](../04-runtime-and-frameworks/README.md)
