# M03 · Inspect the running application

[Plan](M03-Plan.md) · [Engine v0.7](../contracts/Quil-Engine-Contract.md) · [Implementation](https://github.com/EO7dev/Quil-Canvas/commit/54b597dc4ad3a1448b72a6c32f5198f8b4a65d19)

## Try it

Rebuild the local host and studio together. Start a supported React/Vite application in Quil or [register an instrumented Vite server](M02.5-Verification.md). An ordinary attachment remains interactive. A stale guest needs a restart with the current bridge.

1. Open a modal, fill a field or switch tabs. Select **Edit**. The document remains mounted. Choose a nested control to see its dimensions, computed properties, state signals and ancestor trail. Use Escape to move up. Double-click a container to enter its first visible child. Click empty background to clear.
2. Set the viewport width to 400 px and zoom to 50%. The canvas displays a 200 px wide view while the application still evaluates its 400 px breakpoint. Resize and scroll to check the outline.
3. Change CSS from a separate editor. A surviving mount can update in place. Replace the element or navigate and Quil requires a new selection. Switch to **Interact** to use the application again. Source changes need their own approval.

## Working with an agent

After quil.connect, call quil.get_view_context for the current viewport, opaque route and document identities and revision counters. Call quil.get_selection to obtain a redacted observation or null. Pass its instance UUID to quil.inspect_element or quil.highlight_element. Highlight lasts 1.2 seconds. A JSX site can be shared by multiple mounted elements. Never substitute a site for the instance.

Only the current selection can be queried through these tools. No text, form contents, raw URLs, selectors, stylesheets, arbitrary scripts or click commands are included. The channel accepts one outstanding agent request. Retry BUSY after completion. On STALE_TARGET read the current selection again. On BRIDGE_UNAVAILABLE check the pairing and live preview. A disconnected agent does not disable manual inspection.

## Evidence

Linux x64, Node 24.24.0 and headless Chromium 158.0.8127.0. Run npm ci and npm run build. Set CHROMIUM to the executable and QUIL_SAMPLES to the [five prepared harnesses](M02.5-Verification.md). Run npm test and the following npm scripts.

| Check | Coverage |
| --- | --- |
| check:inspection | Nine tests covering repeated nodes, replacements, key changes, CSS updates, portal and form preservation, zoom, scroll clipping, motion, route changes, opaque frames, keyboard navigation, SVG, disabled controls, tab signals, fixed transforms and hidden nodes |
| check:inspection transport cases | Invalid coordinates and modes, missing and duplicate responses, old generations, wrong sessions, replay, overlap, revocation, malformed data and timeout |
| check:runtime-samples | Five independent application sources in disposable Vite harnesses with Quil dependencies. Owned and agent-registered inspection, ordinary attachment without Edit. Original production installs were outside this run |
| check:runtime, check:local, check:coordination | Launch, shutdown, crash recovery, build failure, pairing, MCP discovery, cooperative changes, verification and stale evidence |
| check:project, check:browser, check:mapping, check:scope, check:desktop, check:chromium | Discovery, sample editing, mapping, scope and Electron regressions |

One run measured the guest directly using 100 timed reads after five warm-ups per size. Times in milliseconds are rounded to one decimal place.

| Buttons | Hit p95 | Inspect p95 | Select p95 |
| ---: | ---: | ---: | ---: |
| 100 | 0.1 | 0.2 | 0.2 |
| 1,000 | 0.1 | 0.2 | 0.3 |
| 10,000 | 0.1 | 0.3 | 0.4 |

Local agent selection p95 was 10.8 ms across 30 reads through the host and browser, excluding MCP client startup and stdio. A scroll updated the studio outline after one frame (11.7 ms). CSS write to updated outline took 39 ms owned and 51 ms registered. The modal fixture recorded zero submissions during selection at 50%, 100% and 200% zoom and one on intentional submission in Interact. Guest timings exclude compositor paint. These measurements do not establish end-to-end p95 for hover or outline painting across hardware.

## Limits

- State reflects browser pseudo-classes, ARIA, dialogs and explicit signals such as data-quil-state. Business state without a signal is unknown. A pointer hit alone cannot establish CSS hover. Recycled rows need observable identity changes such as data-quil-key. A silent semantic change on the same DOM node cannot be inferred.
- Nested frames are opaque. Edit supports up to 64 nested frame elements in the inspected document. Overlays use axis-aligned rectangles and rectangular overflow clipping. Complex masks and transformed spacing can differ from the painted shape. Grid cell evidence is limited to a simple measurable single track.
- Trusted development applications only. Capturing gestures is a usability feature. It cannot isolate hostile scripts or suppress every possible application side effect. Browser inspection is read-only. Cascade ownership, editable scope and persistent visual changes remain later milestones. No collaboration or hosted sandbox.
