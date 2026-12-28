# Quil Canvas delivery plan

**First milestone** — A client opens a trusted React project from a desktop browser, compares two states, edits one branch, checks Default and undoes the change. They can repeat the session without help. Use a private build for demonstrations. Keep repository access, dev processes, source writes and agent permissions local.

## Order and release decisions

| Stage | Work | Evidence needed to advance |
| --- | --- | --- |
| Demo | D01 with an existing local package | A recorded manual edit, refused unsafe edit, undo and reload on a representative app |
| Private pilot | D02 and D03, then D04 using the same candidate | A real HTTPS session with one supported browser, one real agent and one supported OS. Record exact versions and limitations |
| Wider release | D05 on every advertised platform, D06 with a limited test audience | Clean installs, compatible updates, recovery drill and a signed-off release record |

**Current scope** — Stop at D01 for the demo. D02–D06 are future release plans. The demo uses the existing local connector and a trusted project. It does not require production hosting, public npm distribution or live Claude Code qualification.

## D01 · Interactive editor demo

**Decision record** — The workspace structure and behavior below are agreed for D01. Detailed controls and visual styling remain open for co-design. This plan describes the intended demo experience.

### Agreed editor layout

| Region | Placement and behavior |
| --- | --- |
| Top bar | Persistent across Design and Preview. Place the Quil menu, project switcher and current project on the left, the Design and Preview switch in the centre, and connection status, agent access, settings and profile on the right. |
| Left sidebar | Collapsible navigation with Pages and Layers tabs. Pages lists searchable routes, states nested under each route and comparison controls. Layers shows the active artboard's component hierarchy and the selection's ancestors. |
| Canvas | Fill the space between the panels. Support continuous zoom, pan, direct manipulation, contextual handles and in-place editing on interactive artboards. Return space to the canvas when panels collapse. |
| Right sidebar | Dock the properties inspector to the right edge. Keep it in a predictable position across selections. Allow individual sections and the whole sidebar to collapse. |
| Floating toolbar | Centre it near the bottom of the canvas. Reserve it for frequent canvas actions such as selecting, interacting and panning. Keep project navigation and property controls in their assigned regions. |
| Agent workspace | Open on demand from the top bar. A bottom drawer is the leading proposal. Its placement remains open. |

**Global navigation.** The Quil menu gives access to All projects, Recent projects, Connect a project, Project settings, Account settings, Keyboard shortcuts and Help. Keep these destinations distinct from routes inside the imported app. Keep the menu accessible when both sidebars are collapsed. Protect pending edits before leaving a project.

**Inspector behavior.** Keep applicable groups in a consistent order across selections. Use dimensions, layout, spacing, appearance, typography, effects, interactions, edit scope and source as the starting order. Expose only supported operations. Clear stale values when the selection changes. Keep the panel anchored when nothing is selected.

### Agreed experience

1. **Two modes.** Preview lets someone use the running application at full size. Design lets them edit and compare live application views. Preserve the route and visible experience when switching where the runtime permits it.
2. **Direct designer navigation.** Make the route list visible and searchable. A designer can jump directly from Payments to Settings without following the application's customer journey. Require concrete, authorised values for dynamic routes. Respect authentication and existing access restrictions.
3. **Route-owned artboards.** Opening a route reveals its artboards, with available state and viewport filters. Quil controls their grouping and order. Designers do not manually rearrange artboards. Allow temporary comparison across routes while preserving each view's original route group.
4. **Interactive artboards.** Each artboard represents a live app viewport. A designer can operate a dropdown, tab, accordion, modal, drawer or card stack directly inside it. They can then select and edit the exposed content in the same view. Distinguish interacting with the app, selecting an element and panning the canvas. A selection gesture must never also trigger the app action.
5. **Transient UI in context.** Opening a dropdown or details overlay does not automatically create another artboard. Keep the surrounding page, backdrop and scroll context intact where possible. Allow different mounted views to show different local states. Shared services, browser storage and source code may still affect multiple views.
6. **Precise, reversible editing.** Surface the selected element's source, available operations and affected scope. Preview changes before committing once. Support cancellation, undo and redo. Only offer an isolated edit when source evidence supports it. Require deliberate approval for shared changes. If isolation is unavailable, offer a scoped request to separate the binding.
7. **Agent assistance.** Demonstrate a selection-aware request, review and an observed source update using the available integration. Keep manual editing usable when the agent disconnects. Clearly identify any simulated step. Real Claude Code qualification belongs to D04.

