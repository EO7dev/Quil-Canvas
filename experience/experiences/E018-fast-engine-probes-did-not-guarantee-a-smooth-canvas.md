# E018 · Fast engine probes did not guarantee a smooth canvas

**Origin:** Quil-Canvas, M05/M08 benchmark and editor development. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** performance, latency, virtual artboards, user research, UX

## Situation

We measured several layout/inspection operations at 10,000 elements and later developed virtualized browser artboards and direct editing.

## What failed or did not establish the goal

A narrow p95/benchmark measured specific engine paths, not browser paint, pan FPS, selection experience or onboarding. Scripted test users already know which controls to click. Virtualization could remove a user's active state.

## What was tried instead

Separate performance budgets for user-visible tasks and core operations. The connector preserved bounded safe UI state across reload and used explicit state ownership; distant views could be virtualized but active drafts needed protection. Real usability requires first-time users, not just scripted walkthroughs.

## Observed outcome

The documented M08 local p95 values were 0.8, 0.5, 15.5, 36.0 and 70.6ms for context, fingerprint, impact, host context and host assessment. All met that benchmark's limits. No continuous canvas performance conclusion follows.

The earlier CSS-in-JS benchmark at 10,000 cards measured warm selection p95 of 5,133.2ms (Emotion) and 6,846.7ms (styled-components), while preview frame p95 was 16.8ms for Emotion and 50ms for styled-components. This measured different workloads in a single pre-cache-isolation Linux run; it is not current performance telemetry. Selection ownership checks walked the whole document and transferred per-node evidence. This demonstrated why ownership proof belongs outside the per-frame pointer loop, while still being required at commitment.

## How this experience may transfer

Measure the metric users experience as well as the internal metric. Optimize hot paths without making stale evidence authoritative. Narrow, deterministic layer tests plus representative interaction tests can reduce feedback time.

## Conditions and limitations

Browser FPS, installation ease and actual product onboarding need independent measurements. Artboard state preservation covers supported safe fields, not arbitrary stores or operations.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M05-Read-Only-Assessment.md
- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M08-Verification.md
- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/Quil-Deployment-Plan.md

- https://github.com/EO7dev/Quil-Canvas/blob/13cfa3f4b60d39fce91279bb12d64652165d4aef/docs/CSS-IN-JS.md

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E022](../experiences/E022-selection-and-dialog-locking.md) · [E024](../experiences/E024-latency-clocks.md)

Further reading · [performance](../05-performance/README.md)
