# M01 · Project engine delivery plan

[Parent issue #1](https://github.com/EO7dev/Quil-Canvas/issues/1) · [Engine contract](../contracts/Quil-Engine-Contract.md) · [Typed ports](../contracts/Quil-Engine-Contract.d.ts)

The [v0.4 browser plan](Browser-Local-Plan.md) extends this original Electron milestone to the local Node host.

## User journey

Choose a local folder, inspect the candidate applications and warnings, select a workspace and resolve package manager conflicts. Review the technologies, potential pages, components, state hints and transitions before deciding whether to run the app. Discovery leaves the application untouched. Keep the bundled example available separately.

A page is a route template. A visited URL is one instance. A state describes a possible view of a page or component. A transition describes motion over time. Keep one live view by default when M02 arrives. Avoid generating a frame for every combination. Later scenario recording should be opt-in and local, with secrets and destructive operations excluded.

## Architecture and migration

The desktop owns native selection, grants and filesystem access. The registry owns workspace metadata, a revisioned source index, dependency edges and change subscriptions. Static adapters supply hints. The mapper consumes a selected snapshot. Preserve the existing exact-source checks, receipt journal, undo, protected geometry and three-scope consent.

Replace session-only project identities, path-only file identities and demo-only entry points at the registry boundary. Preserve legacy adapters behind that boundary. A static route list cannot establish authorization, a complete consumer set or responsive ranges. M02 owns launch, attachment, route observation and playback. M03 owns live state, geometry and animation evidence. M04 resolves properties. M05–M10 must verify actual conditions, constrain edits and coordinate writes before generalizing the existing narrow profiles.

## Delivery order and acceptance

### 1. Define the v0.3 project contract

- Specify discovery, explicit selection, description, capabilities, file resolution, inventory, watching, rescan and close. Preserve v0.2 consent and one-file writes.
- Separate durable workspace identity, session grants, index generation and downstream edit context. Keep privileged methods out of renderer IPC.
- Type-check a consumer. Reject cross-kind IDs and document stale revisions, unsupported input and recovery.

### 2. Separate project, workspace and file identities

- Keep stable workspace identity across reopen at the same location. Issue new opaque access and file IDs for new sessions.
- Distinguish identical basenames across folders. Retain exact bytes, UTF-8 BOM, newline information and revision. Reject lossy decoding.
- Try old IDs after reopen, sibling IDs, duplicate basenames, malformed bytes and a file replaced between discovery and read.

### 3. Enforce desktop folder grants and IPC boundaries

- Choose a folder with Electron. Validate sender, frame, origin, argument types and lifetime. Return only catalog data to the studio.
- Limit reads to authorized canonical regular files. Reject traversal, escaping links, special files and revoked grants without disclosing content.
- Exercise cancellation, foreign senders, malformed messages, root replacement and symlink swaps. Leave the demo usable after failure.

### 4. Discover workspace applications without executing code

- Read manifests, npm and Yarn workspace declarations, pnpm workspace files and lockfiles. Identify candidates, script names, dependencies and missing prerequisites.
- Require explicit app selection and explicit manager choice on conflict. Preserve unsupported candidates and shared package boundaries.
- Test a monorepo, missing and truncated manifests, malformed patterns and conflicting managers. Assert no install, launch or project mutation.

### 5. Report technologies and capability limits

- Identify React/Vite, other framework candidates and relevant routing, styling, state and motion packages from static evidence.
- Expose warnings for missing packages, unrecognized combinations and unsupported runtimes. Reserve rendering and editing claims for later proof.
- Exercise mixed stacks and absent installs. A package declaration or script name alone must never grant source writes or execute config.

### 6. Build a bounded incremental source index

- Index eligible source and build dependencies. Skip generated output and dependency trees. Cache parse facts by file revision and reconcile additions, changes and removals.
- Yield during large scans, bound resources and prevent partial or closed scans publishing. Revalidate source on authoritative reads.
- Test unchanged reuse, rapid saves, deletion, parser failure and invalid encoding. Keep invalid data out of active mappings.

### 7. Track dependency edges and potential component consumers

- Resolve supported local imports and exports. Track reverse dependencies, component declarations, call sites and candidate page reachability.
- Represent unresolved aliases, lazy boundaries and shared packages as uncertainty. Never treat a static consumer count as edit authority.
- Test aliases, cycles, repeated JSX, same-named components and unresolved imports. Invalidate dependants after an edit.

### 8. Index pages and preserve route templates

- Index literal React Router JSX and supported object declarations, nested layouts, relative and dynamic paths, index routes, wildcards and lazy boundaries.
- Keep page definitions distinct from observed URLs. Accept explicit manual locations, retain across rescans and never navigate during discovery.
- Test duplicate patterns, optional parameters, query/hash views, computed paths and protected routes. Show unresolved evidence without evaluating guards.

### 9. Watch files and reconcile project lifecycle

- Notify revision changes or request rescan on loss, rename or overflow. Provide unsubscribe. Serialize conflicting scans and invalidate stale evidence.
- Read through missed events. Close must stop new work, drain pending writes, release resources and suppress late callbacks.
- Exercise real modification, atomic replacement, watcher interruption, dropped events, permission denial and repeated open/close. Verify recovery after repair.

### 10. Connect the project registry to source mapping

- Supply the existing mapper with the selected workspace, authorized inputs and generation. Retain exact transform, caller and CSS checks.
- Reject out-of-scope source requests and stale snapshots. Invalidate on rescan or close. Keep the existing demo and direct mapper working.
- Exercise an actual Vite mapping, external edit, stale selection and reopen. Compare project and file identity and rerun existing regression tests.

### 11. Discover state and animation evidence conservatively

- Record conditional rendering, variants, pseudo-states, attributes, stories and supported CSS motion declarations with source evidence.
- Mark detected states as hints. Separate states from transitions. Do not invoke callbacks, replay interactions or persist credentials.
- Test dynamic predicates, unknown expressions, malformed styles and animation declarations. Preserve inspection of unaffected evidence.

### 12. Build conservative shared-component profiles

- Combine catalog identity, potential uses and page context with trusted mounted evidence. Retain separate checks for source slots and protected uses.
- Reject mismatched project, generation, identity, missing consumers and ambiguous coverage. No static profile may authorize persistence by itself.
- Exercise missing routes, duplicate IDs, repeated components, changed conditions and foreign evidence. Preserve the three scope choices, cancellation and revalidation.

### 13. Verify M01 against independent projects and failures

- Run the public discovery and selection path on independent React/Vite sources. Record versions, fixture provenance, platform, counts and exclusions.
- Compare file snapshots and process/watcher counts across repeated cycles. Verify no project scripts, installs or config evaluation. Include real filesystem and desktop boundaries.
- Run build and regression checks. Record failures before fixes and prove recovery. Distinguish unavailable platforms, partial input copies and unverified runtime capabilities.

## Exit gate

Require structured failures with an actionable next step. Exercise the failing boundary, compare exact bytes and verify recovery. Report unsupported cases and platform gaps. Never infer a working runtime from discovery. M01 completion enables M02 work. Gate A also requires the launch and attachment tests in #2.
