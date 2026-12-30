# Reproduce a blank comparison and check the merge

1. Use three controlled proposals. First open A before starting B. Then start A and B before loading both. Keep shared dependencies fixed across schedules. Record launch, module response, React content, interaction and source baseline for each trial.

2. Require 30/30 per order. Preserve the failing URL path, status and child/cache identities without tokens. A blank mount after a 504 suggests a module problem. A rendered button failing its assertion is a behavior problem.

3. In the Studio fixture fail one preview, retry it and keep the successful draft. Check the two-preview ceiling. Do not rerun generation to fix an iframe.

4. Merge the controlled JSX and stylesheet. Check disk, Code list and patch. Reverse the merge, verify file removal and retained history. As an additional manual check, keep a manual edit in another file and ensure it survives reversal.

## Reproduction

Run from the [repository root](../../README.md) on a disposable checkout. Install root dependencies first with npm ci --ignore-scripts. Use the supported Node version and set CHROMIUM to the browser executable. Build before testing to avoid a stale connector.

```sh
npm run build:connect
node --test tests/draft-stress.mjs
node --test --test-concurrency=1 tests/agent-workspace.mjs tests/agents.test.mjs tests/code.test.mjs
```

## Record the result

Keep revision, environment, expected and observed effects, protected controls, first failure and retry outcomes. [Evidence conventions](../EVIDENCE.md)

[E014](../experiences/E014-ai-produced-a-candidate-not-an-authorization.md) · [E019](../experiences/E019-drafts-worked-alone-but-blanked-in-parallel.md) · [E020](../experiences/E020-file-changed-but-code-said-no-edits.md) · [E025](../experiences/E025-parallel-preview-recovery.md) · [E026](../experiences/E026-merge-history.md)
