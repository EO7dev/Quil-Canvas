# Quil Canvas

Quil lets you edit a running React interface visually. Try resizing a card. Its CSS updates as you drag, and Electron saves the change to the sample project when you release the handle.

This first version edits **two cards in a bundled example**. It supports width, corner radius and alignment within each card’s own grid cell. The card body stays in place. Moving cards between cells, reordering them and editing imported repositories are outside this version.

In Electron, **Open project** inspects a local folder without launching it. Choose an application and package manager, review potential pages, components and warnings, then use **Rescan** after a change. Close the dialog to release access. The editable demo stays on the canvas. See the [project engine plan](docs/M01-Project-Plan.md) and [verification guide](docs/M01-Verification.md).

## Start here

1. Read the [architecture walkthrough](docs/ARCHITECTURE.md) for a guided tour of a resize.
2. Open [Editor.tsx](src/editor/Editor.tsx) to see how the three parts of the interface fit together.
3. Look at [cards.css](example/cards.css) to see exactly what Quil changes.

## Run on your computer

Install Node.js 24 with npm. Open a terminal in the folder containing this README and run

```sh
npm ci
npm start
```

The first run downloads dependencies and the Electron binary. In **Edit**, drag the handle or adjust the width slider. Use **Interact** to click the eye on the card. Undo, redo and reset work within the current session. Reset restores both cards to their state when you opened Quil.

The desktop app writes to [example/cards.css](example/cards.css). Run `npm run example` to see both cards in a browser without Quil. For a session-only copy, run `npm run build` and open `dist/index.html`. Refreshing the browser drops unsaved edits.

## Where do I make a change?

| I want to change | Start here |
|---|---|
| The overall editor layout | [Editor](src/editor/Editor.tsx) and [studio styles](src/studio.css) |
| Edit mode, Interact mode or history buttons | [Toolbar](src/editor/Toolbar.tsx) |
| Width, radius or alignment controls | [Inspector](src/editor/Inspector.tsx) |
| Preview zoom or the resize handle | [Canvas](src/canvas/Canvas.tsx) |
| Folder selection and project access | [Picker](src/editor/ProjectPicker.tsx), [desktop controller](desktop/project.mjs) and [registry](src/engine/project/registry.ts) |
| Workspaces, routes and component hints | [Discovery](src/engine/project/discovery.ts), [source analysis](src/engine/project/analysis.ts) and [index](src/engine/project/indexing.ts) |
| How a rendered property maps back to source | [Read-only mapping walkthrough](docs/SOURCE-MAPPING.md) |
| CSS-in-JS tracing, verification and limitations | [CSS-in-JS guide](docs/CSS-IN-JS.md) |
| The calculation behind a resize | [Geometry](src/engine/geometry.mjs) |
| Allowed values or CSS edits | [Rules](src/engine/rules.mjs) and [stylesheet](src/engine/stylesheet.mjs) |
| Undo, redo or recovery after a failed save | [Editor session](src/editor/useEditor.ts) |
| How files are saved | [Desktop store](desktop/store.mjs) |
| The example product inside the canvas | [Cards](example/cards.tsx) and [base styles](example/base.css) |

## Check your work

Run `npm test` for engine and file tests. Run `npm run build` for the TypeScript check and portable build. The [testing guide](docs/ARCHITECTURE.md#testing) covers browser and Electron checks.
