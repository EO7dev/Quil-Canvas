# Quil Canvas delivery plan

**First milestone** — A client opens a trusted React project from a desktop browser, compares two states, edits one branch, checks Default and undoes the change. They can repeat the session without help. Use a private build for demonstrations. Keep repository access, dev processes, source writes and agent permissions local.

## Order and release decisions

| Stage | Work | Evidence needed to advance |
| --- | --- | --- |
| Demo | D01 with an existing local package | A recorded manual edit, refused unsafe edit, undo and reload on a representative app |
| Private pilot | D02 and D03, then D04 using the same candidate | A real HTTPS session with one supported browser, one real agent and one supported OS. Record exact versions and limitations |
| Wider release | D05 on every advertised platform, D06 with a limited test audience | Clean installs, compatible updates, recovery drill and a signed-off release record |

Build D01 and D02 in parallel once the studio protocol is fixed. D04 and D05 can start with a local package. Repeat pairing on the actual deployed origin before qualifying a platform. Keep the last working studio version available until old connectors have been tested with its replacement.

## D01 · Production editor UI/UX

**Owner** — Editor engineering and product design.

1. Start in Preview with interactive navigation, connection status and a single Design toggle. Surface missing Node, blocked scripts, unavailable app, indexing and reconnect states with a next action.
2. In Design, keep the route list visible and searchable. Open one route at a time with a fixed grid grouped by state and viewport. Add state filters and a temporary comparison from another route. Preserve selection, scroll and zoom when safe. Keep offscreen frames virtualised.
3. Select an element directly in its artboard. Show its source and available operations in a contextual inspector. Preview drag and keyboard changes, commit once and cancel with Escape. Show state ownership before commit. Require explicit approval for shared changes. Offer an agent request to separate a shared binding if a user needs a state-only edit.
4. Distinguish preview, saving, saved, visually verified, conflict and recovery. Keep unsaved intent visible after stale evidence. Never retry an uncertain write automatically. Include undo, redo, keyboard navigation, visible focus, reduced motion and readable contrast.
5. Add a collapsible agent panel for connection, current selection, scoped requests, review and external updates. Preserve editing when the agent disconnects.

**Acceptance** — Test discovery, compare, isolated save, shared refusal, agent edit, conflict, recovery and undo. Record time to first edit, dropped frames and peak live frame count on a large project at desktop widths. With five pilot participants, target four completing the first edit and undo unaided. Treat this as a proposed usability target.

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
