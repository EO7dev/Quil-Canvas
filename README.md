# Quil Canvas

Open Quil in a desktop browser and inspect a local project through a Node process on the same machine. The project stays read-only. The canvas still edits the **two bundled React cards**. Imported app launch and live editing are later milestones.

## Run the browser workspace

Use Node.js 24 and npm in the Quil checkout. Substitute the folder you want to inspect.

```sh
npm ci
npm start -- /absolute/path/to/project
```

1. Open the private link printed by the terminal in a new tab within five minutes. Keep the process running. The link is single use. Restart the command for a new link after refreshing, closing the tab or changing folders.
2. Click **Open project**. Choose an application and package manager. Review potential pages, components, state and motion hints and dependency warnings. Quil never installs dependencies or runs scripts in the selected folder.
3. Edit a source file outside Quil. Use **Rescan** when the snapshot goes stale. After a manifest change, use **Check folder again**. **Close** releases the current workspace handles. Stop the terminal process to revoke the connection.
4. Try changing width, corner radius or alignment inside each card’s grid cell. **Interact** lets you use the eye button. Browser edits, undo and redo are session-only.

Quil serves the studio on loopback by default. There is no deployed service requirement. See the [browser plan](docs/Browser-Local-Plan.md), [contract](contracts/Quil-Engine-Contract.md) and [verification guide](docs/M01-Verification.md).

## Compatibility paths

Run `npm run start:desktop` for the Electron picker and verified sample writes to [example/cards.css](example/cards.css). Run `npm run example` to view the sample separately. Opening the built `dist/index.html` directly provides only the standalone demo.

## Where do I make a change?

| I want to change | Start here |
|---|---|
| The overall editor layout | [Editor](src/editor/Editor.tsx) and [studio styles](src/studio.css) |
| Edit mode, Interact mode or history buttons | [Toolbar](src/editor/Toolbar.tsx) |
| Width, radius or alignment controls | [Inspector](src/editor/Inspector.tsx) |
| Preview zoom or the resize handle | [Canvas](src/canvas/Canvas.tsx) |
| Browser connection | [Browser adapter](src/storage/local.ts), [local host](runtime/local.mjs) and [shared session](runtime/discovery.mjs) |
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

Run `npm run check:local` after building for the browser connection tests. Set `CHROMIUM` to the path of a recent Chromium binary. Run `npm test` for engine and file tests. Run `npm run build` for the TypeScript check and portable build. The [testing guide](docs/ARCHITECTURE.md#testing) covers browser and Electron checks.
