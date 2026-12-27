# Quil Canvas · Ten-module engine contract

**Version 0.13 · Hybrid editing design · existing wire 0.12 · 26 December 2026**

See [hybrid architecture](../docs/Hybrid-Editing.md) and [M08–M10 acceptance](../docs/Hybrid-Acceptance.md). This revision specifies the opt-in workflow and its planned extensions. Existing clients, commands and journals retain their current behavior. It builds on 0.12.6, including the bounded Next compiler and configuration rules below.

**Product promise.** Refine a real application visually. Use native editing where supported and review an agent proposal for unfamiliar source patterns. Preview locally when safe. Save once per native gesture or explicit single-file draft Apply. Verify the rebuilt result independently.

**Audience.** Engine, desktop and UI contributors. The companion [TypeScript declarations](Quil-Engine-Contract.d.ts) define the message shapes. This document defines their meaning, sequence, invariants and tests. Both are design specifications. Neither changes the runtime.

**Baseline.** [Quil-Canvas at 14e7673](https://github.com/EO7dev/Quil-Canvas/tree/14e7673a69be002b9899a3bbae1ef632c14c65d7) edits two known cards inside a bundled preview. It already demonstrates live width, radius, alignment, history and a checked file write. External projects, general source mapping and verified rebuilds are targets for this contract. The demo’s two IDs, 360px track and sizing limits belong to that example.

## 0.12 · Live command lifecycle

See the [M06 plan](../docs/M06-Plan.md). The imported-application adapter is `StudioRuntime.command`; the abstract `CommandPort` continues to describe the shared engine semantics. The first live property is existing uniform integer pixel padding in the base rule. Unsupported source forms or contexts return a refusal. This does not declare every toolkit control implemented.

- Protocol 0.12 adds strict intent-only command requests. The host explicitly accepts 0.11 for the existing operations, but a 0.11 request cannot invoke the new command action. A managed-draft guest capability is required; legacy guest behavior is not assumed.
- Host-issued capabilities bind the project/session/target and proven source scopes. Begin freezes dependencies and claims one mutation owner. Updates carry absolute values and monotonic sequences. Identical duplicate requests replay the known result; conflicting identity reuse returns `ID_REUSED`. Only the newest accepted sequence may commit.
- Guest padding overrides are temporary and separately owned from CSS state previews. The draft changes only the selected mount, including for page/global scope; the source proposal describes the eventual wider change. Active registered scenarios and pinned CSS states are refused for this base-padding slice. Finish restores the original appearance before the source/layout guard and post-save render check. Cancellation removes only the owned override and retires the command. Unverifiable restoration is `RESET_FAILED`, never a successful rollback.
- One gesture has one coordinated source transaction and one history entry. No-op/cancel before persistence has neither. Status and duplicate completion remain readable during saving. A cancellation after persistence starts reports the true pending/durable outcome.
- Extend the existing transaction journal with bounded forward/inverse patch metadata and command identity. Recover known outcomes without replaying writes. Guard undo/redo against exact source revisions and bytes; conflicts preserve history cursor. An unknown third disk state requires recovery before further mutations.
- Return preparing, editing, saving/verifying, unchanged, rejected, uncertain, saved-unverified and verified separately. Preparing reserves the command while fresh evidence is collected; it has no accepted draft value yet. `status` and `history` are read-only. Command-specific results carry their ID; capability/history reads do not need a command ID.
- A saved receipt remains true when rendering fails. Reverification is read-only and cannot manufacture a save or history entry. Mounted-only checks do not prove other pages or states. Repeated source sites without a unique supported render check can remain saved-unverified.
- `RESET_FAILED` keeps new edits blocked until owned-preview cleanup is acknowledged. A genuine guest restoration failure also blocks that document; reload it before editing again. A confirmed save followed by history-recording failure returns saved-unverified with `RECOVERY_REQUIRED`: retain the receipt, block edits/history, and restart the local host to replay its journal. Render verification cannot repair this case.
- Live-padding history covers this command lifecycle. Existing discrete visual edits and cooperative MCP writes retain their established entry points; their intervening source changes can conflict with padding history instead of joining a unified undo stack.
- Undo/redo may recover selection lost during Quil's own save/rebuild only with retained studio continuity for the currently requested history command. The private lookup requires an explicitly advertised guest capability and host-supplied current source/parent references, position/count/value bindings and unique matching evidence. The host recaptures and revalidates the result before persistence. Explicit user selection, mode or navigation changes revoke automatic restoration; a recovered receipt alone does not authorize it in a new studio instance.

### 0.12.1 additive M07b result/evidence extension

Fixed whole-pixel width, height and uniform border-radius extend the same base-style live command lifecycle. The wire version remains 0.12; paired hosts and browser guests support this additive extension. Non-padding capability and command results carry `property`, including recovery from the existing journal. `undoProperty` and `redoProperty` identify the next non-padding history record when present. Omitted properties retain only the original M06 padding meaning; they must not authorize a width, height or radius command. Padding commands and older padding journals retain their existing result shape and replay semantics.

All new guest source proofs name the measured property; capture, begin/finish, layout preflight and history recovery reject substituted or missing property evidence for non-padding. Post-save checks are tied to the recorded property and exact source receipt. A history action uses the next recorded property, not the currently displayed inspector property. Existing discrete visual proofs and operations are unchanged. Unsupported source ownership, non-fixed sizes and asymmetric radius remain explicit refusals.

### 0.12.2 additive M07c spacing extension

The same live command accepts `padding-top/right/bottom/left`, `padding-inline/block` (horizontal/vertical), `gap`, `row-gap` and `column-gap`. Existing uniform padding remains on its original path. Current and proposed values must be bounded whole pixels, and logical axes require a verified horizontal-tb LTR view. An asymmetric axis cannot be reduced to one scalar. Existing literal JSX and direct CSS Module declarations may own one or several physical slots; the source plan updates only those slots, expanding a shorthand in its own value where necessary. Every requested slot must have exactly one owner. Overlap, unsupported logical aliases, non-pixel/dynamic declarations, absence, ambiguous cascade, and unsupported scope are refusals, never implicit inline overrides. Conditional live spacing, forwarded prop/utility/injected spacing, margins and non-fixed modes remain deferred. Repeated direct source has only an explicitly confirmed shared scope; do not claim page isolation.

Gap is a container operation. A gap proof binds a bounded mounted flex/grid owner (2–64 observed in-flow children, nowrap flex, no anonymous content) and the post-save check carries the same owner kind and count. A simulated change must move affected children without resizing or introducing overflow; inactive axes, wrapping, missing ownership and unstable geometry refuse. Preview restores its owned stylesheet on failure and does not write. Journal replay binds the recorded property and gap owner; exact guarded undo/redo remain on the existing coordinator. Old 0.12/M06 padding and 0.12.1 size records remain compatible. Generic legacy layout summaries still return their original four constraints; new property-specific queries report their bounded evidence.

### 0.12.3 additive M07d typed appearance extension

The existing command lifecycle accepts a finite property-specific appearance value (canonical string) in addition to legacy whole-pixel numbers. For the supported base rule: `text-align` left/center/right, `justify-self`, `align-self`, `align-items`, `justify-content` start/center/end; `font-family` serif/sans-serif/monospace/system-ui; `font-size` 8–128px, `line-height` 8–256px, `letter-spacing` 0–16px; `font-weight` 100–900 in hundreds, `font-style` normal/italic; `color`, `background-color`, `border-color` six-digit opaque hex; `border-width` 1–32px, `border-style` solid/dashed/dotted; `opacity` 0.1–1 in tenths. The wire remains 0.12; rebuild paired hosts and guests together. Legacy numeric values and omitted padding properties retain their meaning; a typed journal cannot omit or substitute its property. All string values are bounded allow-listed intents, never executable CSS syntax.

An appearance command requires uniquely owned existing direct JSX literal or base CSS Module declaration matching observed canonical value. No additions, shorthand conversion, condition, arbitrary CSS, token/prop widening, or inherited override. Mounted proof refuses uncertain text/geometry, mixed border longhands, non-visible borders, background images, competing declarations, unsupported layout, transitions and unresolved fonts. Text properties are bounded to visible text leaves; self-justification requires a grid, self-alignment may use eligible nowrap flex or grid, and container alignment requires bounded stable in-flow children. Alignment must actually move the intended content/item(s) without resizing; paint-only edits must preserve geometry. Appearance assessment includes canonical `appearance` and `appearanceMoved` bound to the exact requested property and value (numeric measurement is geometry, not CSS parse). The guest must restore its baseline before the source guard. Render check compares canonical property evidence at the saved revision, not dimensions or string interpolation. No arbitrary CSS is accepted in the legacy discrete write route; use the managed command. History retains the exact prior bytes, typed property, value and scope. Full scoped coverage beyond the mounted view remains unverified.

### 0.12.4 additive M07e literal copy extension

The private managed command admits property `text` with a single-line, nonblank well-formed literal string of at most 512 UTF-16 units; controls, leading/trailing whitespace, bidi overrides and malformed Unicode are refused. Strings are data bound to the property, not CSS or JSX. Use a native element with exactly one existing JSXText child and one mounted matching Text node. Validate parser-decoded old content, unique source ownership, revision, scope and stable actual range geometry; do not rewrite expressions, translated/generated/conditional/repeated text, private/editable/form/announcement areas or nested markup. Select a literal leaf inside nested markup. An isolated root can use instance scope; other uniquely mounted direct syntax may require explicit shared scope. No new token, override, or cross-file write authority.

Encode ampersands, braces, markup delimiters and quotes as JSX entities within the exact source span; reparse and prove the AST child equals the requested copy before persistence. A temporary preview changes the same Text node's character data, never HTML or its containing element; its owned mutation and text-node identity must match. The local simulation samples actual text ranges and rejects new overflow, then restores the pre-preview literal and geometry before the source guard. A concurrent application value is never overwritten; uncertain restoration blocks further writes. Text changes may be observed by application code, so arbitrary app side effects are not guaranteed. No preview writes source. Receipt verification compares actual visible Text-node data at the recorded revision; no-op and cancel write nothing; history replays exact bytes with the same property and value, not a regenerated string. Public MCP layout probes do not accept text. Read-only mapping uses only hashed rendered evidence and parser-decoded raw spans; no raw DOM copy is returned to the agent.

The wire remains 0.12 for paired host/studio/guest builds. Existing numeric and appearance meanings, journals, explicit sizing conditions and scope restrictions stay compatible. Conditional or token-based content remains refused; no authored token or condition can be synthesized from a preview.

## 0.11 · Browser layout assessment

Rebuild the local host, browser studio, preview drivers and MCP process together. See the [M05 plan](../docs/M05-Plan.md). This milestone introduced protocol 0.11; current command extensions are specified above.

- Inspection captures bounded, mounted-only geometry in CSS pixels. Geometry capabilities and verified source editability are distinct. Assessments return restrictions and warnings without granting file access.
- The studio binds the proposed value, layout snapshot, simulation outcome, context and source dependencies to the scope ticket. Reassess before writing. Discard stale requests. Inactive conditional rules cannot establish a rendered match.
- MCP layout operations are read-only. Return typed measurements and issue codes only. No DOM content, selectors, source paths, approval tokens or arbitrary styles. External agent writes retain their existing coordination requirements.
- Simulations restore the previous appearance before returning. Refuse unstable geometry, ambiguous identity, non-finite data and restoration conflicts. Report reflow, overflow and missing coverage separately.

## 0.10 · Scoped studio edits

Rebuild the host, browser and MCP process together. At this milestone RPC and the Quil capability version were 0.10. See [Scoped editing](../docs/Scoped-Editing.md) for the supported source shapes.

- A visual request carries a current selected mount, property and whole-pixel value. Resolve eligible changes on the host. No agent or preview-supplied filesystem paths, replacement text or offsets are accepted.
- Return a short-lived ticket with eligible instance, page and global choices. Require a fresh capture and explicit studio choice before a write. Consume the ticket on use and refuse wider substitutions or expired evidence.
- Reserve one file through the same coordinator used by cooperative MCP writes. A saved result carries a session-local token for undo against the exact resulting revision. Disk persistence and successful rendering are independent outcomes.
- The explanation path remains independently read-only. Its compiler-specific mappings now include limited Tailwind, CSS Module and CSS-in-JS widths. Next.js 16 gains an owned webpack preview for plain projects.

### M04.5 · Rule selection and render evidence

- Include the normalized rule context in the single-use scope ticket. The default uses the current source strategy. Explicit media and pseudo-class edits require a supported CSS Module. Never retry an unsupported context against the base style.
- A component without its own application marker can use a unique parent marker only after the host resolves a single supported package call. No library files are writable.
- A saved result can include a render check with an opaque module ID, revision, expected site, tag, property, value, condition and external-child flag. This read-only observation cannot authorize another edit. Missing evidence, an inactive rule and a measured mismatch are distinct from a match. Preserve undo regardless of the observation.

## 0.9 · Live source inspection

[Live mapping](../docs/M04-Verification.md) describes the supported subset of M04.

- A property query uses a selected mount in an instrumented, live frame. The studio captures evidence again before presenting a successful reply. The host resolves only authorized module IDs, regenerates JSX markers and checks indexed file revisions on disk. Browser matches are observations from the trusted development app. They cannot authorize writes.
- Bind tracing to project generation, preview session, document, route, viewport, selection, observed state and layout, active provider version and activation, loaded modules and captured property evidence. Rebuild and selection epochs invalidate earlier results even if pixels match. Unverified and restoring scenarios cannot be mapped.
- The studio receives a read-only MappingTrace or a typed refusal. A shared result withholds source spans until one explicit review. Reviews are single-use. Reviews and trace IDs expire after 15 seconds or earlier on eviction. Follow-ups repeat the evidence check. A single visible consumer never establishes instance isolation.
- Paired MCP reads use explain_property, get_edit_scopes and get_impact. The latter two require a matching trace. Return the property, opaque owner and trace IDs, media condition flag, mounted count, coverage, scope and editable=false. No source strings, rendered text, paths, selectors, tokens for review or approval operations cross this interface.

## 0.8 · Registered scenarios and layout evidence

[Plan](../docs/M03.5-Plan.md) · [Developer guide](../docs/M03.5-Verification.md)

Ordinary attachments remain interaction-only. The browser never executes agent-supplied code.

- Scenario registration is atomic and workspace-local. A registration contains named references, a literal route, scope, expected evidence and source revision dependencies. Recheck dependencies before playback. The agent discovers cases. Only an installed offline development provider may activate them. The browser may authorize a registered ID in the paired session. Activation grants no source permissions.
- Only one scenario may run at once. Check a unique visible evidence marker twice after activation. Fail closed for unsupported providers, wrong routes, stale definitions, timeouts and unverified output. Reset aborts held requests, calls the provider restoration hook and checks the original evidence. A failed reset blocks further activation until reload. Navigation and rebuilds retire active overrides. No guarantee covers arbitrary application side effects.
- Instance references retire on detach or observed changes to ancestor or self keys. Identity is mounted, declared or uncertain. An index alone never establishes logical identity. Keys stay in the guest. A declared identity does not imply safe source ownership.
- Live observations carry bounds, optional corners, optional flex context, optional cell and geometry confidence. Exact applies to measured rectangles. Derived identifies supported layout calculations. Approximate and unstable evidence cannot grant edit permission. Motion controls target the selected element only.
- MCP operations are quil.get_state_context, quil.register_scenarios, quil.register_identity, quil.list_scenarios, quil.activate_scenario, quil.verify_scenario, quil.reset_scenario and quil.remove_scenario. The private channel carries only the selected project and current session. The host authenticates browser requests independently. Keep the paired runtime running after an agent disconnect.

## 0.7 · Live inspection (historical)

[Delivery plan](../docs/M03-Plan.md). Both browser and local host require X-Quil-Version 0.7. Rebuild them together. An instrumented guest advertises inspection in the private handshake. An absent capability leaves interaction available. Only a current session may change mode. Edit intercepts selection gestures without source mutation. Interact restores application input. Neither transition reloads the document.

- Source site is optional and can repeat. Instance denotes one mounted element in one document. A target carries the current Frame. Revalidate the exact node after rebuilds. Revoke it after removal, changed reported row identity or navigation. Never use its old selector, text, index or coordinates to pick a replacement.
- The guest measures viewport CSS pixels. The studio scales the viewport and overlay together. Scroll and geometry update layout evidence. Route, state and motion update context independently. The project registry remains authoritative for source revisions. Static hints never confirm an active scenario.
- Report bounded computed values and parent geometry. Missing evidence stays unknown. A moving property cannot prove a stable value. Inspection must work without mapping, mutation or Playwright. Stale requests return STALE_TARGET, invalid inputs INVALID_INPUT, and missing capabilities UNSUPPORTED or BRIDGE_UNAVAILABLE. Discard late replies.
- Four inspection tools use the existing trusted agent session. Expose bounded, redacted observations of the current selection only. A highlight is temporary and cannot select or activate an element. Do not grant browser script execution, form reads, arbitrary DOM access or writes. Reject pending queries when the selected session changes.

## 0.6 · Shared local runtime (historical)

[Delivery plan](../docs/M02.5-Plan.md). Browser requests use X-Quil-Version 0.6. Preserve the v0.5 discovery and launch checks. Ownership controls shutdown. Instrumentation controls eligibility for a project/session-bound frame handshake. An attached server without evidence stays interaction-only. No guest can grant write authority.

- A local MCP stdio process binds to one authorized folder and the application selected by the paired studio. Reads default to observation. Explicit cooperative mode permits revision-checked source submissions. An unrestricted agent can still edit outside the protocol. Report enforced isolation only for a separately confined worker after testing the boundary.
- The coordinator accepts a single existing indexed source per transaction. Bind an expiring, one-use change ID to project, file and before digest. Recheck on promotion. Reject unknown fields, stale scope, aliases, unsafe paths, invalid encodings and oversized content. Preserve independent work. On interruption reconcile before/after digests or require manual recovery. Never retry an uncertain write automatically.
- Source success is distinct from render verification. A receipt may request an appearance check. Require a current document, transaction, matching module revision, unique mounted target, requested effective width and geometry and any specified peer measurements. No positive assertion from silence, an overlay, an animated target or an unsupported transformation. Observation of an output alone cannot prove which authored declaration won.
- The browser cannot submit agent patches. MCP cannot approve native launch. No cross-user authority or hosted sandbox. This section supersedes conflicting historical transport rules.

## 0.5 · Local application sessions (historical)

[Delivery plan](../docs/M02-Runtime-Plan.md). This extends the historical v0.4 catalog transport below. Use X-Quil-Version 0.5 for all requests. Pairing grants discovery only. The browser adapter adds review, launch, attach, recover, status and stop. It cannot submit executable text, filesystem paths, arbitrary patches or shell commands. No application launch in Electron. No collaboration or remote execution.

The [local implementation](../docs/M02-Verification.md) splits RuntimePort across the host and frame. The host prepares a one-use, expiring consent bound to a selected registry lease, precise script, manager and manifest. Review the action before explicit approval. A supported plain Vite script uses the project's Vite Node API in a dedicated child, without package lifecycle hooks. A changed lease requires a new review. Attachment is explicitly requested and always interaction-only. A separate preview origin never receives the studio bearer. Keep one runtime and invalidate its frame on document replacement, navigation, resize, crash or lost handshake. Distinguish a running server from confirmed content and from a receipt proof. Do not use a preview message to authorize writes.

## 0.4 · Browser transport before M02 (historical)

[Implementation plan](../docs/Browser-Local-Plan.md). This revision supersedes Electron-only host assumptions. It keeps M01 identities and revisions, v0.2 shared component consent, existing command semantics and the transaction journal unchanged. The transport is distinct from the future M02 application runtime.

- The trusted local process pins one CLI-selected folder by canonical location and filesystem identity. The Electron adapter uses its native chooser instead. Only the host issues grants. Preserve the browser demo as session-only and the desktop demo as a separate verified writer.
- Bind to IPv4 loopback on a system-assigned port. Accept only the exact Host and configured studio Origin. Default to the local studio. An explicit HTTPS studio is trusted with catalog metadata. Require a one-use random pairing secret in the launch fragment, exchanged for a memory-only session. Remove the fragment before requests. Expire unused links after five minutes and sessions after fifteen minutes without authenticated activity. Restart to pair again.
- POST JSON tuples from `StudioRequest` to /rpc with protocol header X-Quil-Version 0.4 and a bearer credential. Limit bodies to 4096 bytes. Reject mismatched versions, invalid origins, credentials, arity, types, IDs or unsupported actions before performing the operation. Expose only the catalog and invalidation metadata. No source reads, writes, filesystem paths, project execution, telemetry or arbitrary method dispatch.
- One connection owns one registry. A monotonic change cursor prevents missed invalidations between polls. On connection failure mark the view stale, report the problem and retry observation without replaying commands. Closing discovery revokes IDs and watchers. Idle expiration or shutdown disposes the registry. Never acknowledge success on a lost response.
- M02 and subsequent modules below describe future targets. No hosted runtime, collaborative editing or sandbox work is authorized by this revision.

## 1. What the MVP guarantees

| Decision | Contract |
|---|---|
| Platform | Desktop browser with a local Node host. Electron remains a compatibility adapter. The project runs with its own development server and dependencies. Chromium displays the result. |
| First editable target | Trusted React/Vite projects using JS, JSX, TS or TSX, direct CSS declarations and literal JSX text. Use the local host filesystem for durable edits. |
| First complete operation | Resize one element with an explicit pixel width. Verify the saved source, rendered result and unaffected sibling. Then add height, uniform radius, uniform padding, literal text and supported alignment. |
| Placement | Start, Center and End inside the selected item’s existing independent grid cell. Only the selected item's horizontal self-alignment may change. |
| Source authority | The project files define the committed interface. One in-memory draft represents an active gesture. A temporary DOM style alone never counts as a save. |
| Unsupported cases | Keep interaction and inspection available where possible. Disable the affected control with a reason. Generated files, dependency internals, dynamic bindings and ambiguous ownership are read-only. |
| Deferred | Free movement, reordering, reparenting, arbitrary offsets, multi-file commits, automatic merging, untrusted execution, AI generation and agent enforcement. |

**Scope of verification.** A verified edit proves the specified checks for the recorded revision, mounted targets and tested viewports. It cannot prove that every unvisited route or future data state is unchanged. Show known shared impact and any limits before accepting a shared edit.

## 2. How to navigate the engine

A **port** is the small set of operations a module exposes to its callers. The proposed home for each module is `src/engine/<module>/`. Keep the public facade in `src/engine/index.ts`. Desktop adapters own privileged operations. Framework adapters supply build and source information. Canvas and inspector components issue the same editing commands.

| ID | Module | Owns | May use |
|---|---|---|---|
| M01 | Project | Workspace discovery, file identities, source reads and change events | Local host read adapter |
| M02 | Runtime | Local server lifecycle, preview session and rebuild evidence | Project, process and preview adapters |
| M03 | Inspection | Hit testing, measurements and mounted instance identity | Runtime bridge |
| M04 | Mapping | Selecting the source declaration and determining its scope | Project, inspection evidence, framework adapters |
| M05 | Layout | Constraints and permitted visual changes | Supplied observations and bindings |
| M06 | Commands | Operation lifecycle, drafts and module coordination | Other nine ports |
| M07 | Transformation | Minimal source patch and preview text | Parser adapters and supplied source |
| M08 | Validation | Preflight, patch authorization and rendered verification | Project, runtime, inspection, mapping, layout and transformation |
| M09 | Transactions | Serialization, recovery journal and source persistence | Project and private host writer |
| M10 | History | Inverse patches, undo and redo stacks | Receipts, plans and recovery records |

Dependencies flow through typed inputs. Lower modules never call Commands to initiate another edit. Shared types carry no runtime implementation. Commands coordinates history and transaction recovery, so neither module needs to call the other.

### Public boundary

The target application surface is `QuilEngine`. The browser receives only the narrower `StudioProjects` facade and its optional `StudioRuntime` operations. Project selection, runtime lifecycle and inspection have limited public methods. The 0.12 adapter routes live padding through `StudioRuntime.command`; existing `StudioRuntime.visual` and cooperative MCP writes remain supported. All share the same host coordinator and project mutation ownership. The renderer cannot send a filesystem path, a shell command, arbitrary JavaScript or a prebuilt patch as an edit.

The trusted local host issues folder, launch and shared-scope grants after user action. Treat HTTP and IPC payloads as untrusted even when TypeScript accepts them. Validate the sender, main frame, session, origin, exact fields, message size, value types and grant lifetime. Keep Node access out of the preview. Never interpolate project strings into shell commands. A trusted project script still runs with local privileges.

### Identity and revision rules

- **Project and file.** A ProjectId identifies one authorized workspace. FileId resolves to a canonical file inside that workspace. Reject traversal, symlink escapes, non-regular files, generated output and dependency directories. Recheck ownership at the write boundary.
- **Rendered target.** A Target ties one mounted instance to a project, runtime session, document, generation and viewport. Its source site can be shared by many instances. A remount invalidates the old target even if the component name is unchanged.
- **Source.** A Revision identifies exact file content. Retain the original bytes or a lossless equivalent. A Span uses zero-based UTF-16 offsets in the exact decoded text, inclusive start and exclusive end. Preserve encoding, line endings, comments and unrelated bytes. Reject a lossy round trip.
- **Binding.** Capture the owning file revision, original span, dependent revisions, active style context, scope and known affected instances. A binding is valid only while that context holds.
- **Capability.** An opaque, engine-issued ID binds one property, target, scope, constraints and dependency set. The UI cannot broaden it. Invalidate it on navigation, relevant external edits, changed layout constraints, new selection or session close. Ignore self-generated draft mutations when deciding if the original target is stale.
- **Command.** A unique CommandId covers one gesture or history action. A TransactionId identifies a durable write attempt. Correlate events and responses by these IDs. Late results cannot update another operation’s UI.

## 3. The ten module agreements

### M01 · Project

**Operations** — `discover`, `selectWorkspace`, `describe`, `capabilities`, `resolveFile`, `read`, `listPages`, `listComponents`, `registerRoute`, `watch`, `rescan`, `close`.

Inspect the selected folder without running scripts, installing dependencies or altering configuration. Detect manifests, lockfiles, candidate workspaces, available scripts and missing prerequisites. For multiple applications, return the candidates for user selection. Multiple conflicting lockfiles require resolution before launch.

Return a Source containing the exact text and its revision. Watchers emit file changes or a rescan request. A watcher is a hint. Always read again before committing. Closing a project releases watchers and grants after pending writes settle.

**Acceptance.** A monorepo offers the correct choices. Malformed manifests produce PROJECT_INVALID. A path escaping the chosen root fails with OUTSIDE_ROOT. Discovery leaves files and running processes unchanged.

### M02 · Runtime

**Operations** — `open`, `current`, `preview`, `clearPreview`, `awaitRender`, `close`.

Launch only the approved script in the selected workspace, or attach to a validated local development origin. Bind the launch approval to the project, manifest revision, package manager and script. Record process ownership. A reachable URL alone is insufficient evidence that the correct project is running.

An uninstrumented preview may run in interact-only mode. Enable source editing after the bridge confirms project and session identity. Tag every preview update with command and sequence. Drop earlier responses. Clearing a draft must never remove a newer one. Close only owned processes.

After save, remove temporary preview overrides and wait for evidence that the running project applied the receipt’s exact source revision. A reload, timeout or successful HTTP response alone cannot provide that evidence.

**Acceptance.** Detect missing dependencies, port conflicts and wrong origins. Attaching then closing leaves the external server alive. A preview crash leaves workspace controls and pending drafts available. Reject delayed acknowledgements from previous sessions.

### M03 · Inspection

**Operations** — `mode`, `hitTest`, `inspect`.

The canvas converts workspace coordinates to viewport CSS pixels once. Inspection receives viewport coordinates and returns viewport-relative bounds. Use the same transform for handles, scrolling, zoom and pointer deltas. Ignore editor overlays during hit testing. Return a successful null for empty space.

Edit mode intercepts selection gestures. Interact mode passes input to the running application. Switching modes keeps the mounted app alive. A disappeared element returns STALE_TARGET. Never select a nearby replacement automatically.

**Acceptance.** Open a modal in Interact, switch to Edit, select a nested control and scroll. The outline follows the same instance. At 50% zoom a 400px viewport occupies 200 workspace pixels and retains its original breakpoint.

### M04 · Mapping

**Operations** — `resolve`, `invalidate`.

Associate development-only JSX sites with source spans. Resolve a selected property using the active cascade, rule importance, specificity, inheritance, relevant breakpoint and source order. Record both the JSX location and actual declaration owner when they differ. Computed pixels alone cannot identify an editable rule.

Distinguish component invocation, definition and mounted instance. Return a single provable source binding or an explicit failure. An instance request cannot fall back to modifying a shared selector. Shared editing requires a visible impact summary, an explicit shared request and fresh confirmation. Unknown scope remains read-only. Exclude development instrumentation from production output.

**Acceptance.** Render twenty rows from one JSX expression. Selecting one row cannot silently edit all twenty. A changed stylesheet invalidates dependent mappings. A computed expression, third-party rule or unresolved cascade produces a specific reason.

### M05 · Layout

**Operations** — `assess`, `check`.

Calculate legal changes from the owning declaration and actual layout constraints. Recheck the requested value against the current observation. Check box sizing, padding, min/max, aspect ratio, parent tracks, overflow, applicable breakpoint and known sibling impact. Return finite bounds or a reason the control is unavailable.

| Existing declaration | Allowed first-version behaviour |
|---|---|
| Explicit pixel width or height | Edit the owned value within safe bounds. Convert border-box measurements into the declaration’s sizing model. |
| Percentage, intrinsic size, flex growth, dynamic expression or coupled grid track | Preserve the existing declaration. Disable unsupported resizing and explain the constraint. |
| Uniform pixel padding or corner radius | Edit only when one declaration controls the intended property. Preserve asymmetric values. |
| Existing independent grid cell | Permit supported `justify-self` values for an item that fits. Disable alignment when there is no spare space or position is ambiguous. |
| Existing positioning offsets | Inspect only. Never introduce arbitrary offsets or transforms. Assess explicit parent layout changes and constrained order independently. Persist only supported source strategies. |

**Acceptance.** In a 360px left-to-right cell a 302px item starts at 0, 29 or 58px. Its sibling stays fixed. A width of 50% remains 50% when no relative-size adapter exists. Viewport resize and canvas zoom never patch source.

### M06 · Commands

**Operations** — `capabilities`, `begin`, `update`, `cancel`, `commit`, `undo`, `redo`, `status`, `history`, `verifyAgain`. `history` is provided by the imported-app adapter; the abstract `CommandPort` retains its separate history port.

Keep one active mutation per project for this first release. Return BUSY for an unrelated overlapping mutation. Inspection can continue. Acquire the permit before beginning. The abstract port describes disabled properties as Availability; the imported-app `StudioRuntime.command` adapter returns an actionable structured fault for unsupported capability reads. A failed inspection returns a failed Result.

Freeze the starting source, geometry and revision at begin. Each update describes the absolute desired value, uses a strictly increasing sequence and produces a draft from the original source. Never apply pointer deltas cumulatively. During a gesture update source and live view in memory. The final commit must reference the latest accepted sequence.

Escape, pointer cancellation and lost capture cancel before persistence begins. Once persistence begins, report pending status until the outcome is known. A late cancellation cannot claim a write was prevented. A repeated identical request returns its known outcome or pending status. Reusing an ID for different work returns ID_REUSED. A no-op creates no write or history entry.

**Acceptance.** A drag with 150 updates creates one write and one undo entry. A delayed update cannot replace a newer draft. Duplicate release cannot write twice. Escape restores both draft and preview.

### M07 · Transformation

**Operations** — `create`, `apply`.

Produce one minimal replacement in one file. The patch includes the exact expected original substring, span and base revision. Use a CSS parser for CSS declarations and a JSX-aware parser for literal text. Escape inserted text so that braces, markup and quotes remain literal where appropriate. Never interpret text input as executable expressions.

Applying a patch is pure. It returns proposed source text with no disk access. Refuse stale revisions, mismatched original text, malformed spans, unsupported syntax and invalid units. Do not rewrite unrelated components or reformat the whole file.

**Acceptance.** Changing 302px to 322px changes only those digits. A literal heading with markup characters renders as text. A dynamic translation expression remains untouched. Applying the inverse restores the original bytes.

### M08 · Validation

**Operations** — `preflight`, `validate`, `verify`.

| Checkpoint | Required evidence | On failure |
|---|---|---|
| Begin | Live target, valid permit, matching scope, current dependencies and allowed file | Reject before previewing an unsafe change |
| Before write | Exact original text and revision, authorized declaration, valid syntax, legal constraints and minimal diff | Retain the draft and identify the failed check |
| After write | Receipt and matching render proof, refreshed target, expected computed value or text and protected sibling checks | Preserve the saved file and report saved-unverified |

Only Validation issues a single-use ticket for the exact immutable plan. Transactions checks that ticket against engine-owned state. A copied or altered plan cannot reuse it. After a remount, resolve the target from its recorded site and instance evidence. If the original instance cannot be identified reliably, withhold verification.

**Acceptance.** Reject an extra unrelated declaration in a proposed patch. A rebuild exception or stale render acknowledgement never displays Verified. Rechecking a confirmed save must never write it again.

### M09 · Transactions

**Operations** — `persist`, `recover`.

Serialize writes per project. Validate the ticket, project authorization, canonical destination and all referenced revisions. Keep a durable local recovery record with the command, plan, original contents, expected new contents and transaction identity before replacement. Restrict recovery records to the owning project and keep source text out of telemetry.

Write a temporary sibling file, preserve supported file metadata, flush as supported, compare the target again and replace safely. Confirm persisted bytes before issuing a receipt. File watchers and in-process locks cannot exclude all external writers. Document platform guarantees and refuse an unsafe write when a required guarantee cannot be provided. A plain compare followed by rename retains a race window.

If a failure occurs after replacement may have started, classify by evidence. Confirmed original means no change. Confirmed new contents means saved. Any other result is uncertain. Never retry a write blindly or automatically restore over newer user changes.

**Acceptance.** Force permission denial, a stale base, a modified dependency and interruption before and after replacement. On restart, reconcile before opening another mutation. A third version blocks automatic resolution and preserves recovery evidence.

### M10 · History

**Operations** — `peek`, `record`, `reconcile`. Users request undo and redo through Commands.

Store one forward and one inverse patch for each confirmed edit. The inverse uses the resulting revision and the replacement’s actual length. Record receipts idempotently by transaction ID. A confirmed write belongs in history even if runtime verification fails. Keep verification state separate from source history.

Undo and redo propose new revision-checked transactions through the same validation and persistence path. Move the history cursor only after a confirmed receipt. A fresh successful edit clears the redo branch. Failed or cancelled actions preserve it. If history recording fails after a save, retain the journal and block further writes until reconciliation.

**Acceptance.** Undo restores exact source, including whitespace and line endings. Redo reproduces the change. An external file edit causes HISTORY_CONFLICT and leaves both file and cursor untouched. Replaying recovery twice does not duplicate history.

## Quil Connect · connect-v1

[The npm connector](../docs/Connect-Plan.md) negotiates wire 0.12 and uses the fragment suffix `&connect=1`. Its only pairing tuple is `["pair","connect-v1"]`. The authenticated response includes `connector: {protocol:"connect-v1", version:"1.0.0"}` for the first build. Accept only compatible stable 1.x.y versions. Unknown protocols, expired sessions, replayed secrets and origin mismatches cannot grant authority. Existing non-connector hosts retain their original pairing tuple and version support. The connector does not change the journal or command formats.

The CLI pins an authorised root and owns the studio session. A separate optional stdio client uses the same proposal-only tool table as hybrid MCP. A disconnected agent has no right to stop the studio. File changes from external editors or agents flow through the existing watcher, revision checks, evidence invalidation and explicit recovery. Neither project readiness hints nor a version check grants permission to run scripts, update source or replace a running engine.

## 3A. Hybrid editing · 0.13

These rules take precedence for negotiated hybrid drafts only. Section 4 remains the direct native flow. The planned internal declarations are additive. Do not enable a new transport, public operation or journal format until runtime schemas, version negotiation, migration and corresponding failure tests ship together. Unknown capabilities fail closed. Legacy clients retain supported native behavior.

### Reviewed studio Apply

Only a 0.12 studio paired with a hybrid host advertising both `hybrid: "proposal-only-v1"` and `hybridApply: "reviewed-apply-v1"` may use the additional RPC. The existing proposal protocol and MCP tool set grant no apply authority. A 0.11 pairing cannot upgrade by changing the request header.

After separate validation and explicit confirmation, send `["hybrid_apply", session, JSON.stringify({protocol:"reviewed-apply-v1", draft, version, digest, confirm:true})]`. Reject extra fields. The host matches the active one-use approval, recomputes the SHA-256 plan digest and rechecks authority through replacement. Never accept a client path, source, ticket or replacement. Eligibility requires an owned instrumented React/Vite session and one base instance change to width, height, padding or border radius. The same property set bounds protected intents.

Use the draft UUID as the command ID. Read status after a lost reply. Identical completed deliveries in the same session return current command status. Conflicting identities cannot authorize a new write. Preserve saved-unverified and uncertain outcomes. The existing transaction and history formats apply unchanged. See [local coverage and limits](../docs/Hybrid-Apply-Verification.md).

### M01–M05 · Evidence and authority

The host owns the immutable intent snapshot. Bind each draft generation to project and grant generation, session, dependency revisions, stable target evidence, route, viewport, active state and provider revision, requested scope, condition, typed final values and protected decision versions. Record the required affected and unchanged controls before asking for a proposal. Only user-approved decisions become protected. Changing one requires explicit supersession. Invalidate stale evidence on reload, provider change, file change or external write.

Compute preview safety, native capability, agent eligibility and verification coverage independently. Preview requires reversible local mutation and M05 constraints. It grants no source access. Missing native syntax support alone can permit assistance. A failed safety check cannot be bypassed by changing executors. Missing identity or scope evidence prevents controlled Apply. Separate external planning needs its own authorization.

### M06–M07 · Draft and proposal protocol

M06 owns local draft history. Release coalesces one adjustment without persistence. Apply freezes final values by target, property, scope and condition. Reject collisions and stale generations. M07 supplies exact patches where available. Prefer native execution without an agent round trip. A mixed batch has one candidate against one existing file. No partial auto-save. Require new approval for any revised batch.

M02.5 exposes only approved, bounded context to a paired cooperative client using a negotiated proposal capability. Bind a single outstanding request to the client, project, generation, baseline, expiry and exact work set. Reject unknown, oversized, duplicate, cancelled, late or mismatched replies. A proposal carries data only. It cannot grant access, select a destination, issue a ticket, invoke the writer or attest verification. Existing direct cooperative writes are separate external changes and invalidate stale drafts. Agent-led creation, cross-file changes and unsupported semantics use separately reviewed external work. No new multi-file transaction guarantee.

### M08–M10 · One controlled commit

1. **M08** restores previews and independently checks syntax, authorized edits, unchanged surrounding semantics within a supported validator, scope, affected controls and protected decisions. Require review of the exact assisted diff. Fail closed on unknowns. Only the host can issue a one-use ticket. Approval of a prompt is insufficient.
2. **M09** serializes and journals the validated plan through the existing private writer. One Apply yields at most one replacement and one durable transaction identity. A duplicate request returns the known outcome or enters reconciliation. Cancel before commit revokes outstanding work. Once replacement is possible, report pending recovery until resolved.
3. **M10** records exactly one inverse per confirmed transaction, including saved-unverified. Undo and redo traverse validation and persistence with current evidence. Never regenerate an inverse with an agent. Unconfirmed writes do not advance history. External review is outside Quil history.
4. **M08** independently checks the clean rebuilt revision against every required observation. Only a confirmed receipt and all required checks passing permit Verified for the named coverage. Report unchecked views separately. A mismatch, timeout or missing proof leaves saved-unverified. Recheck without writing. Never silently correct, roll back or change approved decisions.

The [module failure matrix](../docs/Hybrid-Editing.md#module-changes-and-evidence-required) and [transaction gates](../docs/Hybrid-Acceptance.md) are mandatory acceptance criteria for enabling this mode.

## 4. One complete edit

A developer opens a dashboard and selects a 302px card centered in a 360px cell. At 100% zoom the right edge moves 10px. Center anchoring moves the opposite edge by the same amount, so the requested width is 322px. At 50% zoom a 5px screen movement produces the same edit.

| Step | Handoff | Required result |
|---|---|---|
| 1 | Project → Runtime | Authorized project and approved launch or attachment |
| 2 | Runtime → Inspection | Ready frame and a live target |
| 3 | Mapping → Layout | One owned CSS width, known scope, current revision and independent cell |
| 4 | Layout → Commands | Permit for the selected target and legal width range |
| 5 | Commands → Transformation | One absolute width request, tied to the active gesture |
| 6 | Transformation → Runtime | Draft source and live preview before release |
| 7 | Commands → Validation → Transactions | Final sequence, checked patch and one durable source write |
| 8 | Transactions → History | Receipt and inverse operation recorded once |
| 9 | Runtime → Validation → Commands | Fresh app render matches the receipt. Card width is 322px, left edge is 19px and the sibling stays fixed. |
| 10 | Commands → UI | Show Verified only after all required checks pass |

The same sequence applies to an inspector change. A discrete alignment click combines begin, one update and commit. A slider commits on release or completed keyboard action. Both must use identical validation.

## 5. Failure and recovery contract

A **Result** describes whether a read or preparation step succeeded. An **Outcome** describes what happened to the actual file. Any exception or timeout crossing a process must become a structured fault with a human-readable explanation and next action. Do not show internal stack traces, credentials or source files in user messages.

| Outcome | What the user sees | Allowed recovery |
|---|---|---|
| preparing | Quil is collecting current evidence for an edit or history action | Query status. An edit can be cancelled; a history action reports its real pending outcome. |
| unchanged | Cancelled or no change | Continue. No history entry. |
| rejected | Change was not saved, with the specific cause | Preserve a valid draft. Re-resolve after a conflict and submit a new command after review. |
| rejected / RESET_FAILED | Preview restoration could not be confirmed | Keep editing locked; retry cancellation to remove only the owned preview. Reload a document that reports a genuine restoration failure before another edit. |
| uncertain | Quil cannot confirm what is on disk | Block new writes. Inspect the journal and file. Never replay a possibly completed edit. |
| saved-unverified | File saved, but the running result could not be confirmed | Keep the receipt. Fix the build or connection and verify again. Offer revision-safe undo when available. |
| saved-unverified / RECOVERY_REQUIRED | File saved, but history recovery is required | Preserve the receipt and desired value. Block further edits/history; restart the local host to reconstruct from the durable journal. Verify-again cannot resolve history recording. |
| verified | Saved and checked against the running application | Continue or undo. |

**Timeouts.** Losing the UI connection during commit gives the caller no proof of failure. Query status with the same command ID. If no durable evidence can establish the result, reconcile first. Do not create a second command for the same write.

**Events.** The public facade emits `invalidated`, `runtime-failed` and `settled`. Commands own the authoritative outcome. Subscribe and unsubscribe with the workspace lifecycle. Ignore stale sessions. A delivery failure cannot change a persisted result.

**Runtime input checks.** Reject unknown keys, absent required fields, non-finite numbers, negative dimensions, invalid units, invalid enums, malformed text, unknown commands and mismatched capabilities. Each adapter specifies actual bounds. A number within the allowed range still requires a supported declaration and scope. TypeScript alone cannot validate IPC or data at runtime.

## 6. Acceptance and build sequence

| Gate | Modules involved | Demonstration required before proceeding |
|---|---|---|
| A · Open | Project, Runtime | Open an independent React/Vite app, attach to another server, close both safely, recover from an unavailable port. |
| B · Identify | Inspection, Mapping, Layout | Inspect a nested control and a repeated row. Report the source, scope and safe edits. Keep ambiguous controls disabled. |
| C · Write once | All ten | Resize one card from 302px to 322px. Confirm the live diff, single persistent write, independent reload, sibling isolation, undo and redo. |
| D · Fail safely | Commands, Validation, Transactions, History, Runtime | Inject stale responses, permissions failures, an interrupted replacement, a history failure and a failed rebuild. Check UI messages, disk, draft and history separately. |
| E · Expand | All ten | Repeat gate C for height, padding, radius, literal text and eligible horizontal alignment. Verify each supported case at 390, 768 and 1440 CSS pixels. |

Use a billing dashboard with two independent cards, repeated invoice rows, a shared button, a dialog and deterministic loading, empty, error and success states. Run it outside Quil and inside Electron at the same revision. Compare text, geometry, fonts, assets, focus and interaction. Check the production build for editor instrumentation.

Retain the tested source revision, OS, architecture, runtime versions and observed results. Verify at least three independently developed React/Vite projects before broad compatibility claims. Record macOS Apple Silicon, macOS Intel, Windows and Linux separately. These are acceptance criteria. The current prototype’s passing tests cover only a subset.

**Release blockers.** Any wrong-target write, unapproved scope change, silent data loss, false verification, unexpected repositioning or unrecoverable edit failure blocks release for the affected capability. Narrow the advertised support and disable that operation if it cannot be made reliable.

## 7. Change control

Changes to a public operation, error meaning, supported edit scope or persisted journal format require a contract revision and a matching failure test. Keep internal refactors behind the same observable behaviour. Version 0.1 assumes one active mutation per project and one source file per transaction. Revisit those limits explicitly before supporting coordinated multi-file changes.

## 0.2 shared editing extension

This section supersedes the shared write rules in 0.1. The legacy shared approval is inspection-only and cannot be migrated into edit consent. Existing unshared CSS and JSX inspection stays compatible.

A shared edit begins in the trusted local host. Selection is passive. On the first edit intent, present **Where should this change apply?** once per command. Show all three choices, disabled reasons, source, component and slot, affected uses, excluded overrides, unknown consumers, template and active interval. No initial scope is selected. Escape, Cancel, dismissal and loss of capture before persistence discard the gesture. A blocked user can continue inspecting.

| Choice | Source boundary | Required evidence |
| --- | --- | --- |
| This instance only | One caller literal or isolated override | An exact invocation and no other reachable consumer |
| Entire page | Existing page-owned provider | Complete page coverage and no other route. State template reach and require separate confirmation |
| Global component | Existing shared component default | Preserve overrides and other components. Require separate confirmation. A project token or recipe needs its own review |

The host retains the original review, trusted identity, dependency revisions and command. A decision is valid only for that review. Verify the identity again before and after isolated candidate compilation. Recompute the effective interval independently of scope. A single-use validation ticket binds the final one-file patch. The project preview cannot issue, modify or reuse it. Scope changes require cancellation and a fresh review.

Reject unknown choices or legacy consent with SCOPE_REQUIRED and reopen review. A changed caller, project, document, route, theme, viewport, conditions, source or impact requires STALE_TARGET and reselection. Extra changes or failed protected checks require INVALID_PATCH and inspection. RECOVERY_REQUIRED blocks new work until reconciliation. After a confirmed save, verification failure retains one receipt and one history entry. Verification retries never write. Undo and redo recheck revisions and the original impact boundary.

## 0.3 project discovery extension

[Delivery and verification plan](../docs/M01-Project-Plan.md). This revision retains 0.2 shared consent, the single-file journal format and one active mutation per project.

A local folder grant belongs to a trusted studio session. Discover candidates without running project code. A workspace key identifies the canonical location across opens. A project ID is an expiring session handle. A file ID belongs to exactly one such handle. Paths in legacy adapter evidence are local labels only. Never authorize a read or write by basename. The renderer may select returned candidates and inspect catalog metadata. File resolution, source reads, subscriptions and route ingestion stay internal.

Require a choice when managers conflict. An unknown manager, unsupported framework or absent dependency is visible and cannot imply launch approval. Distinguish detection from verified rendering, inspection, tracing and editing. M02 must validate the selected script, manager, manifest revision and grant again. No automatic installation or navigation.

Publish a complete catalog generation atomically. Invalidate old mapping evidence on relevant changes or uncertain watcher state. An authoritative read uses current bytes even if notifications were dropped. Failed rescans cannot publish partial results. Revoke on close after pending writes settle. Reject revoked or foreign access with OUTSIDE_ROOT, unreadable or stale inputs with STALE_REVISION, invalid manifests with PROJECT_INVALID and unrecognized operations with INVALID_INPUT. Surface locations relative to the grant and include recovery actions.

Route templates are independent of visited instances. Manual and observed locations survive a rescan. A detected state or animation is a hint only. Playback, recording and runtime state activation belong to M02. Live evidence belongs to M03. Later editing commands must bind the applicable EditingContext and revalidate changes in page, scenario, state, viewport or animation. Static reachability may veto an edit but cannot prove complete consumer coverage. Legacy demo and profiled controls remain limited to their previously verified conditions.

### 0.12.5 additive M07f/g Next provenance and page verification

- Next 16 Webpack disposable previews may provide a CSS Module source reference only when a mounted, uniquely marked compiled rule matches the canonical original declarations and the local export agrees with the authored import. Tokens are preview-only, per-instrumentation generation, and never persist to user source. The existing Vite raw CSS proof and AST writer remain authoritative for their respective paths.
- For bounded fixed page commands, an optional host-owned page render check names the changed parent site, measured sibling values and viewport. The journal records before/after values; affected caller slots must originate from the source plan. The guest checks exact mounted membership and changed parent revision before verifying values. A source receipt without sufficient current evidence remains saved-unverified. Existing version-one journals omit this evidence and remain readable.
- Mirror refresh and active compiler completion precede fresh route delivery; timeout or compilation failure is not successful rendering. Next custom configurations, conditional CSS Module edits and Turbopack are not established by this profile. See docs/M07-Plan.md for scope and acceptance.


### 0.12.6 additive M07h/i compiler and configuration fidelity

- Next 16 launch selects the approved native compiler, never a silent substitute. Plain `next dev` and explicit Turbopack flags select Turbopack; explicit Webpack selects Webpack. The temporary native compiler root and dependency inputs remain bounded, with no arbitrary outside-root dependency resolution.
- A new Turbopack authored generation retires its old compiler and disposable build cache before serving current route requests. Mounted render/source evidence remains mandatory. Guest reload and runtime-state reset are allowed; old compiled output, request failure or a missing current-generation proof cannot satisfy a verified receipt.
- Only reviewed declarative configuration with compatible indexed sources may be materialized. Exact configuration input identity is pinned through review, launch, preview and guarded writes. Unknown/inherited/executable configuration, environment files, unsupported plugins, missing TypeScript compiler/type prerequisites, and changed/unreadable inputs fail closed. No package installation is authorized by preview approval. No custom build input may be silently omitted while a render receipt is marked verified. A terminal failed owned preview remains stoppable; successful owned-process retirement can clear a same-session draft-only recovery gate but cannot clear a pending or uncertain durable transaction. Existing wire 0.12 command schemas and single-file journals are unchanged.
- The acceptance matrix retains its previous Webpack/Vite profiles, extends both Next routers to native Turbopack and a bounded configured fixture, and tests native authored rendering independently of the instrumented preview. Exact-head CI establishes the tested profiles; arbitrary configuration or native runtime parity beyond the declared profile is not guaranteed.
