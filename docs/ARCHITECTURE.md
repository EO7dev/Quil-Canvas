# Quil Canvas architecture

Quil has two interfaces on screen. The **editor** provides the toolbar, selection handle and inspector. The **example app** contains the React cards that a user edits. They run together, but the example can also run independently.

## The map

| Directory | Owns | Keep out |
|---|---|---|
| [src/editor](../src/editor) | React controls, active selection, draft CSS, undo and redo | File access and CSS parsing |
| [src/canvas](../src/canvas) | Preview, zoom, selection outline and pointer gestures | File writes and save history |
| [src/engine](../src/engine) | Allowed values, resize math, reading and editing CSS | React, Electron and browser APIs |
| [src/storage](../src/storage) | Choosing between the desktop bridge and a session-only browser demo | DOM elements and geometry |
| [desktop](../desktop) | Native window, allowed messages and file operations | User interface state |
| [example](../example) | The independent React project under edit | Editor imports |
| [tests](../tests) | Behaviour checks across these boundaries | Application code that ships to users |

## Browser and local host

The [CLI](../runtime/cli.mjs) starts the [loopback host](../runtime/local.mjs). The [browser adapter](../src/storage/local.ts) pairs once and exposes only the project picker operations. The [shared discovery session](../runtime/discovery.mjs) owns one registry per connection. Electron retains its own sender checks and chooser. The discovery host never receives the sample writer or an imported app launch command.

## Starting the sample

1. [build.mjs](../build.mjs) packages the example’s component and base styles, then builds the editor. It supplies the sample page as `FRAME` and the initial stylesheet as `SOURCE`. Generated files live in `dist`. Edit the originals instead of the build output.
2. [desktop/main.cjs](../desktop/main.cjs) opens a Chromium window. [preload.cjs](../desktop/preload.cjs) exposes the sample command and history bridge alongside discovery. The desktop process chooses the file path.
3. [src/main.tsx](../src/main.tsx) loads and validates the CSS. [project.ts](../src/storage/project.ts) uses the desktop bridge when available. A standalone browser starts with the bundled CSS and keeps its changes in memory.
4. [Editor.tsx](../src/editor/Editor.tsx) creates one session and passes it to the toolbar, canvas and inspector. All three see the same draft.

## Follow a resize

Suppose the operating card is 302 pixels wide and centered. Dragging its right handle 10 screen pixels at 100% zoom moves both edges away from the center. Its new width is 322 CSS pixels.

```mermaid
flowchart TD
    Canvas[Canvas handle] --> Geometry[Compute width]
    Geometry --> Session[Editor session]
    Inspector[Inspector slider] --> Session
    Session --> CSS[Validate and patch CSS]
    CSS --> Draft[Draft stylesheet]
    Draft --> Preview[Live preview and inspector]
    Draft --> Release{Gesture complete?}
    Release -->|Cancel| Restore[Restore saved CSS]
    Release -->|Commit| Storage[Project storage]
    Storage -->|Desktop| File[Check revision and save]
    Storage -->|Browser| Memory[Session only]
```

1. **Measure.** [Canvas.tsx](../src/canvas/Canvas.tsx) captures the starting pointer, width, zoom and alignment. Only the handle resizes. Dragging the card body has no action.
2. **Calculate.** [geometry.mjs](../src/engine/geometry.mjs) converts the pointer movement to CSS pixels. It doubles the change for centered cards and reverses it for the left handle on end-aligned cards. The allowed range is 216–360px.
3. **Patch.** [useEditor.ts](../src/editor/useEditor.ts) calls [stylesheet.mjs](../src/engine/stylesheet.mjs). PostCSS parses the source into rules and declarations. The engine checks [rules.mjs](../src/engine/rules.mjs), then changes one value on one selector. Unknown selectors, repeated properties and invalid values are rejected.
4. **Preview.** The canvas copies the draft into the live page’s style element. The inspector displays the selected rule. Escape cancels an active resize. Zoom changes only the workspace view.
5. **Commit.** Releasing the handle requests one save. [store.mjs](../desktop/store.mjs) validates the new CSS, writes a temporary file, compares the current file with the starting text and renames the temporary file if they match. Only a successful operation advances history.

## What can move?

The example gives each card its own 360px grid track. A 302px card has 58px of spare room. In this left-to-right demo, Start puts its left edge at 0px, Center at 29px and End at 58px. These buttons write only `justify-self`. Neither sibling order nor parent layout changes. At full width all three positions coincide.

## Recovery and limits

- A failed desktop write leaves the draft visible with an Unsaved status. Retry after a temporary failure. For an external edit, compare the draft with the file before reopening. Discarding a draft restores the last in-memory save. It does not reload external changes.
- Comparing the file before rename detects many conflicts, but another writer could still race that final step. There is no automatic merge or background watcher.
- The current preview uses a trusted bundled iframe. Its two IDs and geometry are known beforehand. Do not load an untrusted project into this frame. General source mapping, isolated project execution and a live development-server connection remain future work.

## Testing

Use the original sample CSS for integration tests. The browser test expects the initial 302px card. The desktop test works on a temporary copy of the example.

| Command | What to look for |
|---|---|
| `npm test` | [Engine](../tests/engine.test.mjs) checks bounds, invalid input and sibling isolation. [Store](../tests/store.test.mjs) checks persistence and conflicts. |
| `npm run build` | TypeScript checks pass and the portable page is generated. Run this before either integration test. |
| `npm run check:browser` | [Browser workflow](../tests/browser.mjs) exercises touch alignment, resizing, cancellation, history and interaction. Set the CHROMIUM environment variable to your Chromium executable if it is outside /usr/bin/chromium. |
| `npm run check:desktop` | [Electron workflow](../tests/desktop.mjs) checks the saved file after restart and forces a conflict. On Linux without a display, set HEADLESS=1. |

For a first change, try renaming the Width label in the inspector. Rebuild and check that the CSS property is still named `width`. This demonstrates where interface wording ends and editing rules begin.
