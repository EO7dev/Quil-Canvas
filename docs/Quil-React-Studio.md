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
2. Open **Design** and switch **All states** to **Default**. The left sidebar shows reachable routes. Choose **Interact**, click a transaction and focus the desktop artboard. Its open details stay mounted while its width remains in view.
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

## Review saved code (DF01–DF06)

Use the bundled local studio with a connected project. Open **Code** from Design or Preview. The badge counts files whose latest Quil save differs from the contents immediately before the first confirmed edit in this project session. Uncommitted work already on disk is part of that baseline. Drag previews, cancellations and proposals do not count.

- Select a file to see added and removed lines. Switch between **Inline** and **Split**. The history lists each saved transaction, including undo and redo. Select a transaction to compare its own before and after snapshots.
- **Back** or Escape returns to the workspace you left. **Return to canvas** opens Design. From artboards it can restore a known route and matching registered state. It cannot recreate arbitrary transient app state or reselect a replaced DOM node. Use the existing adjustment controls for undo or redo.
- Files restored exactly to the baseline move into **Restored** and leave the badge count. Reopening Code starts on the cumulative comparison.
- A save and a matching browser render are separate outcomes. The inspector reports verification only when Quil has matching command evidence. A saved but unverified change is still visible.
- If another tool changes or removes a tracked file, review shows the last saved snapshot with a warning. If Quil later saves over a new baseline, the cumulative diff may include outside work. Use individual edits to isolate Quil's part. Untracked outside changes do not appear.
- Closing or changing projects or restarting the connector starts a new review session. The normal transaction recovery rules still apply. If verification of an interrupted write is pending, review is blocked. Resolve the transaction before relying on the displayed history.

Review is read-only. There is no Git dependency, staging, hunk reversal or direct code modification. Hosted studios and the standalone demo do not receive the local review API. Source lines may contain sensitive project data. Review before sharing your screen.

### Implementation and limits

The coordinator indexes settled transactions by project, relative path and transaction ID. A local worker validates the existing private journal receipts and compares source snapshots. The browser can request a count, a list or a registered file ID with an optional transaction ID. It cannot request a filesystem path. Agent disconnection alone leaves the paired studio's review intact.

The viewer folds context and mounts at most 130 rows at once. Comparisons have time, edit-distance and size budgets. An explicit warning appears for partial or unavailable comparisons. Cached results are scoped to the session. Code refreshes periodically and marks stale data on connection failure.

Run `npm run check:code` for the packaged editor flow, cooperative agent, review boundary and diff tests. Run `node --test --test-concurrency=1 tests/hybrid-browser.mjs tests/hybrid-transport.test.mjs` after building for reviewed hybrid transactions.

## Orbit Finance demo

Run `npm run practice` to register 24 local scenarios for the bundled app. Registration is scoped to the practice folder. The regular studio launcher leaves other projects alone. In Preview use **Page states** and **Component states**, then **Reset scenario**. In Design select a route and use **Artboard state** to isolate one case or compare multiple views. A state is verified only when its matching evidence is rendered.

| Route | States |
| --- | --- |
| Overview | Transaction drawer, notifications |
| Transactions | Loading, empty, connection error, pending, dispute confirmation |
| Payments | Review, insufficient balance, transfer completed |
| Cards | Frozen, freeze confirmation, card limits |
| Invoices | New invoice, overdue, reminder preview |
| Customers | Customer profile, no matches |
| Budgets | Over budget, edit category |
| Savings | Add funds, goal reached |
| Analytics | Annual report |
| Settings | Preferences saved |

In the default preview, send a demo transfer and follow **View activity**. Navigate within Orbit to keep the same account data. Create an invoice, then open Customers to see the new amount due. Open a card control, change a budget or move funds into savings. Each frame keeps its own in-memory data. Opening another artboard, switching routes using the editor or reloading can start a fresh account. No payments, messages or email leave the demo.

For a visual edit, select the balance card, then open **Layers** to see its named ancestors. Orbit uses optional `data-quil-layer` labels for readability. The real element identity and source mapping still govern edits. Review the resulting file in **Code**. Changes to source persist independently of the simulated data.

Run `npm run check:orbit` for connected state playback, the four-width navigation and workflow checks, and the packaged editor save and undo test.
