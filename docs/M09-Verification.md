# M09 · Local transaction verification

Initial tests covered [revision 59576bf3](https://github.com/EO7dev/Quil-Canvas/commit/59576bf3f062e0b08adea6c2b4b7331d3ea5d273) against [issue 9](https://github.com/EO7dev/Quil-Canvas/issues/9) on Linux x64 with Node 24.24.0. The [hybrid release gates](Hybrid-Acceptance.md) still apply. Public assisted Apply stays disabled until M08–M10 pass together.

## What can write

- **Native edits** use the project coordinator, including final authorization and dependency checks. Existing native history uses confirmed outcomes. The browser tests exercise real Vite saves, reloads, undo and recovery.
- **Reviewed edits** use a host-only handoff for one supported static edit in one existing file. The host consumes the exact M08 validation object. Copies, reused grants, changed plans and revoked sessions cannot authorize a write. Native and reviewed edits compete for the same reservation. Tests combine controlled inspection and render observations with real temporary files and the production writer. A receipt alone cannot verify the render. M10 still owns assisted history.
- **External review** never promotes through this handoff. The paired MCP fixture and browser preview exercise review without source mutation. Mixed batches cannot partially commit. No creation, deletion, multi-file transaction or arbitrary agent patch is enabled.

## Recovery rules

The host keeps private records under `~/.quil/transactions/<project hash>`. Versions 2 and 3 store full source snapshots, revisions, operation details and inverse inputs locally. Treat this directory as sensitive. No reusable validation grant is stored. POSIX project directories use owner-only access and new records use mode 0600. Checksums detect corruption. They cannot authenticate edits made by another process running as the same user. The journal caps records at 32 MiB and blocks new transactions at 4,096 receipts. There is no automatic archival. The writer reads originals up to 4 MiB and accepts candidates up to 512 KiB.

1. Reserve the canonical target, record intent, flush the journal and stage a sibling. Bind the staged file identity before filling it. Recheck authorization, dependencies, target identity and staged contents before capturing the target.
2. After a possible replacement, check status by transaction identity. Confirm saved bytes and the staged identity before publishing a receipt. A dropped response never authorizes a second replacement. A confirmed abort leaves history alone.
3. On restart, preserve a third revision, unreadable file, exchanged inode or malformed record. Even restored original bytes can be ambiguous after replacement. Keep mutations blocked and use the studio status check. If uncertainty persists, preserve the journal, stage and current source for manual comparison with project history. Never delete the record to force a retry. Older unversioned records retain their earlier revision-based checks and lack staged identity proof.

## Failure coverage

- [Coordination](../tests/coordination.mjs) exercises real temporary directories, link and inode swaps, mode drift, non-regular targets, partial writes, disk full, permission errors, rename failure, competing edits, expired reservations and older journals. Child processes receive SIGKILL at journal, staging, replacement, readback and receipt boundaries. Repeated recovery checks include newer source, restored original bytes and an identical replacement from another writer.
- [Commands](../tests/commands.test.mjs) and [validation](../tests/validation.test.mjs) cover stale dependencies, ticket substitution, revocation, disconnect, cancellation, lost replies, duplicate requests and restart. [Studio](../tests/live-commands.mjs) checks the lock after an unreadable save and a read-only status check after reopening.

## Concurrent saves in [961c9908](https://github.com/EO7dev/Quil-Canvas/commit/961c9908bc8488dc073e3c6894a6a3aab9f2ed77)

The M09 runtime uses version 3 records for new writes. Earlier records retain their original recovery rules. The separate desktop example writer is outside this change.

1. Probe same-filesystem hard links before moving the target. Refuse unsupported storage. Create a private sibling directory named `.quil-<transaction>.claim` and journal its identity. Move the actual target into `before`. Check its identity, ordinary permissions, ownership and bytes against the reservation.
2. Install the staged file with an exclusive hard link. A concurrent save occupying the name wins. If publication fails, restoration also uses an exclusive link to the displaced file. Neither operation replaces an occupied destination. If two external saves compete, the newer file stays at the source path and the earlier one can remain in `before`.
3. Check the displaced file again before cleanup. Check the published file before issuing a receipt. Unexpected changes block further writes. If recovery is required, preserve the claim directory alongside the source, temporary file and transaction journal. Compare all versions before manually resolving a conflict. Do not commit these private files to version control.

### Crash behavior and limits

A reader can briefly see a missing pathname between capture and publication. Before the durable installation marker, recovery can relink a displaced file into a vacant destination. After the marker, a missing path could mean an external deletion. Recovery then preserves the displaced file and blocks writes for manual review. A crash after linking can be reconciled by checking both names against the staged inode. A failure to restore exclusive access can also require manual recovery.

This protects against competing saves at the project pathname. It cannot lock unrelated processes, control writes through old descriptors after cleanup, prevent malicious tampering with the private transaction directory, or freeze dependency files. Linux x64 was tested. There is no power-loss or network filesystem guarantee. macOS and Windows require separate filesystem qualification. Windows skips POSIX mode handling and directory fsync.

The regression failed on the previous writer. A separate Node process now competes at the filesystem calls with in-place writes, rename, identical bytes under a different inode, deletion, creation during publication and two successive saves. The tests also inject unsupported hard links, denied installation, a write via a previously opened descriptor and process death around capture and publication. They assert preserved bytes, blocked mutations and absence of a false receipt.

An early browser run reproduced a reopen failure after an unreadable save. A staging link still existed at readback, so discovery rejected the source. The writer now retires that link before readback. When opening an authorized root, the host checks for a dead writer’s version 3 claim before indexing files. Fresh runtime tests reopen twice after SIGKILL both before and after the exclusive link. A live writer retains its pending record.

**Final local rerun on 961c9908** passed the build and 227 tests on Linux x64 with Node 24.24.0. These included 190 unit tests, 16 coordination cases, 15 selected live and hybrid browser cases and 6 visual editing tests. None were skipped. Browser checks used the same offscreen Chromium adapter described below. The earlier matrix and benchmark results apply only to the initial revision.

## Initial local results at 59576bf3

The TypeScript and production build passed with `npm run build`. Browser runs used Chromium 156.0.8078.159 through an offscreen Electron launch adapter in place of a standalone browser executable. The adapter was local only. Assertions, timeouts and performance targets were unchanged. The selected Vite suites ran serially. An earlier parallel Vite run timed out during reopen with an optimizer 504. The isolated case and subsequent serial run both passed.

The strict 10,000-element test missed the host context p95 target on one run at 50.10 ms against 50 ms. The unchanged repeat met all five targets, with host context at 32.98 ms and full assessment at 52.62 ms. One passing repeat does not establish a stable performance margin.

| Local suite | Passed |
| --- | ---: |
| npm test | 190 |
| Coordination and crash recovery | 13 |
| Selected live commands and hybrid browser workflows | 15 |
| Vite instance padding, width and literal text at 390, 768 and 1440 px | 9 |
| Vite page padding and width at 768 px | 2 |
| Strict layout benchmark on repeat | 1 |
| Runtime, states, command preview and layout | 33 |
| Visual scopes, undo, cancellation and drift | 6 |
| **Total distinct checks** | **269** |
