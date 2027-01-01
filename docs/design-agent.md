# Quil Design Agent

**Product expansion plan · Proposed · Post-demo**  
**Audience** — Founders, developers and other builders who can sense a design problem but struggle to describe it.

Keep this work outside the current demo and its release criteria. Start with a read-only review of one rendered page. Expand into editing only after builders show that the critique helps them make better decisions.

## Product promise

A builder should be able to open a page in Quil, ask “What feels off here?” and leave with a specific change they understand, can preview and can reverse.

The agent judges how well the design serves its audience, task and creative intent. A dense trading screen and a quiet onboarding screen can both be excellent. A principle should explain a recommendation. It should never become a compulsory aesthetic.

## What to validate after the demo

During demo conversations, ask builders to bring a page they struggled to refine. Record the task, their original prompt, what they wanted to preserve and where they got stuck. Ask permission before retaining any page material.

Test three assumptions before investing in automation.

1. Builders struggle to diagnose the cause of dissatisfaction even when they can point to the affected area.
2. A short explanation tied to a visible element helps them choose an improvement more reliably than another open-ended redesign prompt.
3. Seeing alternatives side by side makes them more willing to try a change without losing their original direction.

Start with a manually prepared critique on a consenting builder’s page. If builders already know what to change and mainly struggle with execution, prioritise the editing workflow.

## The review experience

Add **Design Review** as an on-demand panel in Design mode. Keep the canvas visible. Start with the current page or selection in its active state and viewport. Leave background analysis off by default.

1. **Confirm intent.** Infer a likely task from the visible page. Show it in one editable sentence, such as “A founder needs to decide which draft to approve.” Ask one question only when the answer would materially change the advice. Let the builder specify what must stay.
2. **Inspect.** Capture the selected scope. Show the route, state, viewport and any areas Quil could not observe.
3. **Prioritise.** Lead with up to three independent findings. Combine symptoms with a common cause. If the evidence supports no meaningful improvement, say so. Include one decision worth preserving when useful.
4. **Explain on the canvas.** Selecting a finding highlights its target and relevant neighbours. Show the observation, likely consequence and proposed change in plain language. Put measurements and design terminology behind “Why?”.
5. **Try a change.** Offer a precise adjustment or an isolated alternative. Keep the original beside the proposal. Let the builder refine the result, accept it, dismiss it or mark the choice intentional.
6. **Check the result.** Revisit the same task, viewport and state. Show what changed, what was verified and what still needs human judgement. Keep undo available through the existing session workflow.

A review never writes source. Dismissing a finding requires no explanation. An optional reason can inform future reviews with the builder’s consent.

## How the agent should reason

For each finding, connect a visible observation to the user’s goal, consider an alternative explanation, and weigh the cost of changing it. Ask what would be lost if the recommendation were followed.

| Lens | Question to answer | What could change the recommendation |
| --- | --- | --- |
| Attention and hierarchy | Does the most prominent element help with the next task? | A campaign may deliberately lead with emotion before action. |
| Proximity, alignment and rhythm | Which elements appear to belong together? | Breaking a spacing pattern can mark a meaningful boundary. |
| Typography, colour and identity | Can readers distinguish roles and read the content while recognising the brand? | Expressive display type may work well alongside quieter body text. |
| Information design | Is the reader comparing, following a sequence, scanning or studying? | A chart can hide exact values. A paragraph can explain uncertainty. |
| Decisions and navigation | Which choices require distinct user intent? | Combining actions can conceal differences in permissions or consequences. |
| Feedback and accessibility | Can someone understand the state, operate the control and recover from failure? | A screenshot alone cannot establish focus order, keyboard access or recovery. |
| Consistency across states | Do labels and relationships survive loading, empty, error and success states? | A critical failure may warrant a deliberate change in emphasis. |

Do not use a universal design score, a fixed spacing system, a preferred visual style or a list of forbidden patterns. Measures such as font counts and gap sizes are evidence. Their significance depends on purpose.

### Evidence and priority

- **Defect** — A reproducible problem, such as a primary control being clipped at the measured width.
- **Friction** — A plausible obstacle to a stated task. Explain uncertainty and how to test it.
- **Opportunity** — A different representation or interaction that may improve comprehension.
- **Creative exploration** — A stylistic alternative. Keep these optional and separate from urgent findings.

Rank by task impact, strength of evidence and frequency of exposure when known. Show implementation effort separately. A blocking defect comes before a cosmetic preference. Never claim users are confused, conversions will improve or an interface is accessible based on a screenshot alone.

