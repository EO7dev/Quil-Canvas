# E028 · Correct undo still interrupted every edit

**Retrieval cues** — undo, redo, HMR, HTTP 400, selection, history, focus

## What happened

The recovery audit recorded 69 exact restorations, 69 reselections and 42 HTTP 400 responses. Counting only file checks would have described a perfect workflow. A person still had to find the element after every refresh.

## What changed and what we saw

Quil keeps command history outside the keyed inspector. Reconnection retains the board while the new document must prove the target again. In a shorter practice run three immediate undo/redo pairs and a final undo restored the expected bytes without a new pointer selection or a recorded 400.

## When to reconsider

This shorter run cannot explain all 42 historical responses. Record the RPC operation and whether the frame was retired, without logging private payloads. Explicit user selection, an ambiguous repeated component or a changed scenario must still prevent automatic restoration.

## Evidence

[Implementation 8054ecb](https://github.com/EO7dev/Quil-Canvas/commit/8054ecb3ea17e896df808a9e33c3925421444b01) · [src/editor/LivePreview.tsx](../../src/editor/LivePreview.tsx) · [src/editor/useLivePadding.ts](../../src/editor/useLivePadding.ts) · [runtime/inspection.js](../../runtime/inspection.js) · [tests/workspace.mjs](../../tests/workspace.mjs) · [tests/inspection.mjs](../../tests/inspection.mjs)

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E006](../experiences/E006-a-mounted-node-was-not-a-durable-identity.md) · [E010](../experiences/E010-undo-broke-after-our-own-correct-save.md) · [E021](../experiences/E021-render-proof-was-pending-even-after-correct-write.md) · [E022](../experiences/E022-selection-and-dialog-locking.md)

Further reading · [design-software](../02-design-software/README.md) · [user-experience](../06-user-experience/README.md) · [architecture](../09-architecture/README.md) · [product-judgment](../10-product-judgment/README.md)
