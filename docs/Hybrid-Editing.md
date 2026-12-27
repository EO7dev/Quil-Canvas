# Hybrid editing in Quil

**Architecture decision · 26 December 2026 · implementation plan for [contract 0.13](../contracts/Quil-Engine-Contract.md)**

Quil records what the designer wants, previews changes locally where safe and checks the rebuilt application. Existing transformations handle known patterns. A paired coding agent may propose an implementation when the source pattern is unfamiliar. Each path must independently earn the same result label. The opt-in runtime supports preview, proposals and [reviewed diff validation](M08-Verification.md). The paired studio can [apply one eligible reviewed edit](Hybrid-Apply-Verification.md). The remaining sections describe the full target architecture.

## Try the hybrid workflow

Build with Node 24 and the locked dependencies. In your MCP client, configure one stdio server with command `node` and arguments `/absolute/path/to/Quil-Canvas/runtime/mcp.mjs`, an absolute path to the trusted app, then `--hybrid`. The existing observation and cooperative modes keep their separate interfaces. The hybrid host advertises `proposal-only-v1` for drafts and `reviewed-apply-v1` for the studio over the existing 0.12 pairing handshake. It omits agent source promotion tools. The client's other filesystem tools remain outside Quil's control.

1. Open the private studio link, select the project and have the agent call `quil.connect`. Approve a supported instrumented development preview. Select a stable, uniquely mounted element in Edit mode and expand **Hybrid draft**.
2. Add up to six base style values on this element or protect current values. Later adjustments to a property replace its pending value. Undo affects the draft. The optional tab storage keeps suggestions by project and source site. Restoration requires checking the current selection again. It restores neither grants nor previous protected evidence.
3. Check the draft. Each property is simulated separately. Sample a property to see a temporary 900 ms change. The studio restores it before returning and consumes the check. Recheck before sharing. A failed restoration can block further editing. Native controls also remain available outside a draft.
4. For an eligible conditional, share the frozen request. Ask the paired client to retrieve it once using `quil.take_draft`. Treat context and provider replies as untrusted. Return `quil.propose_draft` with the request and version IDs and one edit per unprotected intent in order. Each edit contains property, original UTF-16 start, expected text and replacement. Preserve any exact native replacements supplied in the slots. Otherwise supply the requested numeric value as a string. Use `quil.decline_draft` when uncertain. Refresh the proposal in the inspector.
5. In an owned, instrumented React/Vite preview, review the displayed before and after values, scope and viewport. Select **Validate reviewed diff**. This step leaves the source untouched. Within 30 seconds, select **Apply reviewed change** to save. A native draft can skip the agent step when it already shows the diff. Apply supports one changed width, height, padding or border radius on a unique base instance with eligible protected values. A digest alone never authorizes a write.
6. Check the adjustment status. A saved but unverified change is already on disk. Use Verify again to recheck without rewriting. If a reply is lost, check status. An uncertain transaction blocks further writes until reconciled. Preserve the journal and follow [M09 recovery](M09-Verification.md). Use the live adjustment undo and redo buttons for saved changes.
7. For a missing state or a larger change, choose **Plan a separate change**. A protected value alone can anchor this request. Use `quil.suggest_plan` with the exact request, version and kind plus one to six short steps. This displays plain text for review. It never installs or activates a provider. Use the [existing offline scenario workflow](M03.5-Verification.md) for separately reviewed fixtures.

### Limits and recovery

