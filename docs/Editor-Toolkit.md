# Quil editor toolkit

Use this checklist when building the visual editor for the live application. It records planned controls and acceptance checks. It does not change milestone numbering or the [engine contract](../contracts/Quil-Engine-Contract.md). An unchecked item may already have partial engine support. Check it off only when the complete interaction works in a documented project configuration.

## First end-to-end task

Select a dashboard card, drag its horizontal padding from 16 to 24 px, set the gap between children to 12 px, and make the title fill the available width. Preview a narrow viewport with a long title. Apply the change to this page, reload, then inspect the same card on another page. The other page must retain its original styling. If page isolation cannot be proven, explain why before any write.

Build this path first. Use the same controls for direct manipulation and inspector entry. Keep source details behind **Explain source**.

The [M06 live command plan](M06-Plan.md) implements the first part of this task: existing uniform pixel padding in the base rule, with numeric/arrows, scrubber and canvas spacing entry, cancellation, one save, recovery and guarded undo/redo. The broader box-spacing checklist below remains open: independent edges/axes, margins, tokens and conditional live edits are separate slices. A proven scope in one source strategy does not imply the same scope in another.

## Essential controls

### Layout and spacing

- [ ] **Box spacing** — padding and margin on all sides, linked axes or individual edges. Support auto margins. Drag handles, type values or nudge with arrow keys. Escape cancels a drag.
- [ ] **Gaps** — edit row and column gaps together or independently. Highlight the owning container and all affected spaces while dragging.
- [ ] **Sizing** — width, height, minimum and maximum, fixed, hug contents, fill available space and aspect ratio lock. Offer only modes supported by the parent layout. Preserve units and show the resolved size.
- [ ] **Flex layout** — row, column, wrap, alignment, justification, distribution, grow, shrink and per-child alignment. Preview wrapping with uneven children.
- [ ] **Grid** — show tracks, edit row and column counts, track sizes, gaps, child spans and alignment. Disable handles when track geometry is uncertain.
- [ ] **Order** — move earlier or later within the same layout using buttons or keys. Preserve focus and reading order. Block ambiguous repeated items. No free positioning on the canvas.
- [ ] **Overflow** — visible, hidden, clip, auto or scroll per axis. Flag clipped content and unexpected horizontal scrolling.

### Typography and appearance

- [ ] **Text style** — font family, available weights, style, size, line height, letter spacing, alignment, decoration and case. Distinguish inherited and local values.
- [ ] **Text fit** — wrapping, single-line ellipsis and line clamp. Test long words and multiline content.
- [ ] **Colour** — text, background and border colours, alpha and element opacity. Offer project swatches, a picker and direct input. Show contrast where the background is measurable.
- [ ] **Edges and depth** — border width, style and colour per side, linked or individual corner radii, shadow offset, blur, spread, colour and inset.
- [ ] **Design tokens** — search and apply existing spacing, colour, radius and typography tokens. Snap handles to tokens optionally. Reset a local override to inheritance. Changing a token definition requires a separate explicit shared edit.

### Content and components

- [ ] **Text** — double-click to edit literal copy inline, confirm or cancel. Preserve nested markup. Keep generated, translated and data-bound values intact.
- [ ] **Images** — choose an existing project asset, edit alternative text, fit and focal position. Preview a missing asset.
- [ ] **Icons** — swap from the project's available icons and adjust size and colour. Preserve accessible names.
- [ ] **Component properties** — expose verified variants, sizes, labels, icon slots and booleans as relevant controls. Prefer the component's public properties. Never replace a live expression with its current value.

### Responsive and state editing

- [ ] **Viewports** — resize continuously, enter dimensions and jump to existing breakpoints. Show the active rule. Separate preview width from the breakpoint being edited.
- [ ] **Responsive overrides** — change layout, spacing, sizing and visibility at a supported breakpoint. Reset that override. Verify just below, at and above the boundary.
- [ ] **Interaction states** — preview default, hover, focus, focus-visible, active, selected, disabled and invalid where applicable. Edit the matching style only. Preserve keyboard focus visibility.
- [ ] **Application states** — use verified [state scenarios](M03.5-Plan.md) for loading, empty, success, error and other registered states. Allow an MCP agent to help discover scenarios. Require observable evidence before claiming a state is active. Previewing a state never authorizes a state-specific write.

## Next tools

- [ ] **Structure** — wrap, unwrap, duplicate, hide, reveal and delete a static selection. Preview sibling reflow. Guard against duplicate IDs, lost event handlers and changes to form or list semantics.
- [ ] **Positioning** — relative, absolute, sticky, offsets and stacking order. Highlight the containing block and scroll container before applying.
- [ ] **Content stress tests** — preview long labels, missing images, empty collections, one item and many items using temporary fixtures. Restore real data on exit without writing fixtures to source.
- [ ] **Visual review** — capture a baseline, compare before and after manual or agent changes by page, viewport and state, and highlight differences. Mark unvisited or unstable views as unchecked. Never label an untested screen unchanged.
- [ ] **Consistency review** — find nearby token matches and inconsistent values. Preview replacements individually. Never normalize intentional exceptions automatically.

## Later

- [ ] **Effects** — gradients, layered shadows, blur and backdrop filters.
- [ ] **Motion** — transition properties, duration, delay, easing, replay and reduced-motion preview.

Freeform vector drawing, unrestricted canvas movement, cloud sandboxes and collaboration are outside this toolkit.

## Acceptance checks for every editing tool

1. **Selection** — show controls relevant to the selection. Distinguish a mixed, inherited or unknown value from zero. Explain unavailable actions in plain language.
2. **Preview** — update the live browser while adjusting. Cancel restores the starting view without source changes. Treat one drag as one undoable edit.
3. **Scope** — offer **This instance**, **This page** and **Across the product** only where supported. Show the effect before saving. Preserve explicit overrides. Never broaden scope after a failure.
4. **Persistence** — use the local runtime and the same write coordination as [MCP edits](M02.5-Verification.md). Revalidate source revision, selection, state and viewport before applying. Reject stale edits and avoid partial writes.
5. **Verification** — report source save and rendered result separately. Reload and check the target and an unaffected control. If rendering fails or cannot be verified, say so and offer safe recovery.
6. **History** — support undo and redo for committed changes. Refuse to overwrite intervening agent or external edits. Test cancellation, stale selections, recycled DOM nodes, unsupported source patterns and write failures.
7. **Evidence** — record the supported framework, styling method, scope, browser test and known limitations alongside the completed item. Verify keyboard operation and an error path before checking it off.

### Shared component regression fixture

Use two default instances of an imported button on Checkout, one explicitly compact instance there, and another default instance on Reports. Reset between cases.

| Edit the second default button on Checkout | Checkout first | Checkout second | Checkout compact | Reports default |
| --- | --- | --- | --- | --- |
| This instance | Original | Changed | Compact | Original |
| This page | Changed | Changed | Compact | Original |
| Across the product | Changed | Changed | Compact | Changed |

Repeat with a data-driven list and no stable per-item edit target. The editor must withhold the individual override even if only one row is visible.
