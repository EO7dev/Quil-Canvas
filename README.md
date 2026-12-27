# Quil Canvas

**Quil Connect candidate.** See the [npm connector plan](docs/Connect-Plan.md), [local package instructions](connector/README.md) and [verification record](docs/Connect-Verification.md). Build the private local tarball and test it with `npm run check:connect`. No public registry installation is assumed.

Open Quil in a desktop browser and inspect a local project through a Node process on the same machine. Launch a trusted React/Vite application or attach to a matching development server. Navigate one live page while another editor or coding agent changes the files. Instrumented previews support live inspection and scoped size changes.

For **M04.5**, see [property introduction, CSS Module rules and live verification](docs/Scoped-Editing.md). The studio supports selected public component props and preserves explicit page overrides.

For **M04**, open **Edit**, select an element, enter a size and choose where to apply it. [Scoped editing](docs/Scoped-Editing.md) covers instance, page and product changes. **Explain source** is optional. [Live mapping and limits](docs/M04-Verification.md) describes supported properties, MCP tools and checks.

For **M03.5**, see the [state playback plan](docs/M03.5-Plan.md) and [development adapter guide](docs/M03.5-Verification.md). Use a reviewed offline provider to register and verify page or component states. The inspector distinguishes mounted, declared and uncertain identity and labels geometry confidence.

For **M03**, see the [inspection plan](docs/M03-Plan.md), [engine v0.10](contracts/Quil-Engine-Contract.md) and [verification notes](docs/M03-Verification.md). Open a dialog or choose a tab, then switch to **Edit** to inspect the current state. Click an element, use Escape or the hierarchy to move up, then choose **Interact** to resume.

To work with an agent, [connect an MCP agent](docs/M02.5-Verification.md) to the same local browser workspace. The host defaults to observation. Cooperative mode supports single-file source changes and mounted width checks. A separate offline worker provides limited Linux confinement.

See the [M04 mapping and shared editing plan](docs/M04-Plan.md). React/Vite supports owned and registered previews. A limited Next.js 16 adapter supports owned previews of conventionally configured projects.

## Run the browser workspace

Use Node.js 24 and npm in the Quil checkout. Substitute the folder you want to inspect.

```sh
npm ci
npm start -- /absolute/path/to/project
```

1. Open the private link printed by the terminal in a new tab within five minutes. Keep the process running. The link is single use. Restart the command for a new link after refreshing, closing the tab or changing folders.
2. Click **Open project**. Choose an application and package manager. Review potential pages, components, state and motion hints and dependency warnings. Discovery never executes project code or installs dependencies.
3. For an installed, trusted React/Vite app, choose **Review dev** (or another supported Vite script), verify the workspace and choose **Approve and start**. Vite loads local configuration and plugins with your privileges. For an existing server enter its exact origin, such as `http://127.0.0.1:5173`, then choose **Attach server**. Only servers with matching source evidence are supported.
4. Choose a page or type a local route. Replace any parameters with real values. Resize the viewport, interact with the app and try a CSS change outside Quil. Use **Rescan project** if discovery went stale. If project configuration changes, stop and review the workspace again.
5. **Stop preview** ends a Quil-owned process. **Disconnect** leaves an external server running. Stop the terminal process to revoke the pairing. Reloading the studio loses the in-memory credential. If a request lost its reply, use **Recover preview** before retrying launch.

For the earlier M02 baseline see the [runtime plan](docs/M02-Runtime-Plan.md) and [verification and limits](docs/M02-Verification.md). The browser sample keeps edits in memory only.

Quil serves the studio on loopback by default. There is no deployed service requirement. See the [browser plan](docs/Browser-Local-Plan.md), [contract](contracts/Quil-Engine-Contract.md) and [verification guide](docs/M01-Verification.md).

## Compatibility paths

Run `npm run start:desktop` for the Electron picker and verified sample writes to [example/cards.css](example/cards.css). Run `npm run example` to view the sample separately. Opening the built `dist/index.html` directly provides only the standalone demo.

## Where do I make a change?

| I want to change | Start here |
|---|---|
| Live application | [Supervisor](runtime/supervisor.mjs), [child](runtime/vite-child.mjs), [guest](runtime/guest.js), [frame](src/engine/runtime/frame.ts) and [preview](src/editor/LivePreview.tsx) |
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
