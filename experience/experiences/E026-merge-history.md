# E026 · The merge needed a second witness

**Retrieval cues** — Code, merge, history, reversal, extra.css, snapshots

## What happened

The earlier audit read changed source while Code reported no session edits. Testing another manual edit would have exercised the producer that already worked. We followed the merge through its own recording path.

## What changed and what we saw

The follow-up stored session snapshots for agent changes. The browser fixture merged a JSX change and an added stylesheet, queried the Code list and diff, reversed the merge, checked exact JSX and absence of extra.css, then required a restored history entry with zero changed files. A clean net diff and retained history can coexist.

## When to reconsider

The fixture reads Code data directly. It does not establish every combination of manual and agent changes in an open viewer. Merge reversal and manual Undo remain separate. Detailed agent diffs have a size limit and the session ends on reconnect.

## Evidence

[Implementation 8054ecb](https://github.com/EO7dev/Quil-Canvas/commit/8054ecb3ea17e896df808a9e33c3925421444b01) · [tests/agent-workspace.mjs](../../tests/agent-workspace.mjs) · [tests/code.test.mjs](../../tests/code.test.mjs) · [tests/workspace.mjs](../../tests/workspace.mjs) · [runtime/change-registry.mjs](../../runtime/change-registry.mjs)

---

**Verified** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E020](../experiences/E020-file-changed-but-code-said-no-edits.md) · [E016](../experiences/E016-saved-verified-and-recoverable-were-different-facts.md) · [E030](../experiences/E030-interrupted-diff.md)

Further reading · [agent-integration](../07-agent-integration/README.md) · [architecture](../09-architecture/README.md) · [product-judgment](../10-product-judgment/README.md)
