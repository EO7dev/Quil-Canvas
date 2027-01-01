# E019 · Drafts worked alone but blanked in parallel

**Origin:** Quil-Canvas demo audit, revision 13cfa3f4b60d39fce91279bb12d64652165d4aef. Historical incident, not a current status report.

**Retrieval cues:** concurrency, Vite, optimizer, 504, independent sessions, shared dependencies, resource contention, parallel load.

## Situation

We needed multiple draft previews to run independently, including when opened at the same time. Sequential preview success seemed close to acceptable.

## Attempt and observed failure

The audit recorded 29/30 sequential successes but only 3/30 simultaneous successes. A recurring symptom was Vite's Outdated Optimize Dep 504 before React mounted. We tried dedicated dependencies per draft: simultaneous success remained 3/30. That experiment did not identify or correct the cause.

## What we learned and remaining work

A working draft by itself cannot establish parallel isolation. The later requested acceptance boundary calls for independent failure/recovery, actual mounted render evidence, and 30/30 successes under each scheduling pattern. An earlier Vite 7 port and draft transition fix established a narrower case, not a resolution of this stress incident. The exact root cause and subsequent repair are not asserted here.

## When this experience may transfer

Recall this when two requests or workers succeed in isolation but fail together. Compare shared compiler state, process ownership, port allocation, cache identity, resource contention and readiness timing. A separate dependency root is one experiment, not proof that isolation exists. Run the same schedule before and after the proposed fix. Do not conclude that 504 proves a particular cache cause.

## Evidence

- [Audit context and follow-up](../EVIDENCE.md)
- [Earlier narrower workflow fix](https://github.com/EO7dev/Quil-Canvas/commit/1cea8f0fef58d1fa643d039f32b006594ce3901f)

**Confidence:** recorded audit observation; cause unresolved at this checkpoint. Hypotheses require testing.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E025](../experiences/E025-parallel-preview-recovery.md)

Further reading · [agent-integration](../07-agent-integration/README.md) · [testing-and-verification](../08-testing-and-verification/README.md)
