# Quil component and motion engine

Studio includes playback controls and source tracing for locally launched, instrumented projects. Animation authoring remains headless. Source changes and preview playback are separate operations. A source receipt says which bytes were saved. Render verification remains a separate step.

## Using Studio

Select an element in Edit mode. **Play animation** first looks for supported animation handles. With no live handle it looks for one compatible Motion definition at the selected anchor. Playback exposes pause, resume, replay, reverse, a position slider, 60 fps stepping, speed, loop, solo and reset. A live track controls an existing clock. An isolated preview plays a reconstruction. The older Pause motion action remains available for a quick native pause.

**Trace values** requests bounded, site-level scalar samples through the authenticated preview bridge. The probe observes a presentation expression when the app itself evaluates it. No project function is invoked to answer an inspection request. The preview transform preserves the returned value and runs only on direct JSX sources with known offsets. Runtime samples may include multiple renders and repeated mounts. They are observational only. Dynamic data never grants write permission.

Activate a registered offline scenario to capture the before state and its verified endpoint. **Play transition** replays those frames without invoking the provider again. Capture is scoped to the current activation, route, viewport, scroll and colour scheme. Duplicate identities, hidden nodes, active animations and private or unsupported content can leave gaps. The recorder matches unique visible leaf markers and retains entering and exiting visuals. The default interpolation is a 300 ms approximation. Replay cannot recover arbitrary intermediate physics from endpoints.

## Connect an editor

Import `componentTools` and `motionTools` from `src/engine/inspection/component-tools.ts`. Supply the Studio runtime, its current session, the live inspection bridge and the selected instance. Create a new client for each mount. Enter edit mode and select the element using the existing inspector. Do not send a DOM node, a file path or a CSS selector as authority.

```ts
const client = componentTools(runtime, session, inspection, instance)
const view = await client.describe()
if (view.geometry && !view.reduced) {
  const simulation = motionTools.simulate(
    { scale: 1 }, { scale: 1.1 }, { duration: 0.18, ease: "easeOut" }
  )
  await client.open({ target: view.geometry.target, simulation })
  try {
    await client.send({ op: "play" })
    const sample = await client.send({ op: "seek", ms: 90 })
    drawInspector(sample.geometry)
  } finally {
    await client.send({ op: "dispose" })
  }
}
```

The example uses an explicitly supplied baseline. For an existing definition, take the literal target from the selected motion row, e.g. `props.whileHover`, and check its transition. A dynamic expression or missing baseline requires more evidence. A reconstructed effect runs in a script-disabled sandbox iframe inside an inert closed shadow tree. It receives a bounded visual copy made from text, selected computed styles and supported SVG shapes. No application nodes, input values, event listeners or URL attributes are copied. The overlay host is visible to DOM observers. The renderer approximates fonts, backgrounds, inherited layout and clipping. It excludes media, canvas and private areas. It never dispatches input events. Do not use a simulated result to certify application behaviour.

### Transport

| Operation | Input and behaviour |
| --- | --- |
| describe | Returns layout in offset-parent CSS pixels, visual viewport bounds, transform chain, scroll, resolved icon dimensions, active CSS candidates, ARIA links, OS motion preference and browser tracks. SVG layout may be null. The unopposed field requires a single directly matching declaration with computed agreement and readable rules. |
| open | Pass a fresh geometry target and explicit targetIds from describe, or a simulation. Scopes are track, element, component subtree and artboard document. Infinite timelines require windowMs. Start paused. |
| play, pause, resume, replay, reverse | Replay renews the epoch. Reverse changes direction from the current cursor. Reduced motion blocks continuous playback. |
| seek, step, sample | Seek uses ms. Step uses signed frames and positive fps. Sample reads the current cursor. Await each command and coalesce pointer moves. |
| rate, loop, solo | Use factor 0.1, 0.25, 0.5, 1 or 2. Use enabled with optional fromMs and toMs. Supply a track ID or null for solo. |
| reset, dispose | Restore captured native time and running state where the handle is still owned. Cancel temporary effects. Both close the group. If cleanup fails, retire the frame. |

The guest owns animation handles. A verified offline case provider may supply `motionControls`, a WeakMap from element to a disposable public Motion controller with time and duration in seconds, speed 1, running or paused state, play and pause. Never hand over a business callback or a live payment workflow. Unregistered JS animation state remains observational. The bridge binds requests to the active document and route. The client serializes actions and tracks playback ID, epoch and sequence. On timeout inspect the group again or reset the selection. Avoid retrying reverse automatically.

