# E033 · A correct preview was not a settled frame

**Retrieval cues** — Globals, transitions, font loading, Vite HMR, Tailwind, saved-unverified, read-only recheck, source map

## What happened

The shadcn-admin imported rule was finally identified by the compiler. Preview worked, but clicking Apply reported that a board changed. On a compiled Tailwind fixture the exact source bytes were saved, while the first browser assertion still saw the old color. A diagnostic request found the new compiled CSS; the mounted color changed afterward. Source publication, compiler refresh and the visual result were different clocks.

A real font request deliberately held during a save showed a related uncertainty. It should not turn a successful durable save into a failed mutation or give permission to save the same edit again.

## What changed and what we saw

The guest samples stable values and waits for tracked CSS transitions within a fixed deadline, including restoration before applying. A durable component save notifies the owned Vite compiler once about exact source revisions; repeat/status results do not replay the notification. Studio rechecks the render independently during a bounded verification window. Pending font loading keeps the render unverified.

On the independently installed candidate, the existing Tailwind preview/save/undo test, a delayed 70 ms and 180 ms color transition, and the held-font save/check-render test passed. The latter confirms the inode and modification time do not change during read-only re-verification. The earlier first-pass failures are preserved in the verification report. Notification alone is not a render receipt.

## When to reconsider

A dynamic DOM change, stale mount, long-running animation, unresolved font or compiler failure can still prevent certification. Keep those failures visible. Do not raise pointer-preview timing budgets merely because a durable source edit may require a compiler generation. A later correct render does not erase a previous failed first-pass run.

## Evidence

[Baseline revision 9669af1](https://github.com/EO7dev/Quil-Canvas/commit/9669af1f9952990cc2964dd05324cc542c885758) · [Globals verification](../../docs/Globals.md) · [Browser proof](../../runtime/inspection.js) · [Adversarial cases](../../tests/globals-adversarial.mjs)

---

**Verified** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E010](E010-undo-broke-after-our-own-correct-save.md) · [E021](E021-render-proof-was-pending-even-after-correct-write.md) · [E027](E027-next-retries.md)

Further reading · [testing and verification](../08-testing-and-verification/README.md)