- One active draft per host. Requests expire after two minutes. Discard, disconnect, changed source, stale identity, changed scope, scenario transitions and new approvals require a new check. Discard cannot retract context already delivered to a client.
- Hybrid preview needs a base-style capture, stable geometry and reversible layout evidence. Dynamic application states and pinned CSS interactions cannot authorize base changes. Use native scopes where proven. Repeated rows, ambiguous ownership and unsupported layouts can be refused.
- Patch proposals support a unique direct JSX style conditional with distinct literal branches and an unambiguous current value. Supported examples include numeric dimensions, padding, radius and bounded appearance literals. Mixed proposals admit disjoint, short numeric native substitutions in that same file. Complex variants, structural work and multiple files require external review. No agent code executes.
- Review shows suggested spans. It proves neither the active branch nor combined layout, cross-route coverage or lasting design preservation. The MCP client can only propose. Multiple changes, attached previews, Next.js and unsupported controls remain outside studio Apply. The [M10 host path](M10-Verification.md) supports one approved change with protected controls and durable undo/redo. The [M08–M10 gates](Hybrid-Acceptance.md) remain open.

### Local checks

After `npm run build`, run `npm test` for the command, transport and fault cases and `node --test tests/hybrid-browser.mjs` with CHROMIUM set to an installed Chromium executable. The transport test uses a real stdio client, local HTTP pairing and Vite with controlled inspection replies. The browser test uses real DOM evidence with the in-process agent interface. Neither test needs a model account.

On Linux x64 with Node 24.24.0, 179 main tests and seven coordination tests passed. The project, scope, mapping, transform, shared editing, styles and caller suites passed 69 checks combined. Runtime and states passed 20. Hybrid browser, layout and the strict 10,000-element benchmark passed six. Eight targeted inspection and live command regressions passed. Count the benchmark once. Browser runs used Electron Chromium 156 in headless mode, including a local offscreen Playwright launcher for suites expecting standalone Chromium. No application assertions or timeouts were relaxed. Windows, macOS, the full Next matrix and third-party model behavior were outside this run.

## One interaction, four decisions

On the payments page a designer narrows a card, tries fifteen padding values on a variant button and settles on 20 px. The compact button and the checkout route must keep their existing values. Changing a shared default would satisfy the selected button and still be wrong.

1. **Preview.** Capture the mounted target and original inline values, priorities and absence before mutation. Check identity, layout, permission and restoration. When safe, show a temporary 20 px preview even if the variant implementation is unknown. Label a selection-only simulation. It cannot prove page-wide effects. If unsafe, explain why and allow only separately reviewed planning where authorized.
2. **Implement.** Prefer an exact native patch. An unsupported source pattern may qualify for a proposal. A denied permission, stale revision, uncertain target, impossible layout, unresolved conflict or failed restoration blocks execution on both paths. Never retry a rejected native write through an agent.
3. **Authorize.** Show the final diff, intended reach, protected examples, unchecked views and any agent context before the relevant approval. Source access, sharing context and applying a proposal are separate decisions. Changing the requested scope invalidates approval.
4. **Verify.** Remove temporary styles before measuring a fresh build. Check the selected button, compact override and checkout control independently. A stale build that looks right, a successful agent response or an unchanged screenshot cannot establish success.

## Module changes and evidence required

Start each module by identifying reusable code and a failing regression. Keep existing command, project, provider, coordinator, journal and history ownership. No second editor, agent harness or source writer.

