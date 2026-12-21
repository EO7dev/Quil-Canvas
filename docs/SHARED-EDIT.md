# Shared editing v0.2

The opt-in desktop coordinator is in desktop/scoped.mjs. A trusted studio calls begin once for a new edit intent. The project preview never hosts the approval dialog. The committed selection and an independent source inventory supply the resolver in desktop/instance.mjs. The host supplies a clean build and render adapter and displays src/editor/scope-dialog.mjs in a separate trusted document.

Selection alone is passive. The prompt lists exactly three choices. A disabled option explains what cannot be proven. Escape, Cancel, dismissal and capture loss before saving discard the decision. Inspection remains possible with every option blocked. Updates reuse the same in-memory handle for that gesture. The coordinator rejects copied handles, cross-session decisions and stale commands. It rechecks the selection and impact after verification and before issuing the private transaction ticket.

## First supported project

Run `npm run check:shared` after installing the locked dependencies. Set CHROMIUM to a local executable or run with HEADLESS=1 and QUIL_TEST_ELECTRON=1 on Linux. The test uses separate app, studio and clean-build pages. It passes a trusted inventory with original JSX offsets, component identity, route and all 22 mounted IDs. It builds both sources with Vite and Tailwind, reloads the production code in a fresh document and checks the generated CSS, labels, widths and positions. The tests use temporary copies. The default two-card studio remains on the unshared path.

| Width | First caller after | Second caller and 20 protected rows |
| --- | --- | --- |
| 767 | 256 | 256 |
| 768, 900, 1023 | 336 | 320 |
| 1024, 1280 | 384 | 384 |

The edit replaces one complete md:w-80 token with md:w-[336px]. A separate production rebuild verifies the saved source. No theme, predicate or amount expression changes. The receipt identifies the exact before and after revisions. Undo and redo recompute the two complete render matrices and refuse any difference outside the original approval.

## Negative controls and limits

Run `npm test` for consent, replay, missing samples, changed files, changed target, canceled validation, shared receipt and recovery controls. The first adapter accepts the fixture's 768–1024px interval, integer widths up to the 360px cell limit and a directly supplied class literal. Page and global choices require independent strategies. No router discovery, unknown projects or automatic authorization follows from a mounted count. An unresolved interrupted shared transaction blocks opening another edit until reconciled. The default editor has no arbitrary-project import flow.
