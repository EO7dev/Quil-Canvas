# M08 validation and local verification

Tested code and tests at [3829b45](https://github.com/EO7dev/Quil-Canvas/commit/3829b45354cb9b16943c7a8a92968af575a02655), based on [21e835a](https://github.com/EO7dev/Quil-Canvas/commit/21e835a18cb1bf462c207068cd34cb13e58cdabc). See [issue 8](https://github.com/EO7dev/Quil-Canvas/issues/8) and [release gates](Hybrid-Acceptance.md).

## Using validation

Follow [hybrid setup](Hybrid-Editing.md). For a single instance with a direct inline style, try a literal condition such as `const regular = true` and `width: regular ? 180 : 90`. Add a protected height, request width 204, review the returned offsets and literal replacements, then choose **Validate reviewed diff**. The host rechecks the complete candidate, active branch, source, scope, dependencies, protected values and simulated layout. Validation lasts at most 30 seconds and ends with the underlying draft. The approval digest identifies the exact review. The ticket stays in the host. This action writes no source and creates no history entry.

Native live edits, undo and redo use the existing command serializer and coordinator. M08 checks the original and transformed syntax and exact bytes, then consumes its grant at the guarded write boundary. A saved native result names the viewport, target and scope when evidence is available. After a failed check, repair the app or return to the original view and choose **Verify again**. The original receipt stays attached. A new edit needs new authorization.

## Local runs

Linux x64, Node 24.24.0, Chromium 156.0.8078.159 through Electron headless via a local Playwright launch adapter. The adapter supplied offscreen pages because standalone Chromium was unavailable. It is outside the repository. No test assertions or deadlines were relaxed. No Actions result was used.

| Run | Passed |
| --- | ---: |
| npm test, including the real paired MCP SDK stdio client with controlled inspection replies | 186 |
| Command preview, coordination, runtime and states, including owned and attached Vite | 36 |
| Selected live commands and hybrid browser cases | 13 |
| Layout tests | 4 |
| Vite instance matrix for padding, width and literal text at 390, 768 and 1440 CSS pixels | 9 |
| Vite page width and padding, explicit override and other route at 768 | 2 |
| Strict 10,000-element layout benchmark | 1 |
| Distinct checks | 251 |

The TypeScript and production build passed. The benchmark measured p95 in milliseconds. Local context was 0.8, fingerprint 0.5, impact 15.5, host context 36.0 and host assessment 70.6. Each met its existing threshold. The suites ran in stages. Repeated targeted runs count once. An early reload test exhausted the adapter's two pages. Providing more independent pages fixed the runner and the width case passed with the original assertions.

## Evidence by outcome

| Scenario | Source and history | Validation and render |
| --- | --- | --- |
| Baseline dependency regression | A native padding change from 16 to 26 persisted once. The test changed app.css during verification. | Before the fix this incorrectly returned verified. With M08 it returns saved-unverified and VERIFY_FAILED. Restoring the dependency and rescanning verifies the same receipt with one journal entry. |
| Static assisted and protected intent | Width 180 to 204 was reviewed. Height remained 64. Disk and mounted width stayed at the baseline. | The studio received validated. The agent received review-only. The ticket was absent from both responses. |
| Invalid or unsupported proposal | Extra code, hidden branch changes, substituted properties, duplicate edits, stale source and wrong scope produced no save. | A dynamic condition, unproven caller or multiple changed intents cannot receive an approval digest. A separate feature plan stays inert. |
| Native success | The Vite matrix checked exact saved source and independently loaded pages. Save, undo and redo produced one journal record each. | Fresh markers, dependency revisions, computed values or literal copy, and protected controls were checked. The page case retained the explicit override and the other route. |
| Broken rebuilt module | Syntax error, thrown exception, missing target marker and stale loaded revision each followed a real native save. | Each retained the saved file, transaction and one undo entry. The fault was injected into the browser module response, never into the authored file. |
| Misleading pixels | A sibling shifted after save. A temporary sheet then masked incorrect inline padding. | Both checks withheld verification. Removing the sheet and correcting the live view verified the same receipt. The journal remained byte-identical. |

## Remaining release evidence

- Automated hybrid validation covers one changed base property with protected values on a unique target. Unknown reach, dynamic conditions, mixed changes without joint layout proof and cross-file work stay review-only. A static literal predicate or a directly bound primitive constant is supported. No application code runs to infer branch reach.
- Hybrid persistence and durable history remain gated on M09 and M10. The private handoff and receipt rejection are tested. There is no production assisted write or end-to-end assisted post-save result yet. Older journals without current controls cannot establish fresh strict verification after recovery.
- Coverage is limited to the observed view. The guest checks the rebuilt target and projected sibling geometry. Page groups check affected values and explicit overrides separately. CSS can verify a fresh matching stylesheet in the same document. Source module edits require a fresh document. Active scenarios and uncertain or masked views are withheld.
- Missing provider evidence and below/at/above breakpoint outcomes were injected in the verification unit test. Automatic cross-state and breakpoint traversal, complete dashboard qualification, a full paired-client assisted save on an attachment, and independent application restarts remain open. The Vite matrix reloads fresh pages on the existing server.
- The full Next.js/compiler matrix, other M07 cells, Windows and macOS were not run. Keep issue 8 open for outstanding release evidence.
