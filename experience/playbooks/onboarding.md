# Observe a first edit without coaching

1. This is a study protocol. No participant results have been recorded. Prepare a fresh checkout per participant. The audited connector requires Node 24.11 through 24.x. Follow the root README for the current startup path.

2. Recruit three first-time users with consent. Give each a simple task. “Open Orbit, change the balance card padding from 30 to 38, show where it changed in code, then restore the original.” Do not supply the navigation sequence.

3. Record time to workspace, first selection, preview, verified edit, Code and restoration. Mark each prompt, wrong turn, lost focus and reselection. Ask when the file changed. Compare the answer with the bytes.

4. Repeat layout checks at 1280×720, 1366×768, 1440×900 and 1920×1080. Keep installation issues, interaction timing and comprehension separate. Record anonymized observations only.

## Reproduction

Run from the [repository root](../../README.md) on a disposable checkout. Keep the one-time studio URL private.

```sh
node -v
npm ci --ignore-scripts
npm run practice
```

## Record the result

Keep revision, environment, expected and observed effects, protected controls, first failure and retry outcomes. [Evidence conventions](../EVIDENCE.md)

[E001](../experiences/E001-one-complete-resize-beat-dozens-of-superficial-controls.md) · [E017](../experiences/E017-successful-synthetic-deployment-wasn-t-real-release-qualification.md) · [E021](../experiences/E021-render-proof-was-pending-even-after-correct-write.md) · [E028](../experiences/E028-undo-without-reselection.md)