### Interaction walkthrough

Open Payments in Design. Operate the Details action inside an artboard. A card stack opens over the page. Switch to selecting elements and choose a heading inside the stack without firing its click handler. Adjust spacing, review scope, commit and verify the result. Compare with Default, then jump directly to another route. Repeat with a dropdown that closes on blur to exercise the fallback.

### Failure and performance rules

- Keep a bounded number of live frames. Prioritise the active edit. Virtualise distant views and distinguish unloaded or stale views from interactive ones. Never evict an unresolved draft silently.
- Preserve transient state where possible. If focus loss, navigation, reload or eviction removes the target, stop the edit, explain what changed and offer a way to reopen or reselect it. Never apply to a replacement element by position.
- Use verified states and reviewed fixtures. Never replay arbitrary clicks, payments, submissions or other mutations to reconstruct a view. Do not assume arbitrary React state can be recovered.
- Distinguish saving, source saved, visually verified, conflict and recovery. Retain unsaved intent where safe. Reconcile uncertain writes before retrying. Explain missing dependencies, blocked scripts, indexing and disconnection with a next action.
- Include keyboard access, visible focus, readable contrast and reduced motion. Measure time to first edit, dropped frames and peak mounted frames on a representative desktop project.

### Microinteractions and feedback

Acknowledge input immediately, show where an action applies and explain what happened to the source. Keep routine feedback beside the action. Reserve persistent messages for unresolved work and decisions. Avoid a toast for every edit.

| Moment | Feedback |
| --- | --- |
| Project open and connection | Highlight the chosen project, show connection progress and populate routes as discovery completes. Reveal the application when ready. Keep a reconnect action visible through a disconnect and confirm recovery briefly. |
| Navigation and comparison | Pan directly, zoom around the pointer and preserve the focal point when panels resize. Highlight the active route and artboard. Ease comparison views into place without losing their original grouping. |
| Selection | Give hover a thin periwinkle outline. Strengthen the selected outline and show applicable handles. Synchronise the layer, inspector and source reference. Indicate shared ownership. Explain unsupported edits and offer an alternative. |
| Resize, spacing and property edits | Use directional cursors, highlight the affected spacing and show measurements near the pointer. Keep inspector values in sync. Show guides, snapping cues and constraint reasons only when supported. Clear temporary marks on release or cancellation. Preview supported colours and values immediately. |
| Interact and Select | Make the active tool obvious. Hide editing handles during interaction. Preserve the app's animation and open overlays where possible. Show the active state beside scope and report lost targets on the affected artboard. |
| Agent and external edits | Show attached selection, request receipt, observed activity, affected files and review readiness. Indicate external synchronisation. Explain failures and preserve draft instructions where safe. Never invent progress or highlight an uncertain mapping. |
| Undo and redo | Refresh the inspector and briefly identify the change, such as “Undid padding change”. Highlight the resolved target or offer a jump to its route. Avoid moving the designer away without consent. |

#### Save status and confirmations

Keep a compact save indicator beside the project name. Tie feedback to the current edit and revision. A late result must never replace a newer status.

| Evidence | User feedback |
| --- | --- |
| Temporary adjustment | Live preview · Unsaved |
| Write in progress | Saving… |
| Source receipt | Saved · Checking appearance |
| Matching rendered evidence | Verified, with the checked scope available |
| Source saved but render unavailable | Saved · Check appearance. Offer a read-only recheck. |
| Unknown write outcome | Checking save status. Reconcile before retrying. |
| Conflict, refusal or recovery | Source changed, Change blocked or Review changes. Explain why and keep the next safe action visible. |

- Allow ordinary reversible edits, cancellation, undo and redo without repeated prompts.
- Ask for scope before a shared edit. Explain the affected states or routes and require explicit approval before widening scope. Keep cancellation available.
- Review agent proposals, unfamiliar scripts and conflicting changes before proceeding. Approval never bypasses stale evidence or an unsafe write.
- Confirm before discarding work, disconnecting with unresolved edits or deleting a project or file if such an action is available. Name what will be lost and offer a safe exit. These rules do not add deletion tools to D01.

