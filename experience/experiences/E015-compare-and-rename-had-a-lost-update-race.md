# E015 · Compare-and-rename had a lost-update race

**Origin:** Quil-Canvas, M09 durable persistence. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** transaction, filesystem, TOCTOU, crash recovery, external writer

## Situation

We needed to save a single source file safely while another coding agent, editor or process could modify it at the same time.

## What failed or did not establish the goal

Comparing current bytes immediately before rename detected many conflicts but did not eliminate the interval in which an external save could be overwritten. A lost acknowledgement after replacement was particularly dangerous to retry.

## What was tried instead

The journal captured intent and before/after evidence first. A staged file identity and exclusive publication prevented replacing an occupied pathname; competing external writes won. Readback and receipt confirmed the result, while ambiguous history preserved evidence and blocked overlapping writes.

## Observed outcome

Real temporary filesystem tests and SIGKILL boundaries exercised stage, rename/replacement, readback and receipt. Separate processes competed at filesystem calls. Newer revisions and uncertainty survived recovery. PR #72 reports 227 local checks.

## How this experience may transfer

For any irreversible mutation, ask whether check and effect are atomic. Use domain-specific transactional primitives and test external competition, not just requests inside one process. Recover a known transaction ID rather than replaying an unknown effect.

## Conditions and limitations

The exclusive publication mechanism could briefly expose a missing path and did not claim same-user malicious tamper, power-loss or network-FS protection. Platform qualification separate.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M09-Verification.md
- https://github.com/EO7dev/Quil-Canvas/pull/72

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E016](../experiences/E016-saved-verified-and-recoverable-were-different-facts.md) · [E028](../experiences/E028-undo-without-reselection.md)

Further reading · [production-engineering](../01-production-engineering/README.md) · [architecture](../09-architecture/README.md)

Follow-up: [E032](E032-group-capture-recovery.md) applies create-if-absent publication and process-death recovery to grouped source writes; power-loss and uncertain external deletion remain distinct.
