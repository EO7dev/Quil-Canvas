# E032 · A batch needed the same honesty as a one-file write

**Retrieval cues** — multi-file globals, concurrent external edit, pathname race, journal, exclusive publication, kill recovery

## What happened

A previous Globals candidate reused the existing grouped writer, which checked expected bytes and then renamed the new file over the public path. The earlier single-file journal already showed why check-then-replace could lose an external editor's save. A group-level journal alone did not eliminate the small per-file race.

## What changed and what we saw

Each replaced directory entry is captured into a deterministic private claim directory. The claim records exact original and candidate identities and byte digests. The candidate is linked create-if-absent, and the displaced bytes remain available if an external process takes the public pathname. The group journal reconciles known claims before it compensates a dead writer's completed files.

Tests injected an actual competing write at capture and at exclusive install. The external bytes survived both; the uncertain install retained the original bytes. Separate subprocesses exited immediately after capture and immediately after link. Both groups recovered exact original content. A process exit after the durable install marker but before the link deliberately refused automated resurrection: the same observable missing destination could also follow an external deletion.

## When to reconsider

This is process-death and local-filesystem evidence, not a hostile same-user filesystem, Windows, network-filesystem or power-loss certification. A recovery interrupted again and an unresolved foreign path still need explicit recovery rather than blind substitution. Verify each path and the whole group; never use a receipt as proof of the visual result.

## Evidence

[Baseline revision 9669af1](https://github.com/EO7dev/Quil-Canvas/commit/9669af1f9952990cc2964dd05324cc542c885758) · [Globals verification](../../docs/Globals.md) · [Group publication](../../runtime/file-group.mjs) · [Group journal](../../runtime/recovery.mjs) · [Race and subprocess tests](../../tests/components.test.mjs)

---

**Verified** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E015](E015-compare-and-rename-had-a-lost-update-race.md) · [E016](E016-saved-verified-and-recoverable-were-different-facts.md)

Further reading · [production engineering](../01-production-engineering/README.md)
