# E005 · Discovery, launch, attachment and execution were different rights

**Origin:** Quil-Canvas, M02 and M02.5 runtime. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** process lifecycle, trust boundary, permission, MCP

## Situation

The browser needed to open and run local React/Vite projects, including connecting to servers someone else started. Project configs and scripts execute with local permissions.

## What failed or did not establish the goal

Recognizing a package or seeing a server did not justify running arbitrary scripts or claiming a server. Killing an external server on disconnect would destroy someone else's work. Linux process cleanup did not imply native Windows process ownership.

## What was tried instead

The picker reviewed exact script and root before approval. Owned launches and external attachments had separate lifetime rules; attached ordinary sessions remained interaction-only. A lost launch response used recovery/status. Browser authority was distinct from MCP observation/proposals, and cooperative filesystem access was not treated as confinement.

## Observed outcome

Linux Vite lifecycle, real SDK integration, crash and restart coverage passed on documented revisions; native Windows Job Object checks separately tested repeated launches, stop, timeout and crash.

## How this experience may transfer

When software observes or manages external resources, ownership and authority are not inferred from access. Distinguish resource discovered, connected, owned, allowed to mutate and safe to terminate.

## Conditions and limitations

No blanket isolation guarantee; arbitrary projects, commercial agent integration and macOS were not verified in those runs.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/pull/62
- https://github.com/EO7dev/Quil-Canvas/pull/63
- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/M02.5-Verification.md

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E004](../experiences/E004-watchers-missed-changes-that-invalidated-a-permission.md) · [E017](../experiences/E017-successful-synthetic-deployment-wasn-t-real-release-qualification.md)

Further reading · [runtime-and-frameworks](../04-runtime-and-frameworks/README.md) · [architecture](../09-architecture/README.md)
