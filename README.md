# Quil Canvas

Open a local React app in your desktop browser, explore its pages and states, and make visual edits that write back to source. Start with **Orbit** for a guided demo or connect **your own repository**. Both use the local editing engine. Manual editing works without an AI agent.

> **Before installing** run `node -v`. Use Node **24.11.0 through 24.x**. Earlier releases and Node 25+ cannot run this connector.

## Install Quil once

You'll need Git, access to this repository, Node.js **24.11.0 or later within 24.x**, npm and a desktop Chromium browser such as Chrome or Edge on the same computer. Check your Node version with `node -v`.

```sh
git clone --branch main https://github.com/EO7dev/Quil-Canvas.git
cd Quil-Canvas
npm ci --ignore-scripts
git rev-parse HEAD
```

Already cloned Quil? Save any local work first, then run these commands in the Quil checkout instead.

```sh
git fetch origin
git switch main
git pull --ff-only
npm ci --ignore-scripts
git rev-parse HEAD
```

For a pilot, use the exact commit recorded for the [qualified build](docs/Launch-Candidate.md). The default Studio command edits a separate Git worktree. Practice, direct mode and the standalone connector write to their selected folders.

Run the launch commands below from **Quil-Canvas**. Choose one at a time. Keep the terminal open while editing. If your browser doesn't open automatically, use the single-use link printed in the terminal within five minutes. **Keep the link private** because it grants access to the project. Hide it when sharing screenshots or recording a demo.

## A. Run the Orbit finance demo

```sh
npm run practice
```

Quil installs the bundled app's dependencies on first use and registers 26 scenarios across 11 routes. Orbit uses simulated financial data. **Applied edits change real files and survive a restart.**

Try **Planning → Split a bill**. The Receipt layout divides the total to the cent. [Compare Circle and Quick split in live artboards](docs/orbit/README.md) using the saved Codex proposals.

1. Choose **Open project** → **Inspect npm** → **Review dev**. Verify the practice folder and script, then choose **Approve and start**. Wait for **Live**.
2. In **Preview**, try **Payments** → **Review transfer**. Use **Reset scenario** to return to the starting state. Resetting a scenario leaves source edits in place.
3. Return to the overview. In **Design**, change **All states** to **Default**, choose **Select** and click the space inside the left edge of the balance card.
4. In Properties, choose **Padding** → **Adjust padding live** → **This instance**. Change 30 to 38. Press Escape to cancel the preview or Enter to apply it.
5. After applying, open **Code** to review the change in `practice/main.jsx`. Return to **Design** and choose **Undo adjustment**. If Vite reloaded the page, select the card again first.

## B. Connect your own React repository

Start with a trusted React/Vite app. Quil also has limited support for conventionally configured Next.js 16 projects.

1. **In your app's Git repository**, check `git status --short`. Save or stash changes and switch to the branch you want to design from. Quil creates a sibling worktree on a new `quil/<id>` branch at the current commit. Each launch without a session ID starts a new session. The original checkout stays in place.
2. **In the Quil-Canvas folder**, run the command for your platform. Replace the example path with the absolute path to the local directory containing your app or workspace's `package.json`. Keep the quotes around paths with spaces.

   macOS or Linux

   ```sh
   npm run studio -- "/home/alex/projects/my-app"
   ```

   Windows PowerShell

   ```powershell
   npm run studio -- "C:\Users\Alex\projects\my-app"
   ```

3. Save the session ID and worktree path. New npm sessions with a lockfile run `npm ci --ignore-scripts` in the isolated worktree. If setup fails or the project has no lockfile, choose **Open project → Install dependencies** and review the confirmation. Without a lockfile this runs `npm install --ignore-scripts` and can create a lockfile in the session. Check the terminal if npm fails. Quil leaves the original checkout alone. Configure any required environment variables in the session because ignored files such as `.env` stay in the original checkout.
4. Choose **Open project**, select the app and inspect its package manager. Choose **Review dev** or another supported development script. Check the folder and command before choosing **Approve and start**. The script and plugins run with your local permissions. Quil launches the server for you.
5. Once **Live**, use **Preview** to navigate the app. In **Design**, select an element with a supported source mapping and apply an adjustment. Your project uses its own routes and states. See the [state adapter guide](docs/M03.5-Verification.md) to register repeatable scenarios.
6. Open **Code** to review edits since connecting. The branch appears in its header. Run Git commands and coding agents in the printed worktree. Changes remain local until you explicitly submit them.

### npm workspaces and draft previews

For agent drafts, pass the **app directory**. For example, if the repository declares `frontend` in its root npm workspaces, use

```sh
npm run studio -- "/home/alex/projects/my-app/frontend" --agent codex
```

Quil installs at the session workspace root and checks both local and hoisted packages. Drafts and visual comparisons preserve the app’s relative location and copy referenced `tsconfig*.json` files inside the worktree. Keep the source you want to edit inside the app directory. A relative config that escapes the worktree, a linked config or a circular reference prevents staging.

Automatic Vite launches can use different loopback ports. An explicit `--port` in the development script remains strict. Free that port or use a script without a fixed port for simultaneous drafts.

**Setup limits.** Use your package manager in the printed worktree for Yarn, pnpm, conflicting lockfiles or custom build steps, then resume the session. For example, build local packages that export compiled files before opening the preview. Browser installation is available only in local design sessions. Direct editing and hosted connections cannot trigger it. Run `npm run check:setup` to exercise setup, draft verification and Code polling with Chromium. Set `QUIL_VITE_MODULES` to the absolute path of a separate Vite 7 React dependency directory to exercise the two-draft test against that version.

