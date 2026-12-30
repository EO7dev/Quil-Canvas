# E004 · Watchers missed changes that invalidated a permission

**Origin:** Quil-Canvas, M01 project discovery. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** staleness, filesystem, caching, dependency invalidation, workspace boundaries

## Situation

Quil indexed source files and watched project changes while retaining proof of source ownership. A project could be a monorepo with multiple package managers and same-named modules.

## What failed or did not establish the goal

Missed notifications allowed changed or newly created Vite configs to leave stale mappings usable; sibling package metadata entered the wrong index; root lockfile changes were missed; equal component names lost their defining module identity.

## What was tried instead

Critical checks reread actual bytes, hashes and the set of build inputs, not just watcher events. Source leases bound the canonical workspace and file revision. Discovery remained non-executing; uncertain imports and routes stayed unresolved.

## Observed outcome

Regressions exercised atomic rename, permission denial, missed events, root metadata, exact untouched bytes, scoped ownership and resource cleanup. Four monorepo cycles ended with zero watchers and sessions in the documented fixture.

## How this experience may transfer

For caches, authorization leases and derived indexes, think of notifications as invalidation hints. A critical operation needs fresh authoritative evidence. Dependency membership changes can matter as much as the contents of known dependencies.

## Conditions and limitations

Scanner support was bounded; permission and watcher behavior on macOS and Windows was not established by those Linux checks.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M01-Verification.md

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E005](../experiences/E005-discovery-launch-attachment-and-execution-were-different-rights.md) · [E015](../experiences/E015-compare-and-rename-had-a-lost-update-race.md)

Further reading · [production-engineering](../01-production-engineering/README.md) · [architecture](../09-architecture/README.md)
