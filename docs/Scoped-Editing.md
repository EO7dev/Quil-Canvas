# Change a design where it matters

Select an element in **Edit**, enter a width, height, uniform padding or corner radius in whole pixels, select a rule, then choose **Choose where to apply**. The last click saves to the project. **Cancel** leaves the files alone. **Undo size change** restores the previous file if its revision still matches. The source explanation is optional.

For example, suppose Checkout has two payment buttons using a shared 100 px default, plus a compact 70 px button. Reports uses the same default. Select the second checkout button and enter 130.

| Choice | Checkout widths | Reports width |
| --- | --- | --- |
| This instance | 100, 130, 70 | 100 |
| This page | 130, 130, 70 | 100 |
| Across the product | 130, 130, 70 | 130 |

Quil edits a parameter, default, shared style or JSX occurrence. It never enumerates and overwrites all visually similar buttons. Only available choices appear. A repeated data row cannot become an independent edit just because only one row is mounted.

## What works

- **React scopes.** The example uses a named component with a destructured numeric default forwarded directly to the matching inline style. Static direct calls in one page container can be isolated in the caller file. A named relative import can cross a file boundary. A page choice requires a single verified main or declared page container and matching sibling evidence. The product choice changes the default. Existing explicit overrides remain intact. Selecting an overridden caller can change that caller.
- **Local components.** For a simple private JavaScript function with no parameters and one native return, Quil can add an optional size parameter and pass it from selected static calls in one file. Existing literal size values become defaults and other static style fields remain in place. For other direct JSX slots Quil can add or update a literal inline size. A shared slot can affect every use and every breakpoint. The scoped edit does not infer isolation from sibling order alone.
- **Compiled widths.** A direct Tailwind width token in a literal class list can be replaced at the active supported breakpoint. The CSS Module path accepts one local class in a directly imported sheet. Emotion and styled-components support a direct static pixel width in a supported styled tag. The latter three edit the shared definition. Dynamic interpolation, composition, spread attributes, unverified selectors and complex cascades may leave no choice. Other properties do not have these compiler-specific rewrites.
- **Next.js.** Approve a supported Next 16 development script in a project with an existing local installation. `next dev` and explicit `--turbo` / `--turbopack` use native Turbopack; explicit `--webpack` uses Webpack. The local host uses a temporary source mirror, reviewed declarative configuration, and disposable instrumentation. Both App Router and Pages Router use the same guarded source operations. A safe subset of literal Next options, project-relative TS/JS aliases and declarative PostCSS configurations can be preserved. TypeScript requires an existing compatible compiler API and React/Node types; Quil refuses missing dependencies rather than letting Next install them. Unrecognized or executable configuration, local environment files, middleware/proxy, existing instrumentation, unindexed assets and arbitrary attached Next servers remain outside this profile. Config changes require a fresh review; restart after adding or removing source files. Turbopack rebuilds with a fresh compiler generation for authored changes and can reset runtime state. The temp directory and installed dependencies are not a sandbox.
- **Coordination.** A paired studio can request size changes even when MCP is in observation mode. Visual writes and cooperative agent writes use the same file reservations, staging and recovery journal. The agent cannot invoke studio scope acceptance via an MCP tool. Raw proof and source stay out of the redacted mapping results.

## Safety and limits

The host recomputes eligible changes against current source for both the initial request and final choice. A selection, state, activation, revision, viewport or value change can invalidate the 30-second ticket. A failure never retries with a broader choice. Each save changes one source file. Undo is one step within the current preview. Closing the session loses that undo record. A successful save confirms disk persistence. The live value check below reports rendering separately. There is no automatic rollback for layout errors.

The matcher supports a narrow set of static render trees. It does not infer arbitrary route membership, distinguish every dynamic invocation, or prove full cross-page coverage. Imperative DOM rearrangement and unobservable node reuse remain limits. Generated selectors are evidence only. Other application code and unsupported build transforms can invalidate assumptions. Use trusted projects.

## Reproduce

Use Node 24. After installing dependencies and building, set CHROMIUM to the local executable and run `npm run check:visual`, `npm run check:live-mapping`, `npm run check:states` and `npm run check:coordination`. For `npm run check:next`, set QUIL_NEXT_MODULES to an absolute node_modules directory with Next 16, React and React DOM installed. The integration tests use Next 16.5.3 with React 19.3.1. Install the pinned Tailwind v4 PostCSS plugin for configured fixtures. Set QUIL_NEXT_TS_MODULES to a separate installed node_modules with Next 16.5.3, React/React DOM 19.3.1, TypeScript 6.0.3, @types/react 19.3.4, @types/node 24.19.5, @types/react-dom 19.3.0 and Tailwind/PostCSS 4.3.5; do not replace the engine's own TypeScript toolchain. See .github/workflows/m05-release.yml. No Next dependency is required for Vite projects.

## M04.5 · Adding a property and choosing a rule

For a card with a direct CSS Module class, choose **Padding**, enter **24**, select **Breakpoint**, **At most** and **768**, then choose **Across the product**. Quil changes the matching max-width rule or adds one in the same module. The base padding remains unchanged. Test at 768 and 769 px. Every consumer of this shared class gets the rule. Select **Current style** for the base class. Existing Tailwind widths still target the active utility.

| Source | Supported edit | When Quil stops |
| --- | --- | --- |
| Native JSX or a simple private component | Insert or replace a literal pixel style. Preserve unrelated fields. | Spreads, conflicting longhands or an unresolved stylesheet override |
| Named imported React function forwarding a destructured style directly to its single root | Add or replace a value on one caller. Page edits fill missing values only. | Explicit values cannot initiate a page edit. Unknown caller styles prevent page edits. |
| Direct local CSS Module class in React/Vite | Introduce or update one shared declaration in the base rule, one min/max width in whole pixels, or hover, focus, focus-visible, active or disabled | Complex selectors, duplicate rules, important declarations, dynamic target values, combined states and breakpoints, or adding a competing media range |
| Self-closing package component under a marked parent | Use a directly passed CSS Module class visible on its rendered root. Named Lucide icons also accept numeric width or height at the call site. | Multiple children, unresolved imports or an unproven public interface. Direct Lucide sizing also refuses competing size, style or class props. |

The state menu selects a CSS pseudo-class. It does not force a state or infer a business rule from the current screen. Select **Interact** to exercise the rule. A registered application scenario is still subject to playback verification. Shared edits never create a new page inheritance system or change installed packages.

## Reading the result

For one mounted source site outside scenario playback, Quil checks the saved module revision, regenerated marker and computed pixel value for up to six seconds. A matching value confirms the selected view only. An inactive condition, a different computed value (for example a maximum width), or unavailable evidence is shown separately. Repeated sites and scenario playback remain unverified after save. A matching measurement cannot certify every route, state or caller. Undo remains available against the saved revision.

Run `npm run build` then `npm run check:visual`. Set `CHROMIUM` to the local browser executable if necessary. The tests run serially because the sample projects share a Vite dependency cache.
