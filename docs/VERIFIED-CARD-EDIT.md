# Reversible card edit

The desktop proof is scoped to the bundled two-card studio. The fixed target is example/cards.css. The production code of an arbitrary imported project has no write access through this bridge.

## Trace

| Stage | Evidence |
| --- | --- |
| M05 layout | Both single-column 360px grids, exact card IDs, border box, padding, overflow, size, alignment and protected sibling geometry |
| M06 commands | The inspector and resize handle use a frozen starting source, increasing sequences and one command ID. The last accepted input wins. Escape, pointer cancellation and lost capture restore the draft |
| M07 transformation | Only an existing width, radius or alignment in the example grammar is eligible. The host derives the result and checks a one-property difference. The existing Reset control restores the session baseline |
| M08 validation | Preview has to match the derived result. The main process checks the original file, layout dependencies and current frame before persistence. The private transaction object consumes the exact one-use ticket |
| M09 transaction | Private journal, flushed sibling file, repeated source and dependency checks, replacement, byte check and receipt. Rebuild a fresh style element from confirmed source and measure both cards |
| M10 history | A confirmed transaction enters history once even when the preview is wrong. Undo and redo recheck the current version and use the same write and verification path |

At 100% zoom the centered card starts at x=29 with width 302. Moving the handle 10px changes the existing width to 322px, with x=19. Reserve stays at x=0, width 280. Both remain 184px tall. The inspector produces the same change. The browser-only demo remains session-only.

## Failure behavior

- A rejected preflight leaves a visible draft. A lost reply is retried with the original command ID. A changed payload under that ID fails.
- **Saved, unverified** means the exact replacement reached disk. Verify again checks the same transaction against current bytes, dependencies and a rebuilt stylesheet. It cannot issue another write.
- The private recovery file lives next to the stylesheet and is excluded from Git. It contains source text. On reopening, original bytes retire the pending journal, replacement bytes restore a pending receipt, and a third version blocks mutation for review. A changed dependency also blocks resuming the saved transaction.
- The in-memory history is session-scoped. A pending save can be reconciled after a restart. A full history of previously verified sessions is outside this proof.

## Reproduce on Linux

Run the build, npm test, check:browser, check:desktop and check:edit with HEADLESS=1 and CHROMIUM set for the standalone tests. The Electron test uses a disposable app copy. It sends 149 synthetic pointer updates under real capture and a final mouse move. It verifies the source before release, checks both input paths and injects sibling drift before and after persistence. The transaction tests also stop a separate process after journaling and after replacement. They report 150 pure draft updates separately from browser selection timing.

## Guarantees and limits

The host requires a regular single-link canonical file and preserves permission bits. It flushes the sibling and, on Linux, the containing directory. Serialization is within this process. An external writer can still race the final comparison and rename. No cross-process compare-and-swap guarantee, power-cut guarantee, general project writer, arbitrary dependency discovery, Windows or macOS support is claimed. The fixture checks the bundled CSS rebuild and layout. It does not rebuild arbitrary React applications or implement the full general-purpose engine ports.
