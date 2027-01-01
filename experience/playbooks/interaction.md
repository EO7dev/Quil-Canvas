# Profile a gesture without losing the edit

1. Use desktop Chromium and the same viewport, motion preference and build for comparisons. Run the profile alone first. Record concurrent load separately.

2. Check repeat picks, alternating named targets with outlines and cached switches independently. For a slow pick timestamp guest hit, selection packet, reply, inspector commit and frame. A correct heading on the previous card is a false positive.

3. For padding, require each input value in order. Compare frame sampling with driver round trips. If both spike, inspect long tasks, guest validation and layout. If only the driver spikes, measure selector resolution before changing product code.

4. Read main.jsx before Apply. Commit immediately after typing, inspect the exact diff, then undo. Separately cancel a scrub and change selection while the host is reconciling. Reject any optimization that writes early or reuses stale authority.

## Reproduction

Run from the [repository root](../../README.md) on a disposable checkout. Install root dependencies first with npm ci --ignore-scripts. Use the supported Node version and set CHROMIUM to the browser executable. Build before testing to avoid a stale connector.

```sh
npm run build:connect
QUIL_PROFILE=1 node --test tests/workspace.mjs
node --test tests/inspection.mjs
```

## Record the result

Keep revision, environment, expected and observed effects, protected controls, first failure and retry outcomes. [Evidence conventions](../EVIDENCE.md)

[E009](../experiences/E009-150-preview-changes-should-equal-one-durable-edit.md) · [E018](../experiences/E018-fast-engine-probes-did-not-guarantee-a-smooth-canvas.md) · [E022](../experiences/E022-selection-and-dialog-locking.md) · [E023](../experiences/E023-numeric-preview.md) · [E024](../experiences/E024-latency-clocks.md) · [E029](../experiences/E029-inspector-race.md)
