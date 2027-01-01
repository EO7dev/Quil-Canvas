# E002 · The right number was not proof of the right owner

**Origin:** Quil-Canvas, Early source mapping and shared component tests. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** source provenance, CSS, identity, scope, negative controls

## Situation

We needed to turn a mounted visual property into the exact authored declaration. Several CSS rules could share the same number, and many mounted elements could share a component.

## What failed or did not establish the goal

A generated unrelated sheet incorrectly blocked a width edit. A same-count affected set could be wrong, and one mounted page could conceal uses elsewhere. Lexical callers and matching values were insufficient evidence.

## What was tried instead

Chromium evidence identified the actual winning declaration per requested property; original UTF-16 spans and dependencies were verified. Independent fixtures named affected IDs and protected overrides. Scope choices were gated by proven reach.

## Observed outcome

In the shared-card baseline, instance changed b1, page changed b1/b2/b3, global changed those plus r1/r2. An explicit 300px override and unrelated card survived. Incorrectly blocking unrelated CSS was fixed without ignoring competing rules.

## How this experience may transfer

When several resources look alike, separate canonical identity from display and observed value. Compare exact affected/protected resource sets, not merely a count. Gather evidence concerning the specific requested action.

## Conditions and limitations

Unloaded consumers and opaque relevant rules remained unproven. Some operations appropriately refused; observed mounts were not exhaustive source reach.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/pull/22
- https://github.com/EO7dev/Quil-Canvas/pull/23
- https://github.com/EO7dev/Quil-Canvas/pull/30

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E003](../experiences/E003-transform-chains-and-runtime-abstractions-changed-ownership.md) · [E011](../experiences/E011-a-width-proof-could-be-substituted-for-height.md)

Further reading · [code-native-editing](../03-code-native-editing/README.md)
