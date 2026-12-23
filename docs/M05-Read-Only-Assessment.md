# M05 · Layout assessment and guarded sizing edits

This branch continues [M05](M05-Plan.md) and Stage A of [IXDE](IXDE-Plan.md). No new renderer, framework, source permission, model or M06 gesture/history work. The issue stays open until the release checks have been observed to pass.

## Implemented paths (not a test report)

- Read-only MCP layout queries are bounded to the selected mounted view. Fixed pixels, percentages, fill (100%), hug (fit-content) and auto are explicit intents; the rendered pixel result is separate from the authored value. The temporary stylesheet must restore the preview. Browser-resolved bounds and nonfixed CSS Typed OM evidence must match the proposal. Existing max/min constraints remain authored; a percentage/fill can resolve smaller than its nominal value under those constraints, and the measured size is shown.
- The local host issues a single-use, expiring scoped ticket only after a successful preflight. It resamples selection, viewport, state, mounted layout and loaded revisions before the coordinated source write. The ticket is bound to the sizing intent and source revision. Stale, clamped fixed sizes, new overflow, failed restoration or inactive rules cannot authorize the edit.
- Source persistence: direct static React style literals, scoped forwarding of a React style object, direct CSS Module declarations, the existing proven width-only Tailwind and static Emotion/styled-components adapters, and owned plain Next.js 16 Pages/App Router inline source. Existing numeric-only component props remain pixel-only; unknown/dynamic expressions and design tokens are refused, not converted. Percentages and keywords require explicit sizing mode. No new support is claimed for arbitrary utility generation, Next CSS Modules, third-party prop types, generic runtime CSS or arbitrary component trees.
- Independent grid alignment offsets and flex behaviour are inspected; arbitrary track rewrites, free layout movement and richer gesture commands remain in their existing milestones. An inactive rule has no measured outcome, and one checked mounted instance is never proof of every shared instance, state or viewport.
- Source save and render confirmation stay separate. Nonfixed post-save checking requires the expected computed CSS intent and its measured size at the original viewport, or reports unverified/different. Exact undo uses the existing single-file coordinator.

## Release checks

`npm ci`, `npm run build`, `npm test`, `npm run check:layout-release`, `npm run check:layout-performance`, `npm run check:visual`, `npm run check:inspection`, `npm run check:states`, `npm run check:live-mapping`, `npm run check:coordination`, `npm run check:runtime`, `npm run check:next`. Set CHROMIUM to a recent Chromium executable and QUIL_NEXT_MODULES to a Next 16 installation with compatible React/React DOM. The CI workflow pins the repository dependency lock, reports actual Next and browser versions and exercises both launch paths, styling profiles, state reset, breakpoint invalidation, reloading and byte-exact undo.

The 10,000-element benchmark measures p95 uncached context, fingerprint/recalculation, temporary local simulation, host context and complete MCP assessment separately (5 warmups, 100 local/30 host samples). It reports reference runner CPU/browser, values and target results. It does not claim a cached-write path or continuous gesture performance. Strict budget checking is enabled by QUIL_STRICT_LAYOUT_PERF=1.

The new browser tests are acceptance tests, not passing evidence until the actual run finishes. Do not mark the release complete on the basis of an earlier Windows ownership check.
