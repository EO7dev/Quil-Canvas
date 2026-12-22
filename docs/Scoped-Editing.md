# Change a design where it matters

Select an element in **Edit**, enter a width, height, padding or corner radius in whole pixels, then choose **Choose where to apply**. The last click saves to the project. **Cancel** leaves the files alone. **Undo size change** restores the previous file if its revision still matches. The source explanation is optional.

For example, suppose Checkout has two payment buttons using a shared 100 px default, plus a compact 70 px button. Reports uses the same default. Select the second checkout button and enter 130.

| Choice | Checkout widths | Reports width |
| --- | --- | --- |
| This instance | 100, 130, 70 | 100 |
| This page | 130, 130, 70 | 100 |
| Across the product | 130, 130, 70 | 130 |

Quil edits a parameter, default, shared style or JSX occurrence. It never enumerates and overwrites all visually similar buttons. Only available choices appear. A repeated data row cannot become an independent edit just because only one row is mounted.

## What works

- **React scopes.** The example uses a named component with a destructured numeric default forwarded directly to the matching inline style. Static direct calls in one page container can be isolated in the caller file. A named relative import can cross a file boundary. A page choice requires a single verified main or declared page container and matching sibling evidence. The product choice changes the default. Existing explicit overrides remain intact. Selecting an overridden caller can change that caller.
- **Local components.** For a simple private JavaScript function with no parameters and one native return, Quil can add an optional size parameter and pass it from selected static calls in one file. For other direct JSX slots Quil can add or update a literal inline size. A shared slot can affect every use and every breakpoint. The scoped edit does not infer isolation from sibling order alone.
- **Compiled widths.** A direct Tailwind width token in a literal class list can be replaced at the active supported breakpoint. The CSS Module path accepts one local class in a directly imported sheet. Emotion and styled-components support a direct static pixel width in a supported styled tag. The latter three edit the shared definition. Dynamic interpolation, composition, spread attributes, unverified selectors and complex cascades may leave no choice. Other properties do not have these compiler-specific rewrites.
- **Next.js.** Approve a plain Next 16 development script in a project with an existing local installation. The owned development server uses webpack. The local host creates a temporary source mirror, adds development instrumentation there and refreshes existing indexed files. App Router and Pages Router are tested with plain JSX. The preview excludes unindexed assets and data. Custom framework configuration, environment files, middleware, existing instrumentation, TypeScript configuration, Turbopack and attaching an arbitrary Next server are outside this profile. Restart after adding or removing files. The temporary directory uses the project's installed dependencies and is not a sandbox.
- **Coordination.** A paired studio can request size changes even when MCP is in observation mode. Visual writes and cooperative agent writes use the same file reservations, staging and recovery journal. The agent cannot invoke studio scope acceptance via an MCP tool. Raw proof and source stay out of the redacted mapping results.

## Safety and limits

The host recomputes eligible changes against current source for both the initial request and final choice. A selection, state, activation, revision, viewport or value change can invalidate the 30-second ticket. A failure never retries with a broader choice. Each save changes one source file. Undo is one step within the current preview. Closing the session loses that undo record. A successful save confirms disk persistence. Rendering and layout may still fail, so check the running app. There is no automatic rollback for layout errors.

The matcher supports a narrow set of static render trees. It does not infer arbitrary route membership, distinguish every dynamic invocation, or prove full cross-page coverage. Imperative DOM rearrangement and unobservable node reuse remain limits. Generated selectors are evidence only. Other application code and unsupported build transforms can invalidate assumptions. Use trusted projects.

## Reproduce

Use Node 24. After installing dependencies and building, set CHROMIUM to the local executable and run `npm run check:visual`, `npm run check:live-mapping`, `npm run check:states` and `npm run check:coordination`. For `npm run check:next`, set QUIL_NEXT_MODULES to an absolute node_modules directory with Next 16, React and React DOM installed. The integration tests used Next 16.5.3 with React 19.3.1. No Next dependency is required for Vite projects.
