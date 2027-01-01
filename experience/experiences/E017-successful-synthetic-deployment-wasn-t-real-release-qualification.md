# E017 · Successful synthetic deployment wasn't real release qualification

**Origin:** Quil-Canvas, Quil Connect. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** deployment, connector, environment, OS, capability, evidence

## Situation

Moving the editor to a browser with local compute let frontend delivery and repository access evolve separately. The local npm package needed login/pairing, launch, supported OS and upgrades.

## What failed or did not establish the goal

A simulated HTTPS studio and simulated Claude CLI passed some connector checks, but they did not prove DNS, TLS, native browser permission prompts, enterprise policies or real Claude integration. A denied browser permission initially still issued a request.

## What was tried instead

We exercised offline packed installation, pinned origin pairing, wrong protocol and credential replay, actual loopback RPC and real Vite. Fixed the permission check before pairing. Separate gates remained for real hosting, clean machines, registry, upgrade and commercial-agent integration.

## Observed outcome

The connector local report documented seven connector cases and actual CSS observed 200→246. Its HTTPS test used fixture-served HTML, not public hosting; no public npm release was established by that evidence.

## How this experience may transfer

Distinguish feature tests from environment-specific release tests. A real dependency or environment needs a real qualification when its behavior is central to the product promise.

## Conditions and limitations

Simulation is useful for deterministic failure injection. It must be labelled and cannot substantiate unsupported live claims.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/blob/b5d05a67da530eff670145c91595f2538f7752da/docs/Connect-Verification.md
- https://github.com/EO7dev/Quil-Canvas/pull/75

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E005](../experiences/E005-discovery-launch-attachment-and-execution-were-different-rights.md) · [E025](../experiences/E025-parallel-preview-recovery.md)

Further reading · [testing-and-verification](../08-testing-and-verification/README.md) · [product-judgment](../10-product-judgment/README.md)