### Source operations

```ts
const scan = await client.source({ op: "scan", kind: "icon", icons: true })
if (scan.state !== "indexed") throw Error("Index unavailable")
// chosenId comes from explicit source selection in the current index.
const icon = scan.rows.find(row => row.id === chosenId)
if (!icon || !scan.icons?.includes("Check")) throw Error("Choose a current export")
const plan = await client.source({
  op: "plan", version: scan.version,
  edit: { id: icon.id, scope: "site", action: "swap", value: "Check" }
})
if (plan.state !== "planned") throw Error("Review unavailable")
const approved = await reviewDiff(plan.file, plan.spans, plan.impact)
const receipt = await client.source(approved
  ? { op: "commit", token: plan.token, confirm: true }
  : { op: "cancel", token: plan.token })
```

Use `await client.trace(row)` for the lexical trace and render observations on a selected component. A scan row carries steps, reasons and possible values for dynamic presentation props. The graph follows lexical bindings, forwarded props, named imports, destructuring, object and array access, simple pure return expressions, operators and alternative branches. Cycles, arbitrary callbacks, unsupported imports and ambiguous callers produce uncertainty. Treat every inferred value as a candidate.

### Grouping source changes

Supply an edits array in place of edit. The transaction requires one index version, one proposal token and one explicit confirmation. Inspect every entry in plan.files. Each contains a file, scope, impact and spans. Legacy top-level proposal fields describe only the first file. One request can include up to 32 edits. Overlapping ranges, multiple insertions at the same offset and stale inputs fail before replacement. The complete candidate for each file must parse.

```ts
const plan = await client.source({
  op: "plan", version: scan.version,
  edits: [
    { id: glyph.id, scope: "site", action: "swap", value: "Check" },
    { id: ink.id, scope: "token", action: "set", value: "#16161a" }
  ]
})
if (plan.state === "planned" && await reviewAll(plan.files)) {
  await client.source({op:"commit", token:plan.token, confirm:true})
}
```

The coordinator acquires its existing exclusive pending journal and records original and proposed bytes privately. It checks the source set and runs the shared compare-and-replace writer. Rollback proceeds in reverse order. On restart, an interrupted group is reverted only if every file still has its recorded original or candidate bytes. A third revision blocks recovery and remains intact. This provides recoverable multi-file changes. Filesystem observers can still see intermediate renames. After a successful batch, one history ticket reverses the set. A refreshRequired flag asks the client to reload the catalog before a new edit.

The application supplies drawInspector, reviewDiff and chosenId. Scan pages contain up to 100 rows. Use start and the initial version for subsequent pages. Filter by kind, search or the nearest native anchor. A shared anchor identifies candidates only. A site edit affects every render of that JSX call. Never present a repeated component as a unique runtime instance. Display the exact spans, file and scope before commit. Impact is static and can miss runtime consumers.

Use status with the original token after a lost reply. A saved result includes the transaction, source version, render status and available undo or redo tickets. Undo and redo require their own current ticket and confirm true. Latest plan wins, with a 60 second lifetime. The session retains up to 20 history items per direction and a bounded recent result cache. Rescan after a save. Re-establish runtime identity after reload. The existing coordinator owns compare, journal, replacement and disk readback. An uncertain result must be reconciled before further editing. History tickets do not survive a restart.

## Supported operations and gaps