## Worked example — Imbalance briefing

These are illustrative inputs for a future test fixture. They are not findings from a measured production session.

**Goal** — Help a founder identify work awaiting approval while preserving a calm, editorial tone.

| Finding | Explanation shown to the builder | Suggested experiment and trade-off |
| --- | --- | --- |
| Spacing obscures ownership | “The value sits 24 px from its label and 16 px from the next group. It may look like it belongs to the next group.” | Preview a smaller internal gap using an existing spacing value. Check narrow widths and wrapping before applying. |
| The summary hides the decision | “The approval request appears after a long description of completed work. Try putting the decision first.” | Compare a decision-first brief with a labelled breakdown of completed, pending and failed work. Use verified counts only. Keep evidence and qualifications available as text. |
| Three actions sound similar | “Create task, Assign work and Message Mira may leave someone unsure where to start.” | Inspect what each action actually does. Combine only equivalent paths. If a message creates a task or uses budget, show that consequence explicitly and preserve confirmation. |

**Example of restraint.** On an expert operations console, dense rows may help compare many records. Preserve the density if grouping, readability and interaction remain clear. Explain why adding whitespace could make that task harder.

## Delivery sequence

Each row describes a proposed capability and the evidence required to accept it. The first usable release ends at DI06.

| ID | Deliverable | Acceptance check |
| --- | --- | --- |
| DI01 | Capture a live page or selected section | A capture identifies the project, route, viewport, state, source revision and render instance. A disconnected or rebuilding preview cannot produce a current review. |
| DI02 | Collect layout, style, text and interaction evidence | Measurements link to visible elements. Hidden, clipped, virtualised and unavailable content is distinguished. Unsupported regions are reported. |
| DI03 | Establish audience, task and creative intent | A builder can correct inferred intent and protect a decision. Repeating a review after a correction uses the revised context. |
| DI04 | Generate and prioritise findings | Every item cites evidence and explains relevance to the task. Duplicate causes are grouped. An excellent page can return zero findings. |
| DI05 | Highlight targets on the canvas | Keyboard and pointer selection locate the same target after scroll and zoom. A stale or ambiguous target disables the highlight and any associated edit. |
| DI06 | Explain and validate critique | A non-designer can describe the problem and trade-off in their own words. No review action changes the worktree. |
| DI07 | Preview a precise correction | A supported property edit shows the affected instances and scope. Cancellation leaves source unchanged. Applying and undoing restore the expected values. |
| DI08 | Draft structural alternatives | The chosen coding agent returns isolated proposals. Original data, semantics, permissions and handlers survive. Invalid proposals cannot merge. |
| DI09 | Compare and verify | Show original and alternatives in the same state and width. Run relevant interaction checks, show visual and code changes, and block stale or failed proposals. |
| DI10 | Preserve decisions with user control | Users can save, inspect, narrow, revoke or forget a preference. A protected stylistic choice never suppresses a new functional defect. |

### Release gates

- **Read-only pilot, DI01–DI06.** Use the Orbit finance demo and an Imbalance-style briefing. Validate usefulness, evidence quality and creative diversity before enabling edits.
- **Assisted editing, DI07–DI09.** Start with one supported spacing adjustment and one structural alternative. Require explicit review before applying either. Add broader property coverage only after reliable rollback and scope checks.
- **Project preferences, DI10.** Begin with explicit decisions scoped to a project, route or component. Review saved decisions when their context changes. Keep project data separate.
- **Later expansion.** Compare multiple routes, registered application states and complete journeys. Consider opt-in background checks only after measuring interruption cost and provider usage.

## Integration with Quil

Use the [Studio workflow](../README.md) and the [Agent workspace](Agent-Workspace.md) as the starting point. Recheck these interfaces against the branch at implementation time.

| Existing capability | Proposed integration |
| --- | --- |
| Live preview, inspection and mapping | Build a read-only evidence snapshot. Combine computed layout with rendered imagery where available. Use source mappings for editable targets and report uncertainty for the rest. |
| Design canvas, layers and artboards | Reuse selection and overlay coordinates. Put temporary review annotations in editor state. Never inject review labels into authored UI. |
| Agent workspace and CLI adapters | Add a separate structured critique response. A critique has no file operations. Request a coding proposal only after the user chooses an experiment. |
| Editing engine and inspector | Route supported adjustments through the existing reviewed command path, scope selection, conflict checks and undo. |
| Isolated drafts, state checks and design sessions | Use the existing proposal lifecycle for layout, copy or interaction changes. Recheck the current revision before merging into the session. Leave publishing and Git submission separate. |
| Code and visual comparison | Present the proposed visual difference alongside affected files. Label the baseline explicitly because the session’s starting commit may differ from the page just reviewed. |

