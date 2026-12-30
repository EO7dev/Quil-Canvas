# E023 · A padding change had two deadlines

**Retrieval cues** — gesture, preview, debounce, sequence, commit, input

## What happened

On Orbit, typing 38 should immediately move the contents of the balance card. Reading main.jsx at that point still had to show 30. Waiting for a source plan for every intermediate number put host work in the visual loop.

## What changed and what we saw

After a successful begin, the current guest validates a numeric update against the active command. Only the field and outlines subscribe to the draft text. The host normally catches up after 160 ms of quiet. Apply drains queued updates immediately and waits for the matching acknowledged value and sequence. The workspace test saw 38px before disk changed, then checked the exact replacement after Enter and exact restoration after Undo.

## When to reconsider

The delay belongs to source planning. Never delay the visual change by that amount or treat a local style as a receipt. Text, mismatched owners and updates already owned by the host pump take a different path. Repeat with a changed target and an immediate commit.

## Evidence

[Implementation b5d05a6](https://github.com/EO7dev/Quil-Canvas/commit/b5d05a67da530eff670145c91595f2538f7752da) · [src/editor/useLivePadding.ts](../../src/editor/useLivePadding.ts) · [runtime/draft-guest.js](../../runtime/draft-guest.js) · [tests/workspace.mjs](../../tests/workspace.mjs) · [tests/commands.test.mjs](../../tests/commands.test.mjs)

---

**Verified** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E009](../experiences/E009-150-preview-changes-should-equal-one-durable-edit.md) · [E011](../experiences/E011-a-width-proof-could-be-substituted-for-height.md) · [E016](../experiences/E016-saved-verified-and-recoverable-were-different-facts.md) · [E024](../experiences/E024-latency-clocks.md)

Further reading · [design-software](../02-design-software/README.md) · [performance](../05-performance/README.md)
