# E027 · Passing a rerun left the cause open

**Retrieval cues** — Next.js, Turbopack, webpack, saved-unverified, align-self, align-items, timeout

## What happened

The audit recorded case 16 failing edit and undo proof with custom Turbo and CSS Modules align-self, and 17 failing edit and redo proof with Turbo and global align-items. Case 21 had a custom webpack font-weight startup timeout and passed on retry. Grouping all three as slow startup would erase the difference between a process and a persisted edit.

## What changed and what we saw

The targeted local rerun passed all three before and after the timing change. Two delayed-font App Router tests passed separately. Only an explicit waiting signal can use the extended proof budget. A settled mismatch remains a mismatch. The failure disappearing before the change means the change cannot be credited with curing it.

## When to reconsider

Record the compiler, generated revision, receipt and exact proof result for each phase. Reopen on first failure and keep the original attempt. A font fixture is a diagnostic control, not a diagnosis for cases 16 and 17.

## Evidence

[Implementation 8054ecb](https://github.com/EO7dev/Quil-Canvas/commit/8054ecb3ea17e896df808a9e33c3925421444b01) · [scripts/m07-compact.mjs](../../scripts/m07-compact.mjs) · [tests/next-render-readiness.mjs](../../tests/next-render-readiness.mjs)

---

**Unresolved** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E012](../experiences/E012-199-failures-were-two-architectural-problems.md) · [E013](../experiences/E013-webpack-success-concealed-a-turbopack-and-custom-config-gap.md) · [E021](../experiences/E021-render-proof-was-pending-even-after-correct-write.md)

Further reading · [runtime-and-frameworks](../04-runtime-and-frameworks/README.md)