| Owner | Extend existing behavior | Required counterexample |
|---|---|---|
| M01 project | Bind draft references to the granted workspace, project generation, canonical file IDs, dependency revisions and relevant config. Retain only necessary local context. | A switched project with identical paths or a symlink swap invalidates the request before disclosure or write. |
| M02 runtime | Distinguish interaction, reversible preview, source editing and fresh render evidence. Bind the compiler and session. | A plain attached server remains interaction-only. Disconnect, wrong build, stale HMR or a changed compiler cannot verify. |
| M02.5 coordination | Negotiate an optional proposal capability with one existing MCP client. Host queues a bounded request for client retrieval. Accept a proposal without promotion. Keep observer mode read-only. | Pairing revoked mid-request, unsolicited results, replay, timeout, oversized payload or an old client cannot mutate files. Existing direct submit is not a proposal endpoint. |
| M03 inspection | Re-resolve the target after rebuild using stable identity, route and mount evidence. | Reject a recycled list row, duplicate candidate or swapped selection even if pixels match. |
| M03.5 states | Bind provider version, activation, route, viewport and fixture dependencies. Offer a reviewed offline provider task for missing cases. | Refuse stale cases, real payment calls and ambiguous state evidence. Failed reset blocks further playback. Viewing loading does not authorize changing the base rule. |
| M04 / M04.5 mapping | Report source ownership, supported transformations, scope evidence and reasons independently of preview. Preserve explicit overrides. | A dynamic variant may allow preview. An unknown impact set cannot authorize page or global promotion. A repeated row is not an independent JSX slot. |
| M05 layout | Reuse bounded simulation and restoration on every preview path. Validate final combined layout. | Two individually safe adjustments can together overflow. Recheck the group. Unknown geometry cannot be converted into a permit by AI. |
| M06 commands | Own drafts, local undo, cancellation, request IDs, explicit Apply, conflict handling and lifecycle. | Cancel after dispatch, reopen after restart and deliver a late reply. No write, stale overlay or committed history entry. |
| M07 transformations | Keep exact adapters as the fast path. Normalize candidate changes to existing parser, patch and inverse machinery. | Reject extra imports, event handlers, changed expressions, scope widening, property substitution and overlapping spans even when the expected pixels match. |

## Draft and proposal lifecycle

- Begin from a clean baseline. Track the final value per target, property, scope, condition and baseline. Preserve different states and breakpoints. Detect shorthand collisions and dependent edits. Never use last-write-wins across incompatible intents. No network request per pointer update.
- An explicit Save gesture on the existing native path keeps its current semantics. In draft mode release ends a local adjustment. Apply freezes a versioned batch. Local undo affects only the draft. Persist resumable intent locally if enabled, never live handles, grants or tickets. On reopen require a new binding and review. Discard removes the draft.
- Send only approved context to the paired client. Treat source comments, DOM text, agent output and tool descriptions as untrusted data. No agent-selected commands, absolute paths, credentials, arbitrary scripts or self-issued approvals. Explain when the connected client may send context to its provider. Cancellation revokes pending proposals even if the client keeps working.
- For one existing file, compose against one baseline. Give the agent final goals and protected native changes. Reparse the entire candidate and preserve native effects. Do not apply the native half while awaiting the rest. If safe composition cannot be proved, keep the draft and offer separately reviewed groups with fresh baselines. Never silently split.
- For new files, structural work, unknown semantics or several files, offer a separate branch or worktree review. Show the complete diff and run relevant checks in an approved environment. Import the new revision as external, invalidate affected drafts and reverify. No claim of atomic Apply, automatic rollback or Quil undo for external changes. MCP alone cannot prevent independent filesystem writes.
- If no agent is available, keep safe native editing usable. Show what is pending, allow cancel, reconnect or export a reviewed task description. Retry only on explicit action against current evidence. Never claim the fallback will succeed.

## Delivery order

1. Audit existing M06 and M07 behavior on main. Record current regressions separately from the Next compatibility branch. Build a capability report and reversible draft behind an opt-in path on one React/Vite feature.
2. Pair a real client in proposal-only mode. Run the review loop with no write first. Expand controlled Apply only with evidence for the additional scope under the [M08–M10 gates](Hybrid-Acceptance.md).
3. Demonstrate native editing, assisted editing, a missing state, a rejected collateral change, reload and undo. Start selling the verified subset. Keep manual review available for unsupported source changes.
4. Expand native coverage from repeated pilot friction. With consent, count operation categories, refusal reasons, latency, retries, verification failures and cost estimates. Exclude source, paths, prompts, DOM content and user values. Report external reviews and refusals separately from successful automated edits. No target ratio or automatic training. Promote an adapter only after equivalent scope, recovery, performance and negative tests on representative projects.