#### Small celebrations and verified changes

Use a brief workspace reveal on first connection and a checkmark with “First edit saved to code” after the first confirmed write. For an agent change, highlight reliably mapped results. Show “Default preserved” only after independently comparing Default. Acknowledge successful conflict recovery once. Keep celebrations dismissible or self-clearing without stealing focus.

**Verified change ripple.** As each affected visible instance passes its own render check, briefly outline it in periwinkle. Skip stale, hidden and unverified instances. Never infer success across the app from one receipt. Avoid confetti, badges and repeated announcements.

#### Motion and accessibility

Use these timing ranges as starting points for usability testing. Direct manipulation tracks the pointer without easing.

| Interaction | Timing |
| --- | --- |
| Press | 60–100 ms |
| Hover and selection | 80–120 ms |
| Tooltip delay | 400 ms |
| Menu and inspector expansion | 120–160 ms and 150–200 ms respectively |
| Sidebar and mode changes | 180–240 ms and 200–300 ms respectively |
| Canvas focus | 250–350 ms |
| Success accent and milestone | 400–700 ms and 800–1,200 ms respectively |

Use obsidian and white for surfaces and type, periwinkle for active tools and selection, green for verification, amber for uncertainty and red for failure or destructive actions. Pair colour with text or icons. Provide keyboard equivalents, visible focus and accessible status announcements. Announce meaningful changes once, without reading every drag value. With reduced motion, replace travel and pulses with immediate state changes and static cues. Keep errors readable until resolved.

### Open decisions for co-design

| Topic | Still undecided |
| --- | --- |
| Motion | Precise versus fluid movement, final easing and timing after testing |
| Workspace | Initial mode, panel widths, default collapse states, visual styling and small-screen behavior |
| Controls | Buttons, labels, icons, menus, gestures, keyboard shortcuts and how to switch between interaction and selection |
| Navigation | Whether an in-artboard link follows a new route, stays locked or opens another view |
| Comparison | Tabs, pinned routes, temporary groups, zoom behavior and how designers return to a previous view |
| Transient views | Whether to remember, duplicate or pin an overlay and how to expose supported states |
| Editing and AI | Detailed property controls, empty inspector content, history access and agent workspace placement, including bottom drawer versus side panel |

Resolve the remaining decisions through discussion before implementation.

### Demo acceptance

- Drag a spacing value and cancel. Verify immediate measurements, no source write and no success animation. Repeat with a save and distinguish source confirmation from render verification.
- Simulate a lost reply, an unverified instance and a stale result. Verify that the editor avoids duplicate writes, false celebrations and outdated status changes.
- Decline a shared edit, then approve one. Check the ripple only on verified instances. Repeat with reduced motion and keyboard navigation, checking focus and status announcements.

- Collapse both sidebars, reach All projects and Project settings from the top bar and return to the editor. Verify that pending edits are protected.
- Switch between Pages and Layers. Select text and then a container. Confirm that the inspector stays on the right, updates its controls and clears stale values. Check that the floating toolbar leaves selected content reachable.
- Open a real React app and reach a distant route directly. Filter states and compare two routes without changing their canonical grouping.
- Operate a dropdown and a details overlay in place. Edit a supported target and demonstrate the safe fallback when a transient target disappears.
- Show a manual adjustment, an isolated state edit with Default unchanged, refusal of a shared edit, an agent-assisted change, undo and reload.
- Exercise a conflict and a disconnected agent. Confirm that no unintended action, duplicate write or silent loss of an active draft occurs.

## D02 · Hosted frontend

**Owner** — Web and release engineering.

- Choose staging and production origins. Build from a reviewed commit with locked dependencies. Publish the studio HTML and required public assets only. Check the release manifest for source maps, filesystem paths, customer files and connector binaries.
- Serve HTTPS, set a restrictive referrer policy and validate content security policy against the actual loopback bridge and iframe. Keep pairing URLs out of analytics, logs, redirects and browser history. Keep static assets versioned and revalidate the HTML entry point.
- Add an explicit compatibility screen for mismatched wire versions. Deploy to staging first, test a cold browser and a cached older tab, then promote the identical studio build. Retain the prior release and document how to switch back.

