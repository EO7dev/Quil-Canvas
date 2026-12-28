# Quil Canvas • local React editor

This D01 build opens a trusted web app in a desktop browser. The editor runs in React with TypeScript, Lucide React and Framer Motion. The private local connector grants access to one project folder. A browser-only demonstration is available separately.

## First run

Use Node 24.11 or later in the 24.x series, npm and a Chromium browser. Run these commands in the extracted source folder.

```sh
npm ci --ignore-scripts
npm run practice
```

Quil builds the connector, installs the practice app’s pinned dependencies if needed, and opens a private link. If the browser doesn't open, use the link printed by the terminal within five minutes. Keep the terminal open.

1. Choose **Open project** and **Inspect npm**. Click **Review dev**, check the project and script, then **Approve and start**. A development script can run code with your local permissions.
2. Open **Design**. The left sidebar shows reachable routes. Choose **Interact**, click a transaction and focus the desktop artboard. Its open details stay mounted while its width remains in view.
3. Close the details in Interact. Choose **Select** and click the empty space on the left of the balance card. In Properties, choose **Padding**, **Adjust padding live**, then **This instance**.
4. Change 30 to 38. The preview changes before the file does. Use Escape to cancel or Enter to apply. Check the result in `practice/main.jsx`.
5. Use **Undo adjustment**. If Vite reloaded the page, select the edited card again to re-establish the target first. Confirm the original value is back in the file.

The practice project contains local illustrative financial data. Edits are real and survive a restart. Use a fresh extraction for an untouched copy.

## Open your project

Install the target app’s dependencies using its own package manager. From this source directory, run the following command with the absolute path to the app.

```sh
npm run studio -- "/path/to/your/project"
```

Use **Stop preview** and then Ctrl+C to close the session. The private link grants local access. Keep it out of screenshots, logs you share and agent prompts. To reconnect, launch Quil again and open a new link. Use a clean version-controlled working tree and review your diff after editing.

To run the bundled connector separately from a trusted app folder, pass the absolute path of the downloaded archive.

```sh
npm exec --offline --ignore-scripts --package=/absolute/path/quil-connect-studio-1.0.0.tgz -- quil-connect --local
```

## Controls and boundaries

- V selects. I interacts. H pans. Click the tool when keyboard focus is inside the imported app. Ctrl or Command plus the mouse wheel zooms around the pointer in Design. Use the viewport filter to show desktop, tablet or phone sizes.
- Artboards are separate running views. Temporary state can be lost when a view unloads. The engine checks registered states before an edit. Shared source can affect additional states and routes. Only supported source mappings expose safe edits.
- Agent opens the contextual brief. Copying a brief does not contact a provider. Eligible selections can open the hybrid draft controls to inspect capabilities and review proposals. Real agent use requires separate configuration. See `connector/README.md`.
- The browser demo uses session-only data. It is accessible from the startup screen. The source-backed practice workflow uses Quil Connect.
- The source archive is scoped to the local web editor, engine, connector and editor tests. Electron, hosted deployment and unrelated repository tests are outside the archive.

## Verification

After installation, run `npm run build:connect`, then `npm run check:editor` and `npm run check:browser`. Set the CHROMIUM environment variable to your Chromium executable if it is outside /usr/bin/chromium. The workspace test edits a temporary copy of the practice project and checks the file before apply, after apply and after undo.
