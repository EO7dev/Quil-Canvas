# E020 · The file changed but Code said no edits

**Origin:** Quil-Canvas demo audit, revision 13cfa3f4b60d39fce91279bb12d64652165d4aef.

**Retrieval cues:** multiple write producers, agent merge, event ledger, missing UI history, observable truth, incomplete integration test.

## Situation

We expected Code to report changes made through the visual editor and by an agent. The user needed an accurate record of actual edits.

## Observed discrepancy

The audit found that a manual edit appeared correctly in Code, but an agent merge changed actual file bytes while Code reported no changes. This was not a lost write or just poor error wording. Observable truth differed based on the path that produced the write.

## What existing tests established and missed

The pinned Code browser test already exercised a cooperative edit updating the open Code view, surviving agent disconnect, and distinguishing unrelated external changes. A successful cooperative-edit test did not cover the separate draft-merge producer.

## What to investigate

The shared history pattern suggests checking whether every authoritative writer reports the same durable effect to a canonical ledger. Test manual and agent merge rows, reversals and unrelated external changes while the viewer remains open. A single UI patch or forced refresh might hide the deeper divergence.

## When this experience may transfer

Recall this in any system where multiple commands change the same data but only some paths update history, notifications, audit or UI. Trace from each real effect producer to the same authoritative observation. The underlying root cause and correction of this audit case remain unverified here.

## Evidence

- [Audit context and follow-up](../EVIDENCE.md)
- [Pinned Code browser test](https://github.com/EO7dev/Quil-Canvas/blob/13cfa3f4b60d39fce91279bb12d64652165d4aef/tests/code-browser.mjs#L8-L67)

**Confidence:** recorded audit mismatch and narrower test evidence; no claim of a later fix.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E026](../experiences/E026-merge-history.md)

Further reading · [user-experience](../06-user-experience/README.md) · [agent-integration](../07-agent-integration/README.md) · [product-judgment](../10-product-judgment/README.md)