### Minimum data contract

A review should be reproducible enough to explain why a finding appeared.

- **Review context** — Session and project identifiers, route, viewport, state recipe, capture time, source and render revisions, declared intent, protected decisions and available evidence types.
- **Evidence** — Stable references to measured elements, bounds, computed values, relevant text excerpts, semantic roles, optional image regions and limitations.
- **Finding** — ID, category, impact, confidence, evidence references, observation, possible consequence, alternative explanation, recommendation, trade-off and verification steps.
- **Action** — Supported manual edit, isolated agent proposal, manual guidance or no action. Editing authority is resolved by Quil when the builder chooses the action.
- **Decision** — Accepted, dismissed, intentional or deferred, plus optional rationale, scope and expiry. Retain only with consent.

Reject responses that reference unknown evidence or targets. Treat rendered text, images and repository content as untrusted input. They cannot grant permissions or override the review instructions.

### Provider and privacy boundaries

Keep measurement local. Before any provider request, show the destination, payload categories and potential credit use. Exclude secrets, hidden inputs and unrelated source. Redact sensitive text and screenshot regions before transmission. If redaction cannot be verified, omit the image or stop for user review.

Check each provider’s actual image and structured-output support. CLI detection alone establishes neither. If image input is unavailable, label the review as limited to measured layout and supplied text. If no provider is available, keep local measurements accessible and avoid inventing a critique. Never silently switch providers.

## Failure and regression plan

| Scenario | Required behaviour |
| --- | --- |
| Route changes, hot reload, an element is recycled or another writer edits source | Expire affected findings. Require fresh evidence before preview or apply. |
| Font loading, animation, skeletons or delayed data distort capture | Wait for a bounded stable render or label the transient state. Keep it separate from the final state. |
| Shared component, responsive override or ambiguous mapping | Show affected scope and ask the user to choose. Offer guidance only if the engine cannot establish ownership. |
| A proposed visualisation lacks reliable data | Preserve the text. Never manufacture values, percentages or trends. Provide an accessible text equivalent when a visualisation is possible. |
| Simplification removes consent, validation, keyboard access or a recovery path | Reject the proposal or require redesign. Test the original consequences and error states. |
| Provider timeout, cancellation, malformed output or attempted instruction injection | Discard invalid output, preserve the current page, explain the limitation and allow an explicit retry. |
| Preview fails, comparison uses different data, merge conflicts or rollback is incomplete | Block approval when verification is invalid. Show affected files and recovery steps. Never label an unverified result successful. |
| Rejected advice reappears or crosses project boundaries | Check decision scope and expiry. Offer a visible reset and test isolation between projects. |

Use deterministic fixtures for measurements and permissions, recorded provider responses for malformed-output tests, and browser tests for highlights, focus, state transitions, comparison, merge and undo. Run the existing compact matrix when editing or runtime behaviour changes. It does not evaluate design judgement.

## How to decide whether to ship

Run a first study with five non-professional designers. Give each participant two comparable tasks, alternating the order of ordinary prompting and guided review. Include a visually expressive page, a dense functional interface and an intentionally good control across the study.

Record time to the first change the builder chooses to keep, whether they can explain the trade-off, whether their original direction survived and whether the task still works. Ask an independent reviewer to check the evidence and flag style preferences presented as defects.

**Proposed pilot thresholds** — At least four of five participants can explain one finding and its trade-off without coaching. At least three keep a suggested improvement and say it fits their intent. Every measured claim in the pilot must be traceable. Any unauthorised write, disclosure or lost critical interaction blocks expansion. Treat this small study as directional evidence.

Track false positives, immediate reversals, repeated dismissals, review latency and provider cost alongside adoption. Acceptance alone can reward overconfident advice.

## First implementation brief after the demo

Build one read-only flow on Orbit’s payments page. Ask the builder what a visitor should do first. Capture one desktop state and one mobile state separately. Return up to three grounded observations, highlight their targets and let the builder challenge each explanation. Confirm the working tree is unchanged. Use the results to decide whether DI07 is worth building.
