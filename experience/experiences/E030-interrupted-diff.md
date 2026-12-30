# E030 · A selected edit could still be loading

**Retrieval cues** — diff, outage, Code review, selected edit, patch, retry

## What happened

A profile failed while simulating an interrupted Code review. The Selected edit heading had appeared, but the expected addition containing 38 was missing after the request was blocked. The heading comes from selection state. The patch is fetched separately.

## What changed and what we saw

The harness now waits for the addition in the selected patch before aborting subsequent Code reads. It checks that the stale warning and existing addition coexist, then restores requests and checks recovery. This tests retaining a loaded patch.

## When to reconsider

Interrupting the first fetch is a separate empty-state test. It would be misleading to infer initial-load recovery from this refresh case. Recheck the distinction when changing the diff cache key or polling interval.

## Evidence

[Implementation b5d05a6](https://github.com/EO7dev/Quil-Canvas/commit/b5d05a67da530eff670145c91595f2538f7752da) · [tests/workspace.mjs](../../tests/workspace.mjs) · [src/editor/CodeWorkspace.tsx](../../src/editor/CodeWorkspace.tsx)

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E016](../experiences/E016-saved-verified-and-recoverable-were-different-facts.md) · [E020](../experiences/E020-file-changed-but-code-said-no-edits.md) · [E026](../experiences/E026-merge-history.md) · [E029](../experiences/E029-inspector-race.md)

Further reading · [user-experience](../06-user-experience/README.md) · [testing-and-verification](../08-testing-and-verification/README.md)
