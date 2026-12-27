# Quil Connect · npm delivery plan

The hosted studio remains the shared editor. One foreground Node 24 process owns one authorised workspace. The user runs the versioned npm package from a trusted directory. No desktop installer, background service, automatic project dependency changes, global npm install or agent-driven bootstrap. The existing M01–M10 engine remains authoritative.

| Module | Delivery and acceptance |
| --- | --- |
| C01 | Start the existing runtime independently of any agent. Pin the canonical root, prevent duplicate connector ownership, handle startup failures, expiry, signals and cleanup. An agent exit must leave the editor usable. |
| C02 | Accept the configured HTTPS studio or an explicit local test studio. Open a private single-use link. Bind loopback, origin, wire and connector protocol. Reject mismatches, replay and expired credentials. Never pass studio credentials to agents. |
| C03 | Current folder by default, explicit path for another project. Refuse unsafe roots, moved directories and invalid workspaces. Keep existing application selection for monorepos. No implicit project launch. |
| C04 | Optional project-local Claude Code registration plus a stdio bridge for other clients. Keep registration explicit, avoid overwriting existing configuration, isolate sessions and preserve manual operation on failure. No agent write tools. |
| C05 | Read-only project readiness and contextual instructions. Identify missing dependencies or ambiguous setup. Require approval for scripts, dependency installs or repository edits. Recheck through studio discovery and launch review. |
| C06 | Reuse registry watches, cursor, rescan, evidence invalidation, conflict and journal handling. Verify edits, additions, deletes, stale identity and recovery without a second writer. |
| C07 | Build a separate, precompiled npm distribution with a narrow file list, licenses, no install hooks and no Electron. Test the packed artifact from a clean directory with npm offline. |
| C08 | Explicit version selection, protocol negotiation, upgrade and rollback between stopped sessions. Never update during a save, trust arbitrary update feeds or silently downgrade incompatible journals. |
| C09 | Local build, engine regression, packed CLI, HTTP and MCP boundary tests, browser smoke and release checklist. Distinguish Linux evidence from outstanding Windows, macOS, deployed HTTPS, live agent and registry checks. |

Release only after inspecting the tarball, verifying npm ownership, securing the production origin, checking real agent consent and testing supported platforms. No npm publish or customer deployment as part of this implementation. Track results in the connector verification record.

## Operating contract

Use [the package instructions](../connector/README.md). The current checkout accepts one package.json root per process and supports a workspace root with app selection inside the studio. Discovery preserves the engine's workspace and dependency limits. Static checks are hints. No script or installation is authorised by a package name, a successful preflight or an agent's claim.

- **Frontend.** A private test build serves its own test UI or an explicitly trusted HTTPS UI. A release build pins the HTTPS origin and omits studio HTML. No fallback to another origin. The studio consumes a fragment once, clears browser history and checks local network permission where supported. Never log a link or send it to an agent.
- **Workspace.** A private record in the user's home directory claims a filesystem identity. Normal stop removes that record. Crash recovery is deliberately manual for a stale lock. The connector protects exact duplicate roots, not overlapping ancestor and child grants or independent file writers. It reuses the engine's existing journal.
- **Agents.** The user opts in per launch. The per-user relay is installed by content hash outside the project. A fresh loopback challenge authenticates both endpoints for each session. The registry record contains an ephemeral credential, so local account isolation is required. A different application running as the same user is outside this boundary. Browser tokens and agent credentials are separate. No terminal or general-purpose subprocess interface is exposed to the browser.
- **Updates.** Package selection and rollback happen only between stopped sessions. No background updater. Version metadata checks are manual and informational. Project dependencies and agent executables are supplied by the developer. The connector does not install Node or act as an environment manager.

## Build and qualification

1. Use a clean checkout, Node 24.11+ in the 24.x line and the locked dependencies. Run `npm run check:connect` for a local candidate. Run `npm run check:connect:browser` with CHROMIUM set to the browser executable.
2. Run the full unit suite, coordination suite and existing local and hybrid browser tests. Test failure to obtain network permission and subsequent explicit permission.
3. For a staging candidate set QUIL_RELEASE=1 and QUIL_STUDIO_ORIGIN to an approved HTTPS origin, then run `npm run build:connect`. The studio deploys separately from dist/index.html. Never deploy the workspace root or all of dist as a public directory. Check that overriding the pinned origin and switching to local mode are refused.
4. Set QUIL_TEST_STUDIO to the same origin and run the connector browser check. The reserved origin https://studio.example uses a Playwright HTML fixture for offline testing. A real staging check must use its actual origin.
5. Before publishing, verify the registry scope, package contents, notices, immutable version, distribution rights, provenance and recovery on clean platforms. Run Windows and macOS installation, launch, permissions, ownership, signal cleanup and upgrade tests. Verify a real Claude Code registration, reconnection and removal with the user's approval. Run the hosted frontend with a supported desktop browser and its actual permission prompts.

See [local verification](Connect-Verification.md).
