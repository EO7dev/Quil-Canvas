# E021 · A correct write still lacked render proof

**Origin:** Quil-Canvas demo audit and pinned Next readiness tests, revision 13cfa3f4b60d39fce91279bb12d64652165d4aef.

**Retrieval cues:** saved-unverified, delayed resources, font loading, false success, render verification, usability.

## Situation

We evaluated compact editor workflows and exact restorations. A successful write had to be distinguished from a verified rebuilt view.

## Observed results

The audit recorded 36/38 compact cases after a targeted retry. The remaining two were saved-unverified, not necessarily failed file mutations or failed undo. In a separate measure, 69/69 exact restorations were recorded, but each operation required reselection. Correct bytes were real; usability friction was also real.

## Separate experiment that worked

The pinned Next readiness test deliberately holds a real font request and allows bounded waiting. It distinguishes waiting for fresh proof from a settled mismatch, checks journal and disk separately, and expects exactly one redo. When the font is released, it checks the active render; otherwise the outcome remains honestly unverified. It does not execute redo repeatedly to force a matching result.

## When this experience may transfer

Recall this when a backend effect is confirmed but the UI, dependent service or actual user outcome is delayed. A pending external dependency and a settled mismatch merit different status and recovery. Verify the existing effect, rather than doing it again. Measure whether a user can recover without extra steps, even when underlying correctness is strong.

## Limits

The separate font-readiness test did not establish fixes for the two compact audit cases. The results are historical, not a new release verification.

## Evidence

- [Audit context and follow-up](../EVIDENCE.md)
- [Pinned Next readiness test](https://github.com/EO7dev/Quil-Canvas/blob/13cfa3f4b60d39fce91279bb12d64652165d4aef/tests/next-render-readiness.mjs#L248-L283)

**Confidence:** audit and separate test record; no inference that the later fixes are complete.

---

**Unresolved** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E027](../experiences/E027-next-retries.md) · [E028](../experiences/E028-undo-without-reselection.md)

Further reading · [runtime-and-frameworks](../04-runtime-and-frameworks/README.md) · [user-experience](../06-user-experience/README.md)

Follow-up: [E033](E033-settled-global-render.md) verifies a bounded Globals transition/held-font path and keeps a durable save separate from the compiler's new mounted generation.
