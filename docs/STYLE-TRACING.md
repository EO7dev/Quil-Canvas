# Read-only CSS inspection

Enable the development adapter with `createMapper(root, files, buildInputs, { styles: true })`. Include every original CSS file, including composed modules, in the approved files. Start Vite with the mapper plugin, wait for imports to load and attach to the preview. Call `session.explainStyle(observation, property, inventory?)` on a fresh selection.

The host can supply an independent inventory of DOM IDs in the form `{ instance: "b1", page: ["b1","b2","b3"], global: ["b1","b2","b3","r1","r2"] }`. The comparison only describes the observed document. It cannot prove component identity, discover unmounted routes or authorize edits. All three choices stay disabled. A new selection, changed theme, new style rule or source revision requires fresh evidence.

## Reading the result

- The owner points at the full consumer expression. The literal points at the active pixel value. Both use half-open UTF-16 offsets and original file revisions.
- Tokens record the defining element, reference, computed substitution and the selected element's value. An inherited alias keeps its original context. Fallbacks list unavailable names in evaluation order.
- Candidates list observed consumers and lexical references in approved styles. The three scope comparisons reject unknown, shared or incomplete coverage. A project token has separate consumers and cannot serve as the component default. Layout permission remains false even when the declaration is known.
- Module exports come from Vite's PostCSS callback. Local class rules and one level of composition are checked against the full live CSSOM. Generated selectors are evidence only. The v0.1 binding API does not grant module or custom property edits.

## Reproduce

Run `npm run check:styles` with CHROMIUM pointing at an installed Chromium executable, or set QUIL_TEST_ELECTRON=1 and HEADLESS=1 on Linux to exercise the Electron preview through Playwright. Run `npm test` for the compiler rejection controls. The style suite creates a temporary React app for each run, with both route groups mounted for a simultaneous census. The separate `npm run check:scope` suite exercises real navigation.

| Independent input | Original value or reference | Expected consumers |
| --- | --- | --- |
| Billing caller | theme.css [160,167) | b1 |
| Billing provider | theme.css [128,135) | b1, b2, b3 |
| Product fallback | theme.css [258,263) | b1, b2, b3, r1, r2 |
| Same-file composition | card.module.css [17,20) and [63,66) | module |
| Cross-file composition | base.module.css [17,20) and card.module.css [64,67) | module |

The test prints generated class lists, source revisions and exact ID comparisons. No fixture edit enters history. External-edit tests deliberately replace a disposable source and verify that the caller's bytes survive.

## Limits

Supported expressions are single nonnegative pixel lengths and bounded whole-value var() chains. Complex substitutions, cycles, registered properties, global selectors, collisions, ambiguous shorthand and unverified compilers are refused. Runtime registrations that change computed values are detected through disagreement. A registration with identical observable values cannot be ruled out by CSSOM. Unloaded modules need a new attachment after loading. Collecting contextual token values across the document carries a cost, so this adapter stays opt-in.
