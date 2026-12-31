# E003 · Transform chains and runtime abstractions changed ownership

**Origin:** Quil-Canvas, Framework/source adapters. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** compiler, source maps, aliases, CSS modules, Tailwind, React props

## Situation

We expanded source inspection from literal JSX/CSS to transformed files, CSS Modules, Tailwind breakpoints and CSS-in-JS. Generated code was not the file a user wanted to change.

## What failed or did not establish the goal

A broken middle source map still produced a rendered element, adjacent identical components could be confused, two utilities at the same breakpoint could reorder, inherited tokens could resolve at a different owner. A generated class alone could not prove the authoring site.

## What was tried instead

We recorded installed compiler and artifact identity, traced each supported transform back to a unique original span, checked compiled rule and exports and preserved Unicode/CRLF. Separate adapters supplied evidence to one ownership resolver; dynamic or ambiguous expressions remained unresolved.

## Observed outcome

The recorded Vite transform fixture tracked ranges through three transforms; a broken neighbouring map refused without disabling the valid adjacent button. Tailwind controls verified 768–1023px width 320→336 while keeping adjacent breakpoint values and sibling unchanged.

## How this experience may transfer

When a system translates data through intermediate representations, map its evidence across every relevant stage. Isolate failures to the affected capability and do not grant authority based on an output that happens to look right.

## Conditions and limitations

Only tested transform/utility/CSS-in-JS profiles were established. General arbitrary executable config, dynamic calls and unknown expression evaluation were not qualified.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/pull/24
- https://github.com/EO7dev/Quil-Canvas/pull/25
- https://github.com/EO7dev/Quil-Canvas/pull/26
- https://github.com/EO7dev/Quil-Canvas/pull/31

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E002](../experiences/E002-the-right-number-was-not-proof-of-the-right-owner.md) · [E012](../experiences/E012-199-failures-were-two-architectural-problems.md)

Further reading · [code-native-editing](../03-code-native-editing/README.md)

Follow-up: [E031](E031-imported-global-owner.md) separates an exact imported CSS compiler mapping from opacity elsewhere in the rendered cascade.
