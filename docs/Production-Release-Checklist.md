# Quil Canvas production release checklist

**Status — Planning only.** The [demo checklist](Demo-Release-Checklist.md) remains the current milestone. This file records what to verify before distributing Quil to users. Creating it does not approve a release.

## Release record

| Field | Record for this candidate |
| --- | --- |
| Release owner and decision date | |
| Git commit, version, artifact digest | |
| Delivery path and Studio origin, if hosted | |
| Supported OS, Node, browser and framework versions | |
| Enabled features and explicit exclusions | |
| Test evidence, known issues and support contact | |
| Previous working version and rollback owner | |

Use a fresh copy per candidate. Mark a box only after recording the result, owner and evidence against the exact build. A failed or unverified required check means **HOLD**. For optional features, record why a check is inapplicable and verify the feature is disabled or excluded from release claims.

## 1. Define what users receive

- [ ] Choose the release channel and audience. Document first install, upgrade, removal, data retention and recovery.
- [ ] Compare the source checkout, packed connector and hosted Studio feature by feature. Test the artifact users actually install on a machine without the Quil repository.
- [ ] Confirm where edits land before the first write. The source Studio launcher creates a worktree by default. Practice and standalone connector workflows can edit the selected folder directly. Make direct editing explicit wherever it ships.
- [ ] Check that session commands, Code, screenshot capture and their dependencies exist on each advertised delivery path. Document missing capabilities in the UI and setup guide.
- [ ] Define the supported React/Vite configurations. Qualify Next.js versions, routers, monorepos and styling systems separately before advertising support.

## 2. Build and qualify the candidate

Run in a clean checkout with the candidate lockfile. Preserve logs without credentials, pairing links or private project data. Use disposable test repositories.

```sh
npm ci --ignore-scripts
npm ci --ignore-scripts --prefix practice
npm run build:connect
npm run check:package
npm test
npm run check:connect
npm run check:connect:browser
npm run check:editor
npm run check:code
npm run check:sessions
npm run check:orbit
npm run check:commands
npm run check:coordination
npm run check:ownership
npm run check:layout-performance
```

- [ ] Record pass, fail, skipped and retry counts. Investigate intermittent failures, including Code refresh and screenshot invalidation timeouts. Preserve the first failure and verify the fix with repeated runs.
- [ ] Run the relevant mapping, styling and framework suites for every advertised adapter, including `npm run check:next` if shipping Next.js support.
- [ ] Verify the minimum supported Node version and the latest supported patch on each advertised OS. Test clean installs, spaces in paths, missing dependencies, offline startup after setup and actionable failures for unsupported versions.
- [ ] Run a first-use walkthrough with a real project outside Orbit. A new user can connect, review the development command, edit, inspect the patch, undo and reconnect using only the published instructions.
- [ ] Record startup time, input responsiveness, peak memory and capture time against agreed budgets. Repeat with a large app, many artboards and a long editing session.

## 3. Protect the user's source and Git history

- [ ] Verify element-to-source mapping for shared components, instance overrides, responsive styles and supported states. Unsupported or ambiguous edits explain the issue and leave disk unchanged.
- [ ] Test preview, cancel, apply, undo and redo. Compare the exact files and changes on disk with Code, including formatting, line endings and unrelated edits.
- [ ] Exercise external edits during a save, stale revisions, renamed files, read-only files, denied permissions, disk exhaustion and interrupted writes. Recover without silently replacing newer work or leaving partial edits.
- [ ] Verify dirty and detached checkouts, worktree or dependency setup failure, duplicate launches and missing Git never silently switch to direct editing.
- [ ] Start two isolated sessions. Check the original branch and both worktrees after independent edits. Resume after shutdown and exercise crash recovery with an existing session lock.
- [ ] Verify checkpoints include only reviewed changes. Handle untracked files, conflicts, rejected commits and branch changes. Confirm the full session diff remains available after reconnecting.
- [ ] Refuse cleanup of active, dirty or unmerged sessions. Verify ignored secrets and unrelated files survive. Show a recovery path for abandoned worktrees.
- [ ] If submission ships, use a disposable GitHub repository to verify authentication, remote identity, target branch, rejected push, PR failure after push and retry without duplicate PRs. Confirm no automatic merge.

## 4. Verify visual review and recovery

- [ ] Compare the same route, state and viewport at desktop, tablet and mobile sizes. Confirm the original Git baseline survives checkpoints and resume. Label direct-mode launch baselines separately.
- [ ] Verify side-by-side and slider views against a visible change. Make clear that images compare the workspace and can include changes beyond the selected file.
- [ ] Change a file during capture and after display. Reject stale results. Exercise missing Chromium, broken routes, unavailable fixtures, missing assets, oversized projects, timeouts and repeated captures.
- [ ] Confirm a failed capture leaves code review and recovery usable. Check that temporary snapshots, browser processes and preview servers are cleaned up after normal and interrupted runs.

## 5. Verify security and privacy

- [ ] Test private link expiry, single use, wrong credentials, foreign origins, incompatible protocols, denied browser permissions and session revocation. A rejected request must leave project data inaccessible.
- [ ] Check project boundaries after root replacement, symlink changes and invalid paths. Verify local session file permissions and isolation between workspaces.
- [ ] Review what leaves the machine. Inspect logs, crash reports, network requests and temporary files for source, secrets, screenshots and pairing credentials. Document collection, retention and deletion.
- [ ] Audit packaged files, dependencies, licenses, release permissions and credential handling. Resolve release-blocking findings and record the artifact checksum.
- [ ] Test clean shutdown, browser closure and crashes on every supported OS. Verify owned child processes stop and externally attached servers remain running.

## 6. Qualify optional services only when enabled

- [ ] **Hosted Studio** — Verify real HTTPS deployment, origin pinning, redirects, permission denial, enterprise network restrictions and compatibility between old and new connector versions.
- [ ] **Claude Code or MCP** — Test live registration, reconnect, conflicting configuration, revocation and removal. Verify proposal and approval boundaries, stale drafts, rejected changes and manual editing when the agent is offline.
- [ ] **Accounts or paid plans** — Test sign-in, account isolation, entitlement changes, payment failures, cancellation, refunds and account deletion. Confirm a service outage cannot strand local edits.
- [ ] **Public npm distribution** — Verify scope ownership, publishing permissions, package contents and install instructions. Rehearse upgrade and downgrade with the actual tarballs before changing a public release tag.

## 7. Roll out and decide

- [ ] Assign a support owner and incident contact. Publish known limitations, troubleshooting instructions and a way to report problems without uploading a private project.
- [ ] Rehearse rollback to the recorded working version. Verify session metadata, uncommitted edits and recovery records remain usable. Document manual recovery if a downgrade cannot read newer data.
- [ ] Start with a limited pilot. Record the observation window and stop criteria before expanding. Stop distribution immediately for source loss, unauthorized access, unintended writes or failed recovery.
- [ ] Review pilot failures, unresolved defects and supporting evidence. Record the release owner's decision before wider distribution.

**Decision** — HOLD / GO  
**Owner and date** — __________  
**Blocking issues or exclusions** — __________  
**Evidence and rollback instructions** — __________

## References

- [Setup and design session commands](../README.md)
- [Connector installation and operating modes](../connector/README.md)
- [Earlier connector verification and open checks](Connect-Verification.md)
- [Studio workflows and Orbit scenarios](Quil-React-Studio.md)
