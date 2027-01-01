# Separate startup, compilation and proof

1. Use the repository Next fixtures with their matching Next dependencies. Save the plan. Confirm 768px, App Router and the actual compiler for each named case. If the plan changes, match configurations before comparing numbers.

2. For a startup timeout capture the server and first route milestones. For a saved-unverified edit record source bytes, current revision, applied property, receipt, protected elements and the last proof signal.

3. Hold a font only in the dedicated test. A pending signal can justify bounded waiting. Mismatch, missing evidence or unsupported ownership must not become success by timeout.

4. Preserve the first attempt and each retry separately. Check undo and redo independently on the ordinary authored app as well as the managed preview. A compact pass is limited to the selected cases.

## Reproduction

Run from the [repository root](../../README.md) on a disposable checkout. Install root dependencies first with npm ci --ignore-scripts. Use the supported Node version and set CHROMIUM to the browser executable. Build before testing to avoid a stale connector.

```sh
npm run build:connect
node scripts/m07-compact.mjs --plan --only=16,17,21
node scripts/m07-compact.mjs --only=16,17,21
node --test --test-name-pattern="Turbopack app" tests/next-render-readiness.mjs
```

## Record the result

Keep revision, environment, expected and observed effects, protected controls, first failure and retry outcomes. [Evidence conventions](../EVIDENCE.md)

[E003](../experiences/E003-transform-chains-and-runtime-abstractions-changed-ownership.md) · [E011](../experiences/E011-a-width-proof-could-be-substituted-for-height.md) · [E012](../experiences/E012-199-failures-were-two-architectural-problems.md) · [E013](../experiences/E013-webpack-success-concealed-a-turbopack-and-custom-config-gap.md) · [E021](../experiences/E021-render-proof-was-pending-even-after-correct-write.md) · [E027](../experiences/E027-next-retries.md)
