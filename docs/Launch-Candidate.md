# Qualifying a Quil build

Use a clean clone of the candidate. Run from the Quil repository with Node 24.11–24.x, npm, Git and Chromium. Set `CHROMIUM` to the browser executable. Record the exact reviewed commit in the [release record](Production-Release-Checklist.md) and keep that checkout pinned through the run.

```sh
git status --short
git rev-parse HEAD
npm ci --ignore-scripts
npm ci --ignore-scripts --prefix practice
npm run build:connect
npm run check:package
```

The package checker installs the actual tarball in a temporary path outside the repository, offline, without lifecycle scripts. It checks the package shape, CLI version and doctor output. Record the SHA-256 it prints alongside the Git revision. Set `QUIL_EXPECTED_SHA256` to that trusted value when checking a transferred tarball. Set `QUIL_PACKAGE_BROWSER=1` to additionally pair the installed CLI, open a disposable Vite app, verify imported styles and recover from a busy catalog scan.

## Choose the delivery path

| Start command | Where saves go | Available tools |
|---|---|---|
| `npm run studio -- "/path/to/app"` | Separate Git design worktree | Local controls, session history, supported comparisons and configured agent tools |
| `npm run studio -- "/path/to/app" --direct` | Original folder | Local controls and direct review, no isolated Git branch |
| `npm run practice` | Bundled practice files | Registered examples and local controls |
| Standalone local connector | Selected folder | Local controls including Globals, no worktree management |
| Hosted connector | Selected folder for supported operations | Restricted pairing. Globals and component source scans require local Studio. |

Use the worktree path for a first project. Confirm the branch in the approval panel before launch. If a catalog is stale, wait for the automatic read retries or use **Rescan project**. Review a changed launch plan again. A save with unverified rendering already wrote source. Inspect the diff and refresh the board before deciding whether to undo. Never submit the edit again to check its result.

## Release gates

Run **Launch candidate** on the exact SHA. Main pushes run Linux checks. Use manual dispatch with **platforms** enabled for macOS and Windows package coverage. A successful smoke test alone does not qualify those platforms. Also run Windows process ownership checks and verify permissions, case-sensitive paths, shutdown, worktree recovery and browser loopback access on every supported OS. Preserve first failures separately. The external project tests use pinned source commits, npm-installed dependencies and disposable test copies. The runner must have no deployment secrets.

Use a separate clean checkout for hosted builds. The second build replaces the local tarball of the same version. Set the variables for both packaging and qualification.

```sh
export QUIL_RELEASE=1
export QUIL_STUDIO_ORIGIN=https://studio.example
export QUIL_PACKAGE_BROWSER=1
npm run build:connect
npm run check:package
```

The test intercepts only the reserved https://studio.example origin. For deployment qualification, replace it with the actual approved HTTPS origin. Confirm the page consumes the link, pairs once, rejects wrong origins and wire versions, hides local-only actions, and handles expiry and revocation. Test an older client against the candidate and roll back both client and connector together. Never publish a test-origin build.

Before enabling an agent, use a disposable project with the chosen provider. Exercise declined access, expired credentials, cancellation, a failed behavioral assertion, diff review, merge and undo. Keep unverified integrations off the supported list.

## Pilot and rollback

1. Have first-time users open a clean sample from the instructions, identify where saves land, edit one item, check a second viewport, undo, stop and resume without coaching. Record failures, elapsed time, OS, browser and commit. Ask for consent before collecting diagnostics.
2. Stop expansion on lost edits, stale authorization, a protected override changing, or unrecoverable startup. Keep the worktree. Record the session ID privately and inspect Git status and the source diff. Redact pairing links, tokens, personal paths, private code and database URLs from reports.
3. Stop the connector, restore the last accepted artifact and Studio origin, verify its recorded digest, then pair again on a disposable project. Preserve user work separately before reopening an earlier session. Do not reset users' branches, clear journals or delete recovery files to make the old version start.
4. To remove a source installation, finish or export outstanding sessions first. Use the documented session cleanup command for clean, merged sessions. Retain unresolved work and backups. Removing the Quil checkout or uninstalling a standalone connector does not reverse edits made in an application.
