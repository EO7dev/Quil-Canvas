# Quil Canvas • Modern frontend source mapping

**Engineering decision and delivery plan** · 21 December 2026  
**Baseline** · [Quil-Canvas main at 1261dfe](https://github.com/EO7dev/Quil-Canvas/tree/1261dfe3d566cf0b2aae9c009a3bdbab6503fad2) · [Merged PR #11](https://github.com/EO7dev/Quil-Canvas/pull/11) · [Engine contract v0.1](https://github.com/EO7dev/Quil-Canvas/blob/1261dfe3d566cf0b2aae9c009a3bdbab6503fad2/contracts/Quil-Engine-Contract.md)

**Planning status** · This roadmap extends the merged read-only mapper. The issue links in [Delivery order](#7-delivery-order-and-exit-criteria) track proposed work. The existing contract remains authoritative until a versioned change is accepted.

## 1. Decision

**Build one source tracing system inside M04. Give each framework a small adapter that explains its own transformations.** Start with a responsive Tailwind width on a React component. Prove that Quil can find the exact utility in the caller, change it at the intended breakpoint, and leave an identical sibling untouched. This is the first modern-stack milestone.

Treat each property independently. A price supplied by an API can stay live while the designer changes the card’s authored width. A shared design token can be visible while the inspector offers a narrower choice of token for this card. An interaction remains usable while an unsupported style is explained.

The central distinction is between three questions.

| Question | Example answer | Evidence |
|---|---|---|
| What produced these pixels? | A responsive rule using a spacing variable | Mounted browser node, matching declarations, cascade, computed style and geometry |
| Where did that choice come from? | A class passed through a React prop on the billing page | Authored syntax, module resolution, render evidence, compiler output |
| Which change is the designer authorizing? | Replace this one responsive class on this caller | Exact span, intended breakpoint range, affected instances, permitted layout and reviewed scope |

A visible value can have multiple causes and several reasonable edit points. Preserve those alternatives until the user’s intent selects one. Never use a numerical confidence score, pixel equality or an AI guess as write permission.

### What a designer should see

For a selected card at a wide viewport, show its rendered size, winning class, source location, applicable range and known impact in the inspector. The following is an illustrative result for one project.

> **Width · 320 px**  
> Controlled by `md:w-80` in `Billing.tsx` through `Card.className`  
> **This instance only** · Medium and wider, until another rule wins  
> **1 mounted card** · Other routes have not been checked  
> [Choose project width] [Custom width] [View source]

If the selected text comes from `invoice.total`, show “Calculated from invoice data. Preview another amount or open the source.” Preview values must disappear on reset and never enter source history.

### Shared component edit scope

**Product requirement.** When a user starts an edit on a shared component in a page, ask **“Where should this change apply?”** This applies to both the canvas and the inspector, even when only one copy is mounted. Show the component, affected property or named slot, current page and active variant or breakpoint. Keep all three choices visible and offer **Cancel**. Require an explicit choice for each new edit. Never default to a broader scope or remember a previous answer.

| Choice | Intended effect | Acceptable source target |
|---|---|---|
| **This instance only** | The selected occurrence on this page. Protect its siblings, other pages and other rows in a loop. | A proven unique caller argument, existing local override or supported stable per-record binding. A shared loop expression cannot isolate one row. |
| **Entire page** | All occurrences of this component’s selected property or slot on the current page, under the same requested conditions. Protect other components and every other page. | An existing, page-owned parameter, scoped rule or provider proven to reach the complete intended set and nothing outside it. |
| **Global component** | The shared component definition across the project, including future uses inheriting that definition. Identify existing overrides that will retain their values. | An original component-owned default, variant or declaration. A project-wide token used by unrelated components requires a separate operation and consent. |

**Page identity.** Use the project’s verified page or route definition and its ownership boundary. A parameterized route may represent many records. Show that explicitly, such as “All invoice detail pages using this template.” A URL string, current viewport, CSS class, DOM parent or list of mounted nodes alone cannot establish page ownership. Shared layouts, nested routes, portals, lazy mounts and imported page templates must be accounted for. If the page boundary is unresolved, disable the page choice with a specific reason.

**Scope and conditions are independent.** Choosing Global component for a medium-breakpoint width preserves the original responsive conditions. It does not grant permission to change other properties, variants, states, breakpoints or tokens. Resolve component identity by module and export plus the selected slot, including aliases and re-exports. Same-named components, matching pixels and coincidental CSS selectors are insufficient.

**User flow**

1. Detect sharing from source reuse and runtime evidence. A single mounted use is insufficient proof of isolation. When sharing is uncertain, explain the uncertainty and withhold unproven choices. Selection alone never prompts.
2. Before applying an edit, show the three choices with the expected source change, known mounted count, other known uses, excluded overrides and uncertain coverage. Explain unavailable choices inline. If no safe strategy exists, allow source inspection or disposable preview only.
3. Resolve the chosen scope to a distinct candidate. Show a scoped preview and require explicit impact confirmation for page and global changes. Ask once per edit, never once per pointer movement. Cancel, Escape or dismissal before persistence restores the original preview and produces zero writes and zero history entries.
4. Bind consent to the component, slot, property, selected instance, page, conditions, requested scope, source revisions, impact set and command. Bind the final write ticket to the exact patch and latest accepted sequence. Reject missing, forged, replayed or mismatched grants. Re-resolve after navigation, remount, dependency changes, scope switches or relevant changes in affected membership. A stale response cannot apply to the new selection.
5. Verify the intended set and protected examples across pages, including a later mount. Show the tested coverage. A known miss, an unexplained override or an out-of-scope change blocks verification. After a confirmed write with incomplete proof, report **Saved, unverified** and keep revision-safe recovery available. One completed edit produces one undo entry.

**Single-file constraint.** Initially allow one exact replacement in one approved original file. If isolating an instance requires splitting a loop, or covering a page requires several unrelated patches, disable that option and explain why. Never fall back to editing the component globally, duplicating components, flattening expressions, or adding arbitrary high-specificity overrides. Page and global are separate grants. Neither can be represented by an undifferentiated legacy shared approval.

**Acceptance fixture.** Use one Card definition with three instances on Billing and two on Reports, plus an unrelated Card from a different module. Give the first Billing card a unique editable source option, Billing a page-owned option and the shared component a global default. Make all five inherit the same initial value. Run independent cases from the original baseline with a valid single-replacement strategy for each. A local edit changes exactly **1** Card, page changes **3**, and global changes **5**. Record the exact IDs, verify the unrelated control and unchanged breakpoints, revisit both routes, reload, then undo and redo. Repeat with an explicit override, a 20-row loop, a hidden use, a shared layout and two routes using one template. In the override case show actual exclusions. A page strategy that misses a requested occurrence is unavailable.

One reproducible fixture can use a component-owned rule such as `width: var(--card-instance-width, var(--billing-card-width, 320px))` at the tested breakpoint. An existing local declaration on the unique card and a page declaration on Billing both start at `initial` for these unregistered custom properties, so both fallbacks are active. The Reports page defines neither. In separate runs, replace only the local `initial`, only the Billing `initial`, or only the component fallback `320px` with `336px`. Prove the variables have no unrelated consumers. Test the protected component and extra cases separately.

**Delivery boundary.** Phases 0–5 gather read-only evidence. Phase 6 verifies the original unshared path. Phase 7 specifies the versioned contract and prompts on shared component edits, enabling only verified strategies. Phase 8 must demonstrate all three scopes end to end. Phase 9 applies the same scope rules to each new adapter. The current v0.1 contract and implementation stay unchanged by this plan.

**Tracking** · [Phase 7 scope prompt and contract](https://github.com/EO7dev/Quil-Canvas/issues/19) · [Phase 8 three-scope editing and recovery](https://github.com/EO7dev/Quil-Canvas/issues/20)

### Jump to a decision

- [Shared component edit scope](#shared-component-edit-scope)
- [Local experiments and limits](#2-what-the-research-and-local-experiments-established)
- [Engineering responsibilities](#3-architecture-inside-the-ten-module-engine)
- [CSS and source maps](#4-establish-trustworthy-browser-and-build-evidence-first)
- [Six adapter designs](#5-adapter-designs)
- [Verification and performance](#6-verify-the-proposed-change-before-trusting-it)
- [Delivery sequence and failure tests](#7-delivery-order-and-exit-criteria)
- [Next PR](#8-recommended-next-pr)

## 2. What the research and local experiments established

### The current starting point

PR #11 already gives Quil source revisions, development JSX markers, mounted IDs, literal text, a limited CSS resolver, shared-impact review and stale-result checks. Keep these. Three current implementation choices limit compatibility.

- [Browser inspection](https://github.com/EO7dev/Quil-Canvas/blob/2bd6cda6428aff128aa047ef260217c856d82dba/src/engine/inspection/browser.ts) compares whole stylesheets against approved source. An unfamiliar active sheet can block otherwise provable CSS across the document.
- [The cascade resolver](https://github.com/EO7dev/Quil-Canvas/blob/2bd6cda6428aff128aa047ef260217c856d82dba/src/engine/mapping/cascade.ts) deliberately understands a small selector and value grammar. Modern compiled CSS introduces layers, escaped selectors and indirect values.
- [Development instrumentation](https://github.com/EO7dev/Quil-Canvas/blob/2bd6cda6428aff128aa047ef260217c856d82dba/src/engine/runtime/instrument.ts) records lexical invocation candidates. It cannot prove which invocation supplied a particular prop. It skips transformed input when the original text differs.

The existing [Binding interface](https://github.com/EO7dev/Quil-Canvas/blob/2bd6cda6428aff128aa047ef260217c856d82dba/contracts/Quil-Engine-Contract.d.ts#L177) represents a chosen CSS or JSX literal. It cannot honestly represent every stage of a utility, prop or token trace. Keep detailed tracing internal initially. Revise the public contract before new edit forms reach the writer.

### Local findings

I ran separate, disposable fixtures outside the repository on Linux x64 with Node 24.24.0, Vite 8.4.4, React 19.3.1, Electron 45.8.2 and Chromium 156.0.8078.159. These experiments tested platform capabilities independently of Quil’s existing editor.

| Experiment | Observation | Design consequence |
|---|---|---|
| Electron debugger attached to a Vite page. Request matched and computed styles at 600 and 900 CSS pixels. | Width moved from 256px to 320px. The wider viewport returned both matching rules, their layer, the 768px media condition and generated declaration ranges. | Chromium can narrow candidates for a selected element. Quil must still resolve the winner and locate the authored choice. |
| Vite CSS Module with `.card` composing `.base`. Repeat with development CSS maps enabled and disabled. | One export produced two generated classes. Padding came from the base class and radius from the card. With maps enabled, generated column 17 for the radius declaration mapped to original column 24. With maps disabled the stylesheet carried no map. | Store the export list and declaration mapping. A generated selector or column copied back into the file would be unsafe. |
| Define `--space: 12px` and `--pad: var(--space)` at the root. Override only `--space` to 28px on a section. | The selected child reported `--space: 28px`, `--pad: 12px` and 12px padding. | Follow custom properties at the element where each value was computed. Looking up every variable on the selected element gives a wrong answer. |
| Render two direct button calls and twenty mapped rows through one Button definition. Build four isolated versions and count changed labels. | All 22 buttons had identical HTML. Baseline changed 0. Changing the first caller changed 1, changing the repeated data initializer changed 20, replacing the shared output changed 22. | Equal DOM and text cannot establish ownership. Exact source choice determines impact. The broad mutations were deliberately destructive controls in disposable fixtures. |
| Test a read-only props identity lookup with 24 buttons in React Strict Mode, with both automatic and classic JSX transforms. | Both runs distinguished one A caller, one B caller, 20 instances at one nested loop site and one memo example. One cloned element had no matching identity. The only enumerable button-component prop was `label`. | This is a useful optional signal. Lost identity must lead to an explicit refusal. It cannot certify an edit on its own. |

The responsive fixture used hand-authored, layered utility-style CSS. The React fixtures were bundled separately with esbuild. The identity test used hand-instrumented JSX. These runs did **not** exercise an installed Tailwind compiler, Emotion, styled-components, an automated React tracking transform or a production write. Those are explicit delivery gates below.

## 3. Architecture inside the ten-module engine

Keep privileged filesystem and debugger access in the Electron host. Framework adapters produce evidence and pure replacement proposals. They never obtain a write handle. The current Playwright path remains useful for integration tests.

| Module | Proposed responsibility |
|---|---|
| M01 Project | Index approved original files, revisions, package versions, configuration, compiler inputs and dependency changes. Resolve real project aliases. |
| M02 Runtime | Coordinate the trusted Vite development plugin, build identity, generated artifacts, hot updates and Electron debugger lifecycle. |
| M03 Inspection | Tie the selected mounted instance to the exact Chromium frame and node. Collect matched rules, selected longhands, ancestor declarations, state and geometry. |
| M04 Mapping | Join runtime evidence to authored syntax, track prop and token dependencies, enumerate edit choices and determine impact. |
| M05 Layout | Decide whether a proposed change is legal for the current box model, constraints and independent layout cell. |
| M06 Commands | Present choices and reasons, capture scope consent, sequence drafts and cancel stale gestures. |
| M07 Transformation | Prepare one syntax-aware replacement in one approved original file. Preserve formatting, expressions and unrelated bytes. |
| M08 Validation | Re-resolve before writing, validate the exact diff, compare isolated builds where available and verify the live render after save. |
| M09 Transactions / M10 History | Keep existing revision checks, single-use authorization, durable receipt and inverse patch semantics. |

### The trace should describe both cause and choice

For `<Card className="w-64 md:w-80" />`, trace the mounted box to the winning generated declaration, the matching class token, the receiving JSX expression, the original caller and the theme inputs. A spacing variable explains the computed result. Its definition is a separate, much broader possible edit.

Store a small graph per inspected property, built on demand. Each link records its kind, source revision, exact syntax location where available, compiler or adapter version, active conditions and supporting runtime evidence. A missing link must remain visibly missing.

| Internal record | Minimum information |
|---|---|
| Selection | Project, document, frame, mounted instance, JSX site, selection generation, viewport, container sizes and relevant states |
| Generated artifact | Module ID including query and environment, content digest, stylesheet identity, build generation, transform chain and maps |
| Authored location | Approved file, revision, UTF-16 span, original substring, syntax kind and enclosing declaration or call |
| Choice | Operation, exact replacement target, current branch or variant, expected property changes, protected properties and scope |
| Impact | Confirmed mounted IDs, known static usages, unresolved references, affected conditions, untested routes and evidence expiry |

**Keep source scope and observed impact separate.** One mounted instance of a reusable definition can still be shared. A call inside a loop can represent many instances. A project token can affect screens that are currently closed. Report known counts and unknowns separately. Never derive “only this instance” from a count of one.

Use four inspector outcomes. **Editable** requires a verified narrow source choice. **Review shared** asks for an explicit instance, page or global component choice and shows its individual impact. **Preview only** uses disposable fixture data or an explicit temporary visual simulation. **Inspect only** exposes the reason and the nearest reliable source location. Approval cannot repair missing ownership evidence.

## 4. Establish trustworthy browser and build evidence first

### 4.1 Resolve CSS for the selected property

Use Electron’s [Debugger API](https://www.electronjs.org/docs/latest/api/debugger) and Chromium’s [matched styles protocol](https://developer.chrome.com/blog/css-in-js). Feature-test the exact Electron version. Capture stylesheet additions, changes and removals. Bind the browser node through a live object handle or verified backend node identity in the correct frame. Avoid reselecting by CSS path or coordinates after the initial hit.

1. Request matching selectors, inline rules, inherited rules, stylesheet ranges, active conditions and computed values. Keep box geometry separate from the specified CSS value.
2. Expand the requested property to possible contributors. Width can depend on logical sizing and writing mode. Padding and radius require longhand checks. Include `all`, shorthand resets and relevant animations or transitions.
3. Resolve relevant origin, importance, layer order, inline priority, matched-selector specificity, scope proximity and source order. Account for important layer reversal. Use parsed selectors and browser matching. Preserve ties and reject unsupported interactions. See the [cascade specification](https://www.w3.org/TR/css-cascade-5/) and [MDN cascade guide](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Cascade/Introduction).
4. Check for constraints such as flex shrink, intrinsic size, grid coupling and min/max rules. A proven width declaration can still be unsuitable for resizing. M05 makes this decision.
5. An unrelated unknown style must leave a proven property usable. If evidence is incomplete and an unknown rule could participate, disable only the affected property or group. A debugger disconnect invalidates dependent traces. Fall back to the existing strict path only when it independently proves the full case.

A computed value confirms an observed result. Multiple equal-valued rules can produce it. Never choose an owner by matching computed pixels or taking the last returned rule.

### 4.2 Recover transformed source without guessing

Use two independent paths. One follows compiler source maps. The other uses adapter-specific facts, such as a CSS Module export or a literal utility token linked to a generated class. Require them to agree when both exist.

- **Before transforms**, parse the approved originals once. Record JSX openings, imports, props, class tokens, object fields and CSS declarations. Use opaque development IDs. Keep paths and source contents in the host.
- **During the build**, capture module identities, configuration, transform outputs and maps through supported [Vite plugin hooks](https://vite.dev/guide/api-plugin). Ask for a combined map only where supported. A pre-hook alone cannot guarantee access to every intermediate transform. Treat unobservable steps as gaps.
- **At resolution**, map the relevant generated position through every required step. Validate the original file, revision and syntax node against the current project. A source map may describe a nearby token or an unmapped segment. Parse the original enclosing declaration to recover the exact replacement span. Reject nearest-line guesses, multiple possible owners and stale embedded source contents. Follow [ECMA-426](https://tc39.es/ecma426/) for offsets and mapping semantics.
- **Without a map**, accept an exact compiler manifest plus a unique authored syntax match and reproducible output when that adapter proves the link. Otherwise show the last known source and an actionable instruction, such as enabling Vite development CSS maps and restarting. Generated files, remote map paths and dependencies never become write targets.
- **On change**, invalidate on source, compiler config, theme, lockfile, hot update, stylesheet mutation, remount, state, viewport or container-context changes. Include a build generation in every asynchronous response. Reject old replies even when the current pixels match.

Test composed maps, missing middle transforms, duplicated output, misleading filenames, reordered declarations, virtual modules, BOM, CRLF, emoji, changed plugin order and hot reload during resolution. Production outputs must contain no Quil markers, source indexes or debugger dependencies.

## 5. Adapter designs

### A. Tailwind CSS and responsive variants

**First supported edit** — replace one existing, complete width utility in one proven JSX class string. Start with the installed Tailwind v4 and Vite integration. Test v3 separately. Read the actual theme, configured prefix, breakpoints, plugins, scan roots and emitted stylesheet. Never assume the default scale.

```tsx
<Card className="w-64 md:w-80 lg:w-96" />
```

For this example assume the project defines `md` at 768px and `lg` at 1024px. At 900px the designer requests 336px. Quil should offer a project-scale utility if its compiled result is exactly 336px. Otherwise allow an explicit custom choice if project policy permits it.

```diff
- <Card className="w-64 md:w-80 lg:w-96" />
+ <Card className="w-64 md:w-[336px] lg:w-96" />
```

1. Locate the winning generated width and its selector, layer and conditions. Match the decoded token against the final DOM class list. Trace the surviving token to exactly one source occurrence. Respect class merging, custom separators where applicable, escaping, bracketed values and variant chains.
2. Parse candidate syntax with a version-specific adapter. Preserve the full variant chain, prefix and importance. Never choose the winner by class string order. Tailwind documents [conflicting utilities](https://tailwindcss.com/docs/styling-with-utility-classes), [responsive ranges](https://tailwindcss.com/docs/responsive-design) and [theme-based widths](https://tailwindcss.com/docs/width).
3. Replace only the identified token. Rebuild with the project’s actual compiler in a disposable source overlay or isolated fixture. Ensure the scanner sees the candidate. A previously generated class can remain cached during development, so include clean builds in release tests.
4. Verify below, at and above each relevant boundary. For this fixture test 767, 768, 900, 1023, 1024 and 1280px. Verify the protected sibling and the other ranges. If `lg:w-96` is absent, explicitly disclose that `md:` can continue into larger widths.

**Next** — add literal arrays and simple `clsx` conditions, then recognized `cn` wrappers, [tailwind-merge](https://github.com/dcastil/tailwind-merge) and [CVA variants](https://cva.style/docs/getting-started/variants) with pinned semantics. Trace the class that survives the helper. A shadowed class is never the edit target. Expose an existing `size="lg"` choice separately from editing the shared variant recipe.

**Reject or preview** when a token is dynamically assembled, the scanner misses it, two sources emit the same token, a custom helper is unknown or a utility changes extra properties. For example, `size-*` changes both width and height. A width-only gesture must preserve height. See [Tailwind class detection](https://tailwindcss.com/docs/detecting-classes-in-source-files).

### B. CSS variables, design tokens and expressions

Model a custom property using its name, defining element, applicable conditions and source declaration. For each `var()`, identify the winning definition, where it was computed, any inherited result and the actual fallback path. Preserve case, nested references, cycles, conditional overrides, registered syntax, initial values and `inherits: false`. See [CSS Variables](https://www.w3.org/TR/css-variables-1/), [registered properties](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/%40property) and [Tailwind theme variables](https://tailwindcss.com/docs/theme).

| User intent | Proposed source operation | Guard |
|---|---|---|
| Use an existing token here | Replace the reference in `width: var(--card-sm)` with a compatible token | Prove the consumer’s own scope and check theme variants |
| Change a shared design decision | Edit the owned literal that defines the token | Review all known consumers and unknown contexts. Require a fresh, separate shared confirmation |
| Change just one card | Prefer an existing caller prop or local token slot | If no local seam exists, explain the shared scope. Never silently detach the token |
| Adjust a calculated value | Later, expose one named operand such as the 24px inset in `calc(100% - 24px)` | Preserve units and other operands. Verify multiple parent sizes and the intended direction of change |

A fallback is not a general repair for invalid CSS. A defined variable may substitute a value that is invalid for its consumer. Treat invalid-at-computed-value, runtime registrations with missing evidence, ambiguous aliases, `clamp()`, percentages, nonlinear math and unresolved container units as separate cases. Keep ordinary drag resizing disabled when no stable inverse exists. Offer explicit operand controls only after their semantics are supported.

### C. CSS Modules

Capture the actual mapping from imported local key to emitted class list. With Vite’s PostCSS path, preserve any existing `css.modules.getJSON` callback and its return behavior. With Lightning CSS, use its distinct integration or capture the verified generated module exports. Vite documents [the separate configuration paths](https://vite.dev/config/shared-options#css-modules).

```css
.base { padding: 12px; }
.card { composes: base; border-radius: 8px; }
```

For `className={styles.card}`, the padding owner is `.base`. The radius owner is `.card`. Follow [composition](https://github.com/css-modules/css-modules/blob/master/docs/composition.md) across files and account for `:global`, aliases, naming conventions and collisions. Resolve the actual matched declaration through the maps or an exact export-to-rule proof. Rebuild and rebind even if the generated hash changes.

Start with single-file plain modules. Add composition after scope tests. Cross-file reads are allowed. Each accepted edit still replaces one range in one original file. Reject ambiguous composed declarations, repeated local names in different modules, unresolved preprocessor transforms and dynamic access such as `styles[key]` without a proven key.

### D. React props and instance identity

Trace backward through a restricted set of expressions. Use Babel for exact syntax and the [TypeScript compiler’s symbol checker](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API) or equivalent scope resolution for imports, aliases, shadowing and re-exports. Track the exact JSX invocation supplying the prop, the receiving parameter, any forwarding and the final element.

```tsx
function Card({ label, className }) {
  return <article className={className}>{label}</article>
}

<Card label="Revenue" className="w-64 md:w-80" />
<Card label="Revenue" className="w-64 md:w-80" />
```

A selected article points at one shared host JSX site. The two caller literals are different edit candidates even though they agree. Use a staged approach.

1. **Static first.** Prove a single unambiguous direct caller and a direct, unmodified prop-to-host path. Reject unknown spreads, dynamic dispatch, ambiguous aliases and children that pass through unknown components. Mark reusable caller sites as potentially shared.
2. **Correlate repeated callers in development.** Prototype the props lookup tested above. A development transform wraps an eligible JSX creation in a helper that returns the original element unchanged. Associate the element’s props object with an opaque call-site ID and parent trace in a preview-local WeakMap. In the receiving component, read the identity of its actual props object and annotate the existing intrinsic JSX marker with an opaque trace ID. Do not mutate props, store their contents, or pass extra business props. Two uses of the same source site still share an authored location. The separate mounted identity remains essential.
3. **Prefer an explicit traceable boundary when the transform cannot preserve semantics.** For an opt-in project, accept an existing stable instance or slot ID known to the source adapter and rendered by the component. A developer-provided association from invocation to host is stronger than a guessed parent path. Verify uniqueness at runtime and on remount.
4. **Use only committed evidence.** Verify behavior under Strict Mode, Suspense, interrupted renders, memoization, portals, list reorder and hot reload. Never rely on render order, text equality, a DOM index, private Fiber fields or React keys as global identity. React’s [owner stack](https://react.dev/reference/react/captureOwnerStack) is a development diagnostic and may be absent. See also [props](https://react.dev/learn/passing-props-to-a-component), [keys](https://react.dev/learn/rendering-lists) and [Strict Mode](https://react.dev/reference/react/StrictMode).

**Limits of the experiment.** React advises treating elements as [opaque](https://react.dev/reference/react/createElement). Props-object identity across render boundaries is not a supported guarantee. [Cloning](https://react.dev/reference/react/cloneElement) broke that identity in the test. A [memoized component](https://react.dev/reference/react/memo) can skip a render even if a different caller supplies equal values. Require independent static data-flow evidence and a fresh committed link. Mark reused objects, missing IDs, skipped updates or competing traces ambiguous. Do not infer a match from an earlier render. Keep the lookup behind a pinned, removable adapter. Begin with functions that receive an intact props parameter. Support destructured parameters only after proving that a transform preserves defaults, evaluation order, refs and parameter semantics.

**Stop condition** — if tracking changes user props, keys, refs, render behavior, hydration or visible output, disable that adapter. Treat the selection as inspect-only until a reliable call link exists. Arbitrary component wrappers are outside the first proof.

### E. Dynamic expressions and application logic

Classify the expression and its use before offering any edit. A literal is only eligible if its effect is understood. A string used for display and authorization, routing, analytics or data lookup is unsafe to change through a text control.

| Source | Interaction Quil should offer | What stays protected |
|---|---|---|
| `label="Pay now"` passed straight to button text | Edit the caller literal after proving the invocation and exclusive display use | The shared component definition |
| `const title = "Revenue"` with one local display use | Edit the initializer after checking references, mutation and exports | Other bindings with the same spelling |
| `busy ? "Saving…" : "Save"` | Choose the named branch explicitly, then edit only that literal if the branch and display use are proven | The predicate, event handler and opposite state |
| `sizes[variant]` or `cva(...)` | Offer a proven existing variant at the caller, or review the shared recipe separately | The lookup logic and other variants |
| `rows.map(row => <Card label={row.title} />)` | Preview sample row data. Later support an approved static data record with unique stable identity and isolated display use | The repeated template and all other records |
| `t("checkout.pay")` | Preview translation. Later route through a locale adapter with key, locale and placeholder checks | Translation key and all other locales |
| `formatMoney(invoice.total)`, API results, state or arbitrary function calls | Show the source, preview an explicit sample value or switch to an existing app state | Data source, state setters, calculations and network behavior |

Build an allowlist evaluator over syntax. Only follow literals, immutable bindings and known operations within explicit depth and work bounds. Never execute arbitrary getters, imported functions or application expressions in the host to discover an answer. Unknown behavior stays unknown.

For previews, use existing [Storybook args](https://storybook.js.org/docs/9/writing-stories/args), approved stories or [mocked requests](https://storybook.js.org/docs/10/writing-stories/mocking-data-and-modules/mocking-network-requests) where available. Otherwise allow a visibly temporary visual sample if safe, with a reset action. An application state preview and a visual text substitution must be labeled separately. Never rerun arbitrary live applications or replay production actions just to test a hypothesis.

### F. CSS-in-JS

Start with Emotion static object styles and styled-components static tagged templates. Detect the imported library and installed version. One generic rule for generated class names will miss runtime insertion, deduplication and prop-driven styles.

- **Emotion** — index the original object property or template span. Capture development labels and maps when available. Treat them as hints until matched to the actual generated declaration, style cache and source revision. See [Emotion Babel plugin](https://emotion.sh/docs/babel) and [prop interpolation](https://emotion.sh/docs/styled).
- **styled-components** — index the tagged template, static chunks and interpolation boundaries. Record component identity, generated selectors, stylesheet and insertion order. Match full rule evidence to the precise authored chunk. See [tooling](https://styled-components.com/docs/tooling) and [prop-based styles](https://styled-components.com/docs/basics).
- **Both** — distinguish a static `width: 320px` from a theme reference, a caller-supplied value and an arbitrary function. Send proven props and tokens back through the same tracing system. Refuse duplicate hashes, identical optimized styles with multiple origins, unresolved interpolations, hydration mismatches or stylesheet replacement during selection.

Never patch an injected style tag, CSSOM rule, package file or generated hash. If the adapter needs unsupported internals, keep it experimental and pin versions until a stable integration is proven.

## 6. Verify the proposed change before trusting it

Use a controlled comparison for difficult mappings. The hypothesis is “Changing this exact token should affect these elements, only in these conditions, in this way.” The test can disprove a mapping. A successful comparison alone cannot prove authorship or cover unvisited states.

1. Freeze the selection, dependency versions, original text, build, expected impact and protected siblings. Record the intended property and states.
2. In an approved disposable fixture or isolated preview with controlled data and side effects, establish a repeatable baseline. If two baseline renders disagree on protected observations, stop. Never replay a checkout, authentication flow or production request to obtain evidence.
3. Prepare a one-span candidate in memory. Run the project compiler against the isolated input, with the same configuration, scan roots and dependency versions. Reject compiler differences that cannot be explained. Do not mutate a live source file to discover ownership.
4. Compare the candidate with the baseline across affected breakpoints, themes, variants and visible siblings. Check the winning authored source, expected computed value, geometry and preserved application state. Equal pixels with the wrong owner still fail. If isolation is unavailable, withhold any capability that depends on this proof.
5. At commit, re-resolve the exact source and scope. M08 authorizes the immutable patch once. M09 performs the checked write. After rebuild, confirm the receipt, new source, target identity and observed effect. On a known save with missing render proof, show **Saved, unverified**. Recheck without rewriting. Preserve the inverse patch for revision-safe undo.

### Keep dragging responsive

Index source syntax and compiler evidence once per revision. Cache per project and build environment. Invalidate dependent graph entries on change. Resolve the selected property first. Analyze broader impact off the interaction path, then revalidate before granting an edit. No partial scan may present an exact count.

For a shared component, resolve the scope prompt before the first draft and keep that choice fixed for the gesture. For an unshared component, freeze the strategy at pointer down. During movement, update an in-memory source draft and a scoped visual preview using absolute values from the starting geometry. Coalesce painting by animation frame. Build checks may run asynchronously with sequence IDs. Discard obsolete results. A temporary visual simulation must remain explicitly provisional. On release, wait for the latest required proof. A cancelled gesture leaves no write or history entry.

Measure cold indexing, warm selection latency, preview frame time, memory, rebuild time and verification time separately. Initial engineering targets are a warm selection p95 under 100ms and preview work within a 16.7ms frame at 60Hz on a named reference machine. These proposed budgets still need benchmarking. Track 100, 1,000 and 10,000 mounted nodes. Preserve the contract test of 150 updates producing one write and one undo entry.

## 7. Delivery order and exit criteria

Treat each row as a reviewable work package. Keep adapters read-only until the baseline transaction path and the relevant contract revision pass. Packages 0 through 5 deliver a useful source inspector before the editor can persist modern syntax.

| Phase and issue | Deliverable | Exit test |
|---|---|---|
| 0 · [#12](https://github.com/EO7dev/Quil-Canvas/issues/12) | Characterize M04 and capture fixtures | Reproduce whole-page CSS refusal, identical callers, equal competing widths, composed classes, stale maps and missing trace evidence. Record expected owners by hand. |
| 1 · [#13](https://github.com/EO7dev/Quil-Canvas/issues/13) | Electron browser evidence, M02–M04 | An unrelated generated sheet leaves the target inspectable. A relevant opaque winner blocks only its property. Detach, wrong frame and remount invalidate old evidence. |
| 2 · [#14](https://github.com/EO7dev/Quil-Canvas/issues/14) | Original-source index and compiler mapping, M01–M04 | Recover exact ranges through verified transforms. A broken map chain or stale revision cannot produce a binding. No production instrumentation. |
| 3 · [#15](https://github.com/EO7dev/Quil-Canvas/issues/15) | Plain CSS Modules, layers and token tracing | Resolve the tested composed module and inherited alias. Separate token definition from consumer. Handle an unknown inherited source explicitly. |
| 4 · [#16](https://github.com/EO7dev/Quil-Canvas/issues/16) | Tailwind v4 direct literals | Real compiler fixture resolves the right class at every breakpoint, with custom spacing, reversed class order, escaped syntax and one unknown plugin. Test fresh builds. |
| 5 · [#17](https://github.com/EO7dev/Quil-Canvas/issues/17) | React forwarding, repeated callers and bounded expressions | Distinguish the two direct usages or explain why a link is missing. Report one loop site with 20 mounts. Clones, stale memo evidence and runtime data cannot authorize a local edit. |
| 6 · [#18](https://github.com/EO7dev/Quil-Canvas/issues/18) | Complete the baseline width path, M05–M10 | Follow v0.1 through one plain width edit, cancellation, conflict, rebuild failure and undo. This work can proceed alongside read-only adapter work. |
| 7 · [#19](https://github.com/EO7dev/Quil-Canvas/issues/19) | Contract v0.2 and first modern persisted edit | Define distinct instance, page and global component grants, new syntax, conditions, impact and failure rules. Prove the billing-card Tailwind edit below. Preserve the legacy CSS and text tests. |
| 8 · [#20](https://github.com/EO7dev/Quil-Canvas/issues/20) | Reusable choices and shared edits | Verify the 1/3/5 scope fixture, then enable caller literals, branches, helpers, variants and separate token operations individually. Each capability gets a passing failure suite before enabling saves. |
| 9 · [#21](https://github.com/EO7dev/Quil-Canvas/issues/21) | CSS-in-JS and broader projects | Ship static Emotion and styled-components independently. Test deduplication and runtime injection. Expand to further tools only from measured gaps in real projects. |

### First end-to-end acceptance scenario

Render two identical cards through separate calls, plus 20 repeated rows, an unrelated generated sheet and a dynamic amount. Give both cards `w-64 md:w-80 lg:w-96`. Select the first at 900px and request 336px. Use the real project theme and compiler.

- The user selects **This instance only** in the scope prompt. The inspector identifies the correct call, variant, original class span and range. If the two callers cannot be distinguished, editing stays disabled.
- The only source change is the first caller’s `md:w-80` token. No new class is appended. Neither the global theme nor generated CSS changes on disk.
- At the intended range only the selected card’s width changes. All protected siblings, repeated rows, other breakpoints and dynamic data remain intact. A clean production build reproduces the result without Quil runtime code.
- Undo restores the original bytes. Redo reapplies the same reviewed operation. An external source edit, selection change, breakpoint change or superseded build makes the old authorization unusable.

### Release evidence

| Failure injected | Required behavior |
|---|---|
| Unknown package version, duplicate source ranges, unsupported selector interaction, missing map or conflicting manifests | Explain the unresolved link. Preserve unrelated capabilities. Zero writes and zero history entries. |
| Token cycle, inactive fallback, unobserved registration, custom media, inline override or mid-animation selection | Report the exact affected property and reason. Never manufacture an owner from a matching value. |
| Shared recipe with one visible consumer, newly mounted row, changed theme or expired confirmation | Show scope and uncertainty again. Require fresh confirmation for a supported shared change. Block unknown ownership. |
| Build timeout, stale debugger response, detached preview, external edit or disk conflict | Reject stale evidence. Preserve newer work. Distinguish unsaved, uncertain and saved-unverified outcomes. |
| Wrong sibling changed or a protected breakpoint regressed | Block the preflight candidate. If discovered after a confirmed save, report the failed verification and offer safe recovery. Never silently overwrite newer work. |

Track exact owner precision, false local-scope claims, edit coverage by property and stack, refusal reasons, preserved sibling checks and undo fidelity. Record the denominator for every coverage claim. A wrong target, unauthorized scope expansion, false “Verified” or silent data loss blocks the affected capability regardless of the success rate.

Before broad compatibility claims, run at least three independently developed React/Vite projects. Include a Tailwind component library, a theme-heavy CSS Modules app and a CSS-in-JS app. Record actual package versions and results separately for Linux, Windows, macOS Apple Silicon and macOS Intel. Test Vite development and clean production builds. This plan establishes no compatibility percentage.

## 8. Recommended next PR

**Start with the [baseline fixtures](https://github.com/EO7dev/Quil-Canvas/issues/12), then [add per-property Chromium evidence](https://github.com/EO7dev/Quil-Canvas/issues/13) and a read-only source trace to M04.** Keep the existing public binding intact. Extract the Electron adapter, preserve the strict fallback, introduce the trace record, and check in the layered CSS, composed module, inherited token and repeated-component fixtures. Return an explicit reason whenever the chain breaks. Demonstrate that one unrelated generated rule no longer disables the whole page.

The common evidence path makes the first three CSS adapters feasible, gives React a place to attach caller evidence and lets the existing validation and transaction modules control all future writes.