**Acceptance** — A fresh browser loads the correct build, rejects incompatible connectors with a clear upgrade path and recovers after reverting a release. Record artifact digest, origin, version and rollback result.

## D03 · Real HTTPS pairing

**Owner** — Connector and browser engineering. Requires a deployed D02 staging origin and a candidate built with QUIL_RELEASE=1 and QUIL_STUDIO_ORIGIN set to that exact HTTPS origin.

- Run the packaged connector from a disposable trusted workspace with the default browser launcher. Exercise normal consent, denial, retry, refresh and a second tab. Check loopback-only binding, origin pinning, expiry, replay, redirected origins and invalid sessions.
- Use QUIL_TEST_STUDIO set to the real origin for the browser suite without route interception. Manually test local network permission prompts, managed browser restrictions, VPN and firewall failure. Never suggest disabling browser security.
- Open Vite and both Next routers, save a scoped edit, observe an external edit, stop the connector mid-preview and reconnect. Confirm a lost response reconciles before any second write.

**Acceptance** — No access before approval, no reused credential, no secret in logs or history, and successful recovery without duplicate writes. Store a redacted trace per supported browser.

## D04 · Real Claude Code integration

**Owner** — Integration engineering. Requires an authenticated test account and a disposable repository.

- Review and approve local registration. Verify exact working directory, stdio relay and tool inventory. Compare existing configuration before and after. Preserve unrelated servers and reject name collisions.
- Prove the agent reads selected context, registers an offline state and proposes a scoped change. Test direct manual editing, an external agent edit, conflict handling and rejection of unavailable or stale tools. Verify that the relay grants no general write capability and no studio token.
- Exercise missing CLI, refused permissions, agent exit, connector restart, stale registration, two simultaneous projects and removal. Confirm the studio remains usable independently.

**Acceptance** — Complete one real reviewed change and one refusal. Save redacted tool transcripts, CLI version and config diff. Restore the original configuration and confirm the relay no longer connects.

## D05 · Windows and macOS verification

**Owner** — Platform QA. Use clean Windows 11 x64 and macOS Apple Silicon machines first. Qualify other architectures before claiming support.

- Test Node 24.11 and the current supported 24.x patch as a standard user. Cover PowerShell and zsh, spaces, Unicode paths, read-only folders, symlinks or junctions, restricted npm caches and missing dependencies.
- Check session directory permissions, duplicate ownership, multiple workspaces, browser launch, file monitoring, atomic edits, undo, external writers and crash recovery. Include sleep, resume, Ctrl+C, closing a terminal and killing a dev server.
- Recheck D03 and D04 on each platform. Inspect process trees, ports, lock records and files after exit. Record any manual stale-lock recovery without deleting a live owner's lock.

**Acceptance** — No surviving owned processes, unintended writes, credential exposure or unhandled data loss. Record OS build, CPU, Node, npm, browser, framework and CLI versions. Hold back unsupported platforms.

## D06 · npm publication and upgrade testing

**Owner** — Release maintainer. Requires verified scope rights, a real production origin and release approval.

1. Confirm package name, distribution rights, third-party notices, publish access and trusted publishing or strong account authentication. Pin the release version and production origin. Review package contents and provenance. Reject local studio HTML, secrets, test fixtures, install hooks or an accidental private test build.
2. Verify the packed tarball offline and in a clean online environment using a fresh npm cache. Test interrupted installs, proxy failures, corrupt packages, incompatible Node and expired credentials. Publish a prerelease under a limited distribution tag only after authorisation.
3. Test old connector with new studio, new connector with previous studio, and incompatible protocol refusal. Stop all sessions before changing versions. Upgrade with history present, verify source and recovery, then roll back to a compatible pinned version. Never open a newer journal with an incompatible writer.
4. Promote the tested immutable version after the pilot. On regression, halt promotion, move the distribution tag back to the last compatible build, roll back the studio if needed and issue pinned recovery instructions. Never depend on deleting a published version.

**Acceptance** — Record commit, package integrity, exact version, registry tag, compatibility matrix, installer transcript and successful rollback. Keep publishing separate from build and test jobs.

## Release record

For each gate record the candidate revision, platform, test date, reviewer, redacted evidence, defects and decision. Any wrong-target write, cross-project access, lost source, leaked credential or broken rollback blocks release. A simulated HTTPS origin or CLI stub is local evidence only.
