# What a ten-pixel drag means

A settings form can often wait until submission to interpret an entered value. A canvas handle has already made a promise about which edge will follow the pointer. The inspector, outline and authored value must agree while the pointer is moving, across zoom levels and after release.

## What Quil exposed

In the centered two-card fixture, the right edge moved ten screen pixels at 100% zoom. Its left edge moved ten the other way. Width grew from 302 to 322. For that specific centered model the width delta is twice the screen delta divided by zoom. A start-aligned card with a fixed left edge would grow by ten. A transformed, clamped or grid-constrained card requires fresh layout evidence.

## How to use that lesson

Before adding a handle, name the fixed reference, the coordinate space, affected siblings, preview owner, cancel behavior and commit boundary. Test pointer and keyboard input against the same draft. Let Escape restore the app. Release should finish one gesture. A reconnect must preserve the command even when it cannot safely restore the target.

## Trace the reasoning

[E001](../experiences/E001-one-complete-resize-beat-dozens-of-superficial-controls.md) · [E006](../experiences/E006-a-mounted-node-was-not-a-durable-identity.md) · [E008](../experiences/E008-a-valid-css-value-could-still-produce-the-wrong-layout.md) · [E009](../experiences/E009-150-preview-changes-should-equal-one-durable-edit.md) · [E023](../experiences/E023-numeric-preview.md) · [E028](../experiences/E028-undo-without-reselection.md)

[docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) · [docs/M06-Verification.md](../../docs/M06-Verification.md) · [tests/artboards.mjs](../../tests/artboards.mjs)

[Profile a gesture without losing the edit](../playbooks/interaction.md) · [Task index](../MEMORY.md)
