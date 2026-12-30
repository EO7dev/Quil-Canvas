# Quil engineering memory

When Undo restores the file but loses the selection, which part of the editor failed? Start with [the recovery account](experiences/E028-undo-without-reselection.md). It connects a measurement about repeated work to a design constraint about identity, then to a test you can run.

| If you need to… | Start here |
|---|---|
| Change an editor or engine feature | [Task index and searchable accounts](MEMORY.md) |
| Investigate a regression | [Symptoms and discriminating checks](failures/README.md) |
| Understand why a constraint exists | [Decisions and trade-offs](DECISION-INDEX.md) |
| Learn from patterns across features | [Engineering principles](PRINCIPLES.md) |
| Check the strength of a claim | [Evidence, run ledger and open questions](EVIDENCE.md) |
| Revisit the original collection | [First 21 accounts](00-experience-index.md) |

## A useful way to read this

Read the nearest incident and a counterexample. For a slow preview, compare [the single-write gesture](experiences/E009-150-preview-changes-should-equal-one-durable-edit.md) with [the two clocks](experiences/E024-latency-clocks.md). A change that makes the UI faster but publishes intermediate values breaks the first guarantee. A test that checks disk alone misses the second.

## Adding a memory

1. Search [MEMORY.md](MEMORY.md) for the symptom, property and failure mode. Update a reference for a clarification. Add a follow-up for a new experiment that changes the conclusion.
2. Use the next unused E number and a descriptive filename in `experiences/`. Give the setting, attempted action, surprising outcome, investigation, mechanism changed, result, protected counterexample and remaining uncertainty. Include retrieval cues, revision, relevant modules and an evidence link. Label a proposed experiment as such.
3. State whether the account is Observed, Verified, Inferred, Unresolved or Superseded. Preserve the first failure and retries separately. When evidence changes, add links both ways and say exactly which conclusion changed. Keep historical observations intact.
4. Add the entry to the task index and relevant topic. Revise a playbook or decision only if the new case changes what a developer should do. Avoid private paths, one-time URLs, personal details and raw source payloads.
5. Run `node experience/check.mjs` from the repository root. It checks structure and relative references. Review external evidence and factual claims separately.

The accounts belong to this repository. A past success is evidence about one context. Recheck the current code before relying on it.
