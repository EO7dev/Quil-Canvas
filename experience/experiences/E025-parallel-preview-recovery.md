# E025 · Two drafts had to survive the same load schedule

**Retrieval cues** — parallel, Vite, 504, React, mount, retry, cache

## What happened

E019 recorded 29/30 sequential trials and 3/30 simultaneous trials. Giving each draft dedicated dependencies still yielded 3/30. A URL and an HTTP response were poor substitutes for seeing a working control.

## What changed and what we saw

The follow-up gave each Vite child a temporary optimizer directory and added mounted-content checks and per-preview recovery. In the local stress test each trial imported three proposals. Two opened with shared dependencies, each button changed to Paid, the third preview hit the limit and the source stayed unchanged. Both opening orders passed 30/30. A separate browser fixture exercised failure and retry.

## When to reconsider

These changes moved together. The run cannot isolate the original cause of every 504. A private React marker may change across renderers, an intentionally empty route needs a different signal, and a killed process can leave temporary data. Repeat both schedules when changing the launcher.

## Evidence

[Implementation 8054ecb](https://github.com/EO7dev/Quil-Canvas/commit/8054ecb3ea17e896df808a9e33c3925421444b01) · [tests/draft-stress.mjs](../../tests/draft-stress.mjs) · [tests/agent-workspace.mjs](../../tests/agent-workspace.mjs) · [runtime/vite-child.mjs](../../runtime/vite-child.mjs) · [scripts/agent-preview.mjs](../../scripts/agent-preview.mjs)

---

**Verified** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E019](../experiences/E019-drafts-worked-alone-but-blanked-in-parallel.md) · [E007](../experiences/E007-reproducible-state-was-not-arbitrary-control-of-app-logic.md) · [E026](../experiences/E026-merge-history.md)

Further reading · [agent-integration](../07-agent-integration/README.md) · [product-judgment](../10-product-judgment/README.md)
