# E006 · A mounted node was not a durable identity

**Origin:** Quil-Canvas, M03 and M03.5 browser inspection. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** DOM recycling, logical identity, asynchronous responses, UI events

## Situation

A user could inspect a mounted dialog, row or control, navigate, switch modes, or receive an agent request during a render. React reconciliation can replace or recycle nodes.

## What failed or did not establish the goal

Position-only matching and identical replacement were unsafe. A repeated JSX site could represent many mounts. A background health/read lock could compete with shutdown. Selection could also accidentally submit a form.

## What was tried instead

We separated document/mount identity, logical key and source candidate. Replaced mounts, tracked ancestor key changes, duplicate keys and stale generation replies revoked authorization. Inspection overlays used measured bounds; interaction and selection were distinct. Shutdown waited for cleanup and reserved the necessary channel.

## Observed outcome

In real browser tests, inspected modal rectangles matched between outline and nested control at 50%, 100% and 200% zoom, with zero unintended submissions; form submitted once after returning to Interact.

## How this experience may transfer

For UI, async work or distributed resource references, an identifier needs a lifetime and version. A resource that currently looks identical need not be the one previously authorized. Design UI gesture ownership explicitly.

## Conditions and limitations

Node reuse without an observable key change remained undetectable; complex paint/clipping and layout geometry could be approximate.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/pull/64
- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M03.5-Verification.md

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E007](../experiences/E007-reproducible-state-was-not-arbitrary-control-of-app-logic.md) · [E028](../experiences/E028-undo-without-reselection.md)

Further reading · [design-software](../02-design-software/README.md)
