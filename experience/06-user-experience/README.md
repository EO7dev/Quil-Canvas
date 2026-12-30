# Count the work the user has to repeat

The audit measured 69 successful restorations and 69 required reselections. Each score described a different part of the same experience. The person had to rebuild context after every successful operation.

## What Quil exposed

A useful confirmation tells the user what happened to the file and what they can do next. During adjustment the preview is temporary. After a confirmed write without proof, say the file was saved and the rendered result is still unconfirmed. On ambiguous selection explain why a fresh pick is needed. Preserve an already loaded diff during an outage and label its age.

## How to use that lesson

Observe an unfamiliar person changing 30 to 38. Ask when the file changed, where they would check it and how to go back. Record navigation help, focus loss and reselection in addition to elapsed time. Automated clicks cannot establish discoverability. The three-person study is still open.

## Trace the reasoning

[E016](../experiences/E016-saved-verified-and-recoverable-were-different-facts.md) · [E020](../experiences/E020-file-changed-but-code-said-no-edits.md) · [E021](../experiences/E021-render-proof-was-pending-even-after-correct-write.md) · [E028](../experiences/E028-undo-without-reselection.md) · [E030](../experiences/E030-interrupted-diff.md)

[tests/workspace.mjs](../../tests/workspace.mjs) · [src/editor/CodeWorkspace.tsx](../../src/editor/CodeWorkspace.tsx) · [src/editor/LivePreview.tsx](../../src/editor/LivePreview.tsx)

[Observe a first edit without coaching](../playbooks/onboarding.md) · [Task index](../MEMORY.md)
