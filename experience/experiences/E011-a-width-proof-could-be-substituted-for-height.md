# E011 · A width proof could be substituted for height

**Origin:** Quil-Canvas, M07b–e expansion. Historical build experience, recorded 30 December 2026.

**Retrieval cues:** contract, type safety, property identity, cross-boundary validation

## Situation

We were extending one proven padding command to width, height, radius, edges, gaps, typography, paint and text.

## What failed or did not establish the goal

A property substitution regression failed before the fix: equal numeric values could be used for a different property. CSSOM represented zero letter spacing as normal, and text restoration could overwrite an app-authored value even if the final string matched.

## What was tried instead

We added property-specific grammars and bound the property through capture, assessment, preview, finish, journal and receipt. CSSOM normalization was limited to observed representation, not authored ownership. Text operations used parsed UTF-16 spans and exact Text node restoration, rejecting foreign mutation.

## Observed outcome

PR #69 reports 35/35 M07b, 47/47 M07c, 70/70 M07d and 82/82 M07e command-browser tests on their exact historical revisions. Existing assertions remained intact.

## How this experience may transfer

When a previously single-purpose workflow generalizes, audit every implicit assumption in its contract and recovery path. A contextually valid value can still be invalid for the intended operation.

## Conditions and limitations

The tested literal properties were bounded; no arbitrary CSS/JSX expressions or broad unsupported scope was implied.

## Evidence

- https://github.com/EO7dev/Quil-Canvas/pull/69

**Confidence:** grounded in documented historical project evidence; transfer is an analogy to evaluate, not a universal rule.

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E002](../experiences/E002-the-right-number-was-not-proof-of-the-right-owner.md) · [E023](../experiences/E023-numeric-preview.md)

Further reading · [code-native-editing](../03-code-native-editing/README.md)