| ID | Implemented | Remaining boundary |
| --- | --- | --- |
| LC01 | Lexical imports, aliases, namespace access, named relative re-exports, installed ESM icon names, authored and computed SVG data | Dynamic imports, arbitrary wrappers, package aliases and inherited provider values lack authoritative tracing. |
| LC02 | Site swap, collision handling, size, dimensions, stroke, fill, colour, absolute stroke width, ARIA and transforms | Barrel swaps and unknown exports refused. No automatic accessible-name redesign. |
| LC03 | Literal class replacement, SVG transform and supported motion recipes | No automatic wrapper introduction or guaranteed override of an ancestor rule. |
| SH01 | Local component owners, named barrels, CVA calls, primitive parts and slot evidence | Custom resolvers, arbitrary wrappers and complete registry provenance remain open. |
| SH02 | Static axes, defaults, compounds, choice edits for traced destructured props, variant class leaves | Computed options and ambiguous factories lack edit authority. |
| SH03 | Candidate composition, class helpers, browser evidence and computed CSS | No universal Tailwind merge or cascade proof. Layers, inaccessible sheets and nesting may be incomplete. |
| SH04 | Scoped custom property declarations and transitive reference files, token literal edits | Consumer lists are conservative. Dynamic themes and cross-route override protection need separate verification. |
| SH05 | Explicit site, definition, variant and token scopes with one-file history | Grouped source transactions support multiple files. Automatic page forks and per-mount overrides remain outside this scope. |
| SH06 | Primitive metadata, portal links, focus and existing verified offline scenario integration | No arbitrary state mutation, recursive portal ownership or automatic fixture authoring. |
| FM01 | Trigger discovery, hooks and browser, opt-in Motion, reconstructed and observe modes | Arbitrary JS-driven work is opaque. |
| FM02 | Layout and visual samples, transform chain, SVG and transient flags | No universal inverse projection for clipping, perspective or transformed SVG. |
| FM03 | Transport above, multi-track preflight, reset and stale guard | Isolated scenes are local to one frame. There is no cross-document master clock. |
| FM04 | Literal target and transition editing, add/remove/channel operations, recipes, keyframe helpers | Conversion requires a supported intrinsic in an explicit client module and an existing motion import. No insertion of client directives. |
| FM05 | Named variant leaves, orchestration settings, schedule and sequence helpers | No arbitrary callback timeline rewriting or automatic parent-child choreography extraction. |
| FM06 | Lexical hook edges, numeric maps, spring parameters, bounded gesture and viewport props | No automatic scroll, drag or business-handler invocation. The spring sampler is an estimate. |
| FM07 | Layout and presence settings, matched endpoint projection, enter/exit plans | Automatic capture covers verified offline fixture activations. Unregistered business actions remain outside capture. |

For set use key and value. For choice use the traced axis and an exact option. For class supply the old token as key and replacement as value. For classes pass path [axis, option] at variant scope. For channel, add or remove pass a trigger key and path [channel]. For a named variants definition use channel and path [label, channel]. For useTransform use range with [domain, range]. For recipe choose a name from motionTools.recipes. Use motionTools.keyframes, schedule, sequence, map, spring, project and between for drafts. Sequence inputs use seconds inside transitions and milliseconds for offsets. The between helper checks matching context labels and unique keys. Those checks confer no write authority.

## Failure checks

A temporary editor state is never evidence of persistence. Losing the selection or changing the document retires its transport group. If playback fails, inspect the source and clock again before trying a different driver. Reduced motion blocks continuous preview. Group journals remain separate from visual proof. The component tests interrupt a real child after the first file replacement, then exercise restoration and refusal on a third revision.

## Verification

Run npm ci --ignore-scripts, then npm run check:components. Set CHROMIUM to the local Chromium executable when required. The default browser checks use an owned Vite project, actual Studio MessagePort controls, a two-file history cycle and a copy of Orbit Finance. Run node --test tests/states.mjs to exercise automatic capture and replay with owned and externally connected previews. The optional paths below enable extra browser cases. Keep them outside authored projects.

- QUIL_SHADCN_FIXTURE points to a directory with package.json, installed node_modules and the [upstream Button](https://github.com/shadcn-ui/ui/blob/main/apps/v4/registry/new-york-v4/ui/button.tsx) as button.tsx. The test pins its SHA-256, rewrites the cn import in a disposable copy and supplies a local clsx plus tailwind-merge helper. It exercises a real Radix Dialog. This is an integration harness, not the complete upstream site.
- QUIL_COMPONENT_NEXT points to an installed node_modules with Next 16, React, React DOM, Framer Motion and Lucide. The tests cover App Router with Turbopack and Pages Router with Webpack. Immediate undo at server paint must reach the hydrated original icon. The preview gives a newly served iframe a bounded opportunity to start its generation watcher before replacing the Turbopack compiler.
- Run node --test tests/*.test.mjs for the wider unit suite. Browser suites require the built connector. The source index currently caps analysis at 512 authored files and 8 MB. It is synchronous when cold. The API is local-only and has no new MCP or hosted write surface.

Treat this as an integration build. Full upstream applications, Next Learn, monorepo consumers, all router/bundler combinations, cross-route render verification and latency budgets remain release checks.
