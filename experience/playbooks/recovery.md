# Diagnose a missing undo or a lost reply

1. Work on a disposable fixture. Record the starting bytes, protected property, session, command ID and last intent. Keep credentials and source contents out of shared logs.

2. If a reply disappears, query the existing command. Check the receipt and disk separately. If a third revision is present, preserve it and stop automatic writing. If only rendering is pending, recheck the existing receipt.

3. Reload the guest after saving and try Undo without selecting again. Let explicit picks invalidate recovery. Change route or duplicate the target to check refusal. Classify a 400 by operation, timing, frame lifetime and error code before attributing it to corruption.

4. Check each undo and redo against the expected bytes. Test a new edit after undo and verify redo is retired. For crash boundaries use the M09 fixtures, never a real project.

## Reproduction

Run from the [repository root](../../README.md) on a disposable checkout. Install root dependencies first with npm ci --ignore-scripts. Use the supported Node version and set CHROMIUM to the browser executable. Build before testing to avoid a stale connector.

```sh
npm run build:connect
node --test tests/commands.test.mjs
QUIL_RECOVERY=3 node --test tests/workspace.mjs
```

## Record the result

Keep revision, environment, expected and observed effects, protected controls, first failure and retry outcomes. [Evidence conventions](../EVIDENCE.md)

[E004](../experiences/E004-watchers-missed-changes-that-invalidated-a-permission.md) · [E010](../experiences/E010-undo-broke-after-our-own-correct-save.md) · [E015](../experiences/E015-compare-and-rename-had-a-lost-update-race.md) · [E016](../experiences/E016-saved-verified-and-recoverable-were-different-facts.md) · [E021](../experiences/E021-render-proof-was-pending-even-after-correct-write.md) · [E028](../experiences/E028-undo-without-reselection.md)