## Draft with a coding agent

Start Orbit with `npm run practice -- --agent codex` or run `npm run studio -- /absolute/path/to/app --agent codex`. Choose `claude`, `codex`, `antigravity` or `opencode`. The flag selects a preferred CLI and prints local MCP setup. You can also choose an agent in the UI without the flag.

Once the local preview says **Live**, open **Agent**. Describe the route, interaction and states. Choose **Generate** to share project context with your configured CLI or **Prepare external handoff** to inspect a brief and import a JSON proposal. Open **Review changes** for each draft before previewing it, checking states, editing in a separate Quil tab or merging. The merge target is the current design session or the bundled practice project. Drafts expire when the preview stops.

Read [Agent workspace](docs/Agent-Workspace.md) for provider setup, the trust boundary, an example and verification commands.

## Review the design session

Run these commands in **Quil-Canvas** with the original project path and the printed ID. Use a second terminal while the editor is running. Review changes before checkpointing. Checkpoints include **all tracked modifications and staged files** in the worktree. New files must be reviewed and staged manually. Quil never merges automatically.

```sh
npm run studio -- "/path/to/app" --list
npm run studio -- "/path/to/app" --diff SESSION_ID
npm run studio -- "/path/to/app" --checkpoint SESSION_ID "Adjust payment form spacing"
npm run studio -- "/path/to/app" --resume SESSION_ID
```

The worktree preserves uncommitted changes. After reconnecting, `--diff` shows Git status and the tracked diff since the original commit, including earlier checkpoints. The editor's per-edit history starts fresh.

- **Submit for review** with `npm run studio -- "/path/to/app" --submit SESSION_ID`. This requires a clean checkpoint, an authenticated GitHub CLI and a matching GitHub origin. It pushes the session branch and opens a pull request against the starting branch. If PR creation fails, check GitHub for the pushed branch before retrying.
- **Clean up** with `npm run studio -- "/path/to/app" --remove SESSION_ID` after stopping Quil. This removes the local worktree and branch only when clean and contained in the local starting branch. Update that branch after merging. Review ignored files before cleanup. Unmerged work is retained.
- **Direct editing** is explicit. `npm run studio -- "/path/to/app" --direct` writes to the specified folder, including for projects without Git. The Orbit demo and standalone connector also edit their selected folder directly.

## Compare the rendered UI

In **Code**, find **Visual diff** below the patch. Select the local route, default or registered offline fixture, and desktop (1440), tablet (768) or mobile (390). Click **Capture**, then switch between **Side by side** and **Slider**. Images compare the entire workspace against the session's starting commit, even when viewing an individual edit. Practice and direct editing use the source at launch. Recapture after edits.

The source launchers use local Chrome or Chromium. Set `CHROMIUM` to its executable path if discovery fails. Capture supports small plain Vite apps with a root `index.html` and installed dependencies. It renders fresh snapshots with Quil's Vite configuration, without project plugins, environment files, remote requests or live login state. Custom configurations, live data, Next.js and large projects may render differently or be unavailable. Check the running app before shipping. Install the practice dependencies with `npm ci --ignore-scripts --prefix practice` before running `npm run check:sessions` for the session and capture tests.

## Stop or reconnect

Choose **Stop preview**, then press Ctrl+C in the Quil terminal. For a new private link, use `--resume SESSION_ID` for a design session or repeat the practice or direct command. See the [Studio guide](docs/Quil-React-Studio.md) for controls and limits.

## Developer notes

**Quil Connect candidate.** See the [npm connector plan](docs/Connect-Plan.md), [local package instructions](connector/README.md) and [verification record](docs/Connect-Verification.md). Build the private local tarball and test it with `npm run check:connect`. No public registry installation is assumed.

Open Quil in a desktop browser and inspect a local project through a Node process on the same machine. Launch a trusted React/Vite application or attach to a matching development server. Navigate one live page while another editor or coding agent changes the files. Instrumented previews support live inspection and scoped size changes.

For **M04.5**, see [property introduction, CSS Module rules and live verification](docs/Scoped-Editing.md). The studio supports selected public component props and preserves explicit page overrides.

For **M04**, open **Edit**, select an element, enter a size and choose where to apply it. [Scoped editing](docs/Scoped-Editing.md) covers instance, page and product changes. **Explain source** is optional. [Live mapping and limits](docs/M04-Verification.md) describes supported properties, MCP tools and checks.

For **M03.5**, see the [state playback plan](docs/M03.5-Plan.md) and [development adapter guide](docs/M03.5-Verification.md). Use a reviewed offline provider to register and verify page or component states. The inspector distinguishes mounted, declared and uncertain identity and labels geometry confidence.

For **M03**, see the [inspection plan](docs/M03-Plan.md), [engine v0.10](contracts/Quil-Engine-Contract.md) and [verification notes](docs/M03-Verification.md). Open a dialog or choose a tab, then switch to **Edit** to inspect the current state. Click an element, use Escape or the hierarchy to move up, then choose **Interact** to resume.

To work with an agent, [connect an MCP agent](docs/M02.5-Verification.md) to the same local browser workspace. The host defaults to observation. Cooperative mode supports single-file source changes and mounted width checks. A separate offline worker provides limited Linux confinement.

See the [M04 mapping and shared editing plan](docs/M04-Plan.md). React/Vite supports owned and registered previews. A limited Next.js 16 adapter supports owned previews of conventionally configured projects.

## Run the earlier browser workspace with npm start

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
