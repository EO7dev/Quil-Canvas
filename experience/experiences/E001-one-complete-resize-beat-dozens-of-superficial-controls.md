# E001 · One complete resize beat dozens of superficial controls

**Origin:** Quil-Canvas, Early Electron card fixture. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** prototype, vertical slice, feature scope, interface boundaries

## Situation

We wanted a real visual editor. The initial example isolated two React cards with known layout, an editable width and an independent sibling. This narrowed the problem without faking the persistence path.

## What failed or did not establish the goal

A broad generic editor would have had too many unknowns at once. The prototype did not establish arbitrary React support, so treating it as such would have hidden the difference between a demo and a product.

## What was tried instead

We measured the pointer relative to zoom and alignment, calculated CSS width, updated one shared draft, previewed and saved one guarded source change. Inspector and canvas used the same draft. Exact source and independent reload verified persistence; undo returned the initial bytes.

## Observed outcome

One focused workflow supplied an architecture later features could reuse. A centered 302px card resized to 322px from a 10px right-handle move at 100% zoom. The sibling remained unchanged.

## How this experience may transfer

When a feature spans rendering, domain logic, persistence and UX, a narrow vertical example can expose boundary assumptions faster than a large first implementation. The example needs genuine production-like effects, not simulated success.

## Conditions and limitations

The two-card geometry was fixed and the iframe trusted; general layouts and imported projects needed separate work.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/ARCHITECTURE.md
- https://github.com/EO7dev/Quil-Canvas/pull/28

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E009](../experiences/E009-150-preview-changes-should-equal-one-durable-edit.md) · [E023](../experiences/E023-numeric-preview.md)

Further reading · [design-software](../02-design-software/README.md) · [product-judgment](../10-product-judgment/README.md)
