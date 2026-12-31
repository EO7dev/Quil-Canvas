# When the process dies after writing

A file can change while Quil still owes the user an answer. Start a recovery investigation with the file identity, the intended bytes, the last durable marker and the status of the original command. Retrying from an empty inspector can create a second edit.

## What Quil exposed

M09 exposed a subtle interaction between safe publication and safe opening. A staging link still existed when readback failed. Discovery saw a multiply linked source and refused to reopen it. Removing the discovery check would also have admitted real aliases. The writer retired its own staging link earlier and recovery checked a dead writer’s claim before indexing.

## How to use that lesson

In a new writer, inject a competing rename after validation and kill the process on either side of installation. Reopen twice. Preserve a third revision, distinguish a live owner from an abandoned claim, and count receipts. A missing path after the durable marker might be a user deletion. Stop for review when those histories are indistinguishable.

## Trace the reasoning

[E004](../experiences/E004-watchers-missed-changes-that-invalidated-a-permission.md) · [E015](../experiences/E015-compare-and-rename-had-a-lost-update-race.md) · [E016](../experiences/E016-saved-verified-and-recoverable-were-different-facts.md) · [E010](../experiences/E010-undo-broke-after-our-own-correct-save.md)

[docs/M09-Verification.md](../../docs/M09-Verification.md) · [tests/coordination.mjs](../../tests/coordination.mjs) · [docs/M10-Verification.md](../../docs/M10-Verification.md)

[Diagnose a missing undo or a lost reply](../playbooks/recovery.md) · [Task index](../MEMORY.md)

- [E032 · A batch needed the same honesty as a one-file write](../experiences/E032-group-capture-recovery.md): exclusive grouped publication and dead-writer claims.
