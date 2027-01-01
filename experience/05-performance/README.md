# What is on the path from input to a frame?

A fast ownership query answered one question about the engine. It excluded guest messaging, React work, input handling and browser scheduling. The editor needs separate measurements for repeat selection, changed selection, cached board switching and property feedback.

## What Quil exposed

Selecting an element already generated a guest selection packet before the pick reply. The editor could update history immediately and publish the visible result once. For numeric drafts, field subscribers and the outline can react without every keystroke re-rendering the workspace. Source acknowledgement still gates persistence.

## How to use that lesson

Measure a frame showing the expected value. Check the right instance, include the slower samples, and retain the end-to-end driver timing. At 60 Hz a 50 ms interaction spans about three frame intervals. A 60 FPS average can conceal a single long interruption. See the run ledger for the misses.

## Trace the reasoning

[E018](../experiences/E018-fast-engine-probes-did-not-guarantee-a-smooth-canvas.md) · [E022](../experiences/E022-selection-and-dialog-locking.md) · [E023](../experiences/E023-numeric-preview.md) · [E024](../experiences/E024-latency-clocks.md)

[tests/workspace.mjs](../../tests/workspace.mjs) · [src/editor/LivePreview.tsx](../../src/editor/LivePreview.tsx) · [runtime/inspection.js](../../runtime/inspection.js)

[Profile a gesture without losing the edit](../playbooks/interaction.md) · [Task index](../MEMORY.md)
