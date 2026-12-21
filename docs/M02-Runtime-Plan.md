# M02 · Live application runtime

[Parent #2](https://github.com/EO7dev/Quil-Canvas/issues/2) · [v0.5](../contracts/Quil-Engine-Contract.md#m02--runtime)

Open a selected app from the project picker, approve local execution or attach to an existing server, then navigate one live view as an external agent edits files. Stop returns to the studio. An approved project runs code with the user's local privileges. No installation, uploads, cloud execution, collaboration, agent control or general editing.

## Work and acceptance

| Phase | Deliverable | Acceptance and failure test |
|---|---|---|
| M02.1 | Contract and wire types | Distinguish M01 pairing, project selection, launch consent and preview identity. Reject incomplete tuples, extra fields and obsolete versions. |
| M02.2 | Runtime controller | Own at most one session per connection. Reject competing opens, stale handles and cross-project results. Cancel in-flight startup on shutdown. |
| M02.3 | Approval | Show actual script, manager, workspace and risk. Consume the exact grant once. Reject changed manifest, lock, config, missing dependencies, unknown manager and unsupported scripts before spawning. |
| M02.4 | Process ownership | Start a dedicated child bound to loopback. Enforce strict port, bounded startup, crash reporting and owned process cleanup, including timeout and disconnect. |
| M02.5 | Attach | Require explicit local origin and project evidence. Reject redirects, wrong app, nonlocal server and arbitrary paths. Never signal an attached server. |
| M02.6 | Preview host | Separate the imported frame from sample controls and privileged transports. Reject top-level navigation and show a fallback for unavailable frames. Keep the studio usable. |
| M02.7 | React/Vite | Use the project's installed Vite with a development-only bridge. Do not rewrite config or author files. Exercise JSX, TSX, live CSS and broken builds. |
| M02.8 | Bridge | Bind sender window, origin, session, project and new document challenge. Reject stale or forged messages. Uninstrumented pages remain interaction-only. |
| M02.9 | Evidence | Reject late draft sequence 1 and 2 after 3, delayed clears and old documents. Remove draft overrides before checking the receipt's exact revision. Missing or transformed evidence times out without declaring success. |
| M02.10 | Routes | Support detected, manual and parameterized local paths. Observe in-app navigation when instrumented. Show actual route after redirects. Do not crawl routes. Refresh discovery on file changes. |
| M02.11 | Viewports | Provide presets and bounded custom width. Resize the live frame and invalidate old viewport evidence. |
| M02.12 | Context | Preserve natural state during compatible updates. Distinguish source hints from observed motion and application-provided local scenarios. No arbitrary state injection, replay or network mocking. |
| M02.13 | Recovery | Report loading, rebuilds, errors, stale frames and disconnects. Preserve the last frame when possible. Never assume HTTP success or a reload proves rendering. Provide retry and stop. |
| M02.14 | Verification | Run real launch, external change, recovery, route, viewport, attachment and shutdown checks. Report actual fixture scope and timing. Keep all M01 and sample safeguards. |

## Compatibility and measurement

Prioritize React/Vite with installed dependencies and a plain vite script. Support other stacks through interaction-only attachment where identity and embedding can be established. Do not guess how to execute framework-specific scripts. One active application per session. Only grant richer capabilities on evidence. M03 owns selection, M04 owns property mapping.

Measure local attachment (<2 s), studio delay after server readiness (<500 ms), extra update latency (<150 ms), file notifications (<500 ms), and crash detection (<3 s) separately from compilation. Record observed samples and gaps. Check repeated cycles for leaked processes and watchers. Target three independently authored applications. Synthetic fixtures do not establish general framework compatibility.
