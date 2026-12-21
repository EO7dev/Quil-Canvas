# Browser workspace and local runtime

This document records the v0.4 milestone. See [M02](M02-Verification.md) for the current launch and attachment workflow.

[Contract v0.4](../contracts/Quil-Engine-Contract.md) · [Typed ports](../contracts/Quil-Engine-Contract.d.ts) · [M01 discovery](M01-Project-Plan.md)

A user opens Quil in a desktop browser. One local Node process owns access to a folder chosen on the command line. The browser can inspect the applications in that folder while the sample canvas stays usable. No Electron installation is needed for this path. No account, hosted execution or repository upload is involved.

## Current milestone • stop before M02

1. Separate M01's lifecycle from Electron. Share one implementation of folder discovery, workspace selection, manager validation, invalidation, rescan and close across transports. Retain native sender checks and the existing desktop sample writer.
2. Serve the browser bundle on an ephemeral loopback port. Allow an explicitly selected trusted HTTPS studio origin for a separately served copy. Pair one session using a short-lived link. Strip its fragment, reject replay and restrict requests to that origin, protocol version and session. Never accept a path from a page.
3. Show the selected project, warnings, possible pages, component counts and state and motion hints. A changed file marks the catalog stale until a successful rescan. Display connection loss and allow recovery. Closing discovery releases its handles. Stopping the host revokes access.
4. Keep browser sample changes session-only and clearly labelled. Keep verified sample persistence in Electron. Never infer an edit or launch grant from a successful scan.

## Release checks

Use a disposable workspace whose dev script would create a marker. Inspect, change a file externally, rescan, close and reopen. Require a new project ID, no marker and no writes. Try malformed inputs, unknown actions, foreign origins, stale credentials, replaced roots and a stopped host. Check the portable demo and Electron regression paths. Verify normal and failed connections without leaving a watcher behind.

## Subsequent sequence

- M02 will separately specify explicit trust for launching or attaching to a local dev server, script and manifest revalidation, isolated previews, startup failure and shutdown. No part of this milestone launches imported code.
- After M02, bind live inspection to a verified revision, then integrate the existing mapping, scoped commands, transaction recovery and history. A changed target must invalidate pending edits.
- Evaluate agent setup and MCP only after the human workflow is reliable. Agents must use the same project permissions and revision checks. Billing and optional analytics are separate product decisions.

There is no collaboration or cloud sandbox implementation, provider abstraction or dependency in this plan.

## Connection and recovery

Use `npm start -- /absolute/path/to/project` for the local studio. A separately served copy can use `npm start -- /absolute/path/to/project https://studio.example` with the actual trusted HTTPS origin replacing the example. Serve only the built index at the origin root. Do not publish the Node registry bundle. The site must permit connections to HTTP loopback. Its scripts can see all returned catalog data, including route templates and component names. Only choose an origin you control and trust.

Grant local network access to the trusted studio when prompted. If denied, allow access and reopen the unconsumed launch link before it expires. A successful exchange removes the need for a reusable credential on disk. Reloading clears the session from the tab. Restart the process to pair again. Do not send the launch link to other people or include it in logs.

The studio checks for changes every 320 milliseconds. A connected tab therefore keeps its session active. A lost network connection leaves the last catalog marked stale. After recovery, rescan or reopen the folder if the previous command's outcome is unclear. Dismissing an offline dialog cannot guarantee release. Shut down the CLI for immediate revocation. Otherwise a session expires after 15 minutes without requests.
