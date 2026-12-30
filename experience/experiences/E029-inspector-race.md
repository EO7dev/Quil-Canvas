# E029 · The previous card still owned the property menu

**Retrieval cues** — automation, stale inspector, balance card, race, property menu

## What happened

Adding alternating selection to the benchmark left Cash flow selected. One subsequent run timed out waiting for Adjust padding live. The test clicked Balance card and immediately addressed a size control that already existed. A visible control alone could not establish who owned it.

## What changed and what we saw

The test now waits for Balance card in the selected heading before choosing padding. The revised path passed the later runs. This makes the ordering explicit. We did not capture enough events to prove which particular control received the failed attempt.

## When to reconsider

Use a label only in a controlled fixture with unique names. In product code two identically labelled cards can be different instances. Check the frame, source and target binding before applying an edit.

## Evidence

[Implementation b5d05a6](https://github.com/EO7dev/Quil-Canvas/commit/b5d05a67da530eff670145c91595f2538f7752da) · [tests/workspace.mjs](../../tests/workspace.mjs) · [src/editor/Artboards.tsx](../../src/editor/Artboards.tsx)

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E002](../experiences/E002-the-right-number-was-not-proof-of-the-right-owner.md) · [E006](../experiences/E006-a-mounted-node-was-not-a-durable-identity.md) · [E022](../experiences/E022-selection-and-dialog-locking.md) · [E030](../experiences/E030-interrupted-diff.md)

Further reading · [testing-and-verification](../08-testing-and-verification/README.md)
