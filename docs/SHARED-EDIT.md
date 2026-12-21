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

## Multiple scopes for a profiled component

Use the trusted host's componentResolver with a revision-bound project profile, a committed mount inspection callback and a fresh render adapter. A profile lists the component definition, page owner, known route inventory, width slot in each supported scope, overrides and unknown consumers. The profile must be supplied independently of app code. Unknown coverage prevents a grant. This path supports the profiled structure only. It does not infer complete route ownership from CSS or DOM IDs.

The resolver parses the original JSX and verifies a caller attribute or named constant inside the expected function. It compiles an isolated change at each eligible slot before presenting choices. The engine then checks the actual requested width, fresh source, identity and complete protected matrix again before saving. Page and global require separate confirmation. Scoped controls keep handles in the host. The UI receives the affected IDs and displays a provisional status while the isolated preview is available. A new selection and fresh profile are needed after a source revision changes.

### Fixture and commands

Run `npm run check:component` with CHROMIUM pointing at an installed Chromium executable. The Linux Electron option uses HEADLESS=1 and QUIL_TEST_ELECTRON=1. Each input and scope pair starts at the same unmodified source in a separate directory. The test harness mounts the trusted controls in one document, the project in another and each isolated candidate in a clean preview. It uses actual clsx, a local cn wrapper, tailwind-merge and a CVA recipe. No helper or recipe source is rewritten.

| Choice | Original half-open span | Source strategy | Required changed IDs |
| --- | --- | --- | --- |
| This instance only | [698,705) | Existing width prop on the unique first caller | b1 |
| Entire page | [645,652) | Existing Billing constant | b1, b2, b3 |
| Global component | [392,399) | Existing Card default | b1, b2, b3, r1, r2 |

Compare six widths on Billing, Reports and a reversed Billing list. Reload Reports with a new r3 to check future inheritance. A separate run protects an explicit b3 override and disables incomplete page coverage. Both the unrelated module's Card and a spacing-token consumer stay protected. A missing scan root is a regression case because removing the last scanned md:w-80 shrinks the unrelated Card. Reject omitted classes and unrelated padding changes even if the selected width looks correct.

Tests also exercise a conditional caller slot and explicit reassignment between two approved token references. That check uses a controlled render adapter. It does not establish support for arbitrary CSS variables, recipes or runtime expressions. Shared layouts, omitted route evidence and repeated records require specific proof. Other projects, nested routers and templates with unverified reach stay disabled.
