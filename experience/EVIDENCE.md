# Evidence ledger

Compiled 30 December 2026 from the original 21 engineering accounts, GitHub records, the supplied demo audit, and the subsequent implementation and test sessions. The implementation baseline is [b5d05a6](https://github.com/EO7dev/Quil-Canvas/commit/b5d05a67da530eff670145c91595f2538f7752da). This documentation pass did not rerun the product suites.

## How to read a status

- **Observed** records an event or historical report. Its explanation may still be tentative.
- **Verified** identifies a particular check with an observed outcome. It covers only the named fixture and revision.
- **Inferred** marks a lesson or rationale drawn from the work. The proposed alternatives may never have been executed.
- **Unresolved** means the evidence cannot settle an important question.
- **Superseded** marks a conclusion replaced by later evidence. Preserve the previous conditions and link the replacement.

Status applies to the account at its checkpoint. For example, the original missing merge history is an observation. The later controlled merge verifies a specific repair. Broader combinations still need testing.

## Historical source review

The [original catalogue](00-experience-index.md) and E001–E021 preserve the supplied retrospective accounts. The repository edition adds navigation, pins moving document references and replaces private discussion links with this ledger. The firsthand audit is summarized below. Repository artifacts document the interventions and checks. They do not independently reproduce the original audit. Original run logs and private messages are not bundled.

| Records | Where to check | Boundary |
|---|---|---|
| E001–E003 | [Centered resize](https://github.com/EO7dev/Quil-Canvas/pull/28), [transforms](https://github.com/EO7dev/Quil-Canvas/pull/24), [responsive tokens](https://github.com/EO7dev/Quil-Canvas/pull/26), [shared scopes](https://github.com/EO7dev/Quil-Canvas/pull/30) | Controlled callers, properties and layout |
| E004–E007 | [M01](../docs/M01-Verification.md), [runtime](https://github.com/EO7dev/Quil-Canvas/pull/63), [inspection](https://github.com/EO7dev/Quil-Canvas/pull/64), [state](../docs/M03.5-Verification.md) | Project discovery, ownership and named scenarios have distinct permissions |
| E008–E011 | [M05](https://github.com/EO7dev/Quil-Canvas/pull/67), [M06](../docs/M06-Verification.md), [property expansion](https://github.com/EO7dev/Quil-Canvas/pull/69) | Count numeric updates separately from pointer samples. Historical suite totals overlap |
| E012–E013 | [Original matrix](https://github.com/EO7dev/Quil-Canvas/pull/69), [expanded profiles](https://github.com/EO7dev/Quil-Canvas/pull/70) | PR #69 reports the 199 failures and 900/900 follow-up. PR #70 describes 2,700 cases and a smaller local follow-up. The E013 breakdown of 2,689 initial and 11 retry passes remains attributed to the original account. No fresh validation of that total |
| E014–E016 | [M08](../docs/M08-Verification.md), [M09](../docs/M09-Verification.md), [M10](../docs/M10-Verification.md), [Hybrid Apply](../docs/Hybrid-Apply-Verification.md) | Controlled proposals and real filesystem tests. Preserve platform and scope limits |
| E017–E018 | [Connector](../docs/Connect-Verification.md), [CSS-in-JS](../docs/CSS-IN-JS.md), [layout benchmark](../docs/M05-Read-Only-Assessment.md) | Fixture HTTPS, narrow benchmarks and end-to-end browser timings answer different questions |

## Audit and response

The supplied audit identified [13cfa3f](https://github.com/EO7dev/Quil-Canvas/commit/13cfa3f4b60d39fce91279bb12d64652165d4aef). The follow-up [Studio fixes](https://github.com/EO7dev/Quil-Canvas/commit/8054ecb3ea17e896df808a9e33c3925421444b01) were tested locally on Linux with Node 24.24, Chromium 158 and Next 16.5.3 for the Next fixtures. See [the accounts](MEMORY.md) for qualifications.

| Audit observation | Follow-up and remaining uncertainty |
|---|---|
| E019 · First draft loaded before launching the second 29/30, simultaneous 3/30, dedicated dependencies simultaneous 3/30 | E025 · Shared dependencies passed 30/30 for each order in the [stress harness](../tests/draft-stress.mjs). The dedicated-dependency variant was not rerun here. Cause of each historical 504 remains unproven |
| E020 · Agent merge changed disk while Code showed no session edits | E026 · [Studio test](../tests/agent-workspace.mjs) checked two paths through the Code API and reversal. [Registry](../runtime/change-registry.mjs) limits detailed agent snapshots after 32 MiB cumulatively |
| E021 · Cases 16 and 17 lacked proof, 21 passed on retry. Recovery recorded 69/69 restorations with 69 reselections and 42 HTTP 400 responses | E027–E028 · Three selected cases passed before and after timing changes. Three undo/redo pairs and a final undo passed without pointer reselection. No full soak repeat or classification of every historical RPC error |
| E029–E030 · During profiling one run timed out at Adjust padding live and another failed to find the addition after review reads were interrupted | [Workspace test](../tests/workspace.mjs) now waits for the intended layer and the selected patch. These checks establish test preconditions. The exact scheduling of the earlier failures remains uncertain |

## Browser performance ledger

E022–E024 describe the [performance change](https://github.com/EO7dev/Quil-Canvas/commit/b5d05a67da530eff670145c91595f2538f7752da). Local headless Chromium, 1440 × 900, reduced motion, 20 timed samples per interaction per run. The [harness](../tests/workspace.mjs) uses the 19th sorted sample. Each column below is a separate run, in order. The original audit reported 217 ms selection and 222 ms preview. Its protocol differs, so a percentage improvement would be misleading.

| p95 in milliseconds | Run 1 | Run 2 | Run 3 |
|---|---:|---:|---:|
| Repeated pick | 19.2 | 24.1 | 31.9 |
| Alternating elements | 35.8 | 33.9 | 27.8 |
| Input to frame observing computed padding | 42.1 | 63.2 | 35.3 |
| Playwright fill through computed padding | 162.9 | 77.3 | 118.7 |
| Cached board switch | 43.5 | 54.6 | 71.5 |

Both selection measurements met the sub-50 ms target in these three runs. Preview missed once in the browser and three times using driver timing. Cached switching missed twice. An animation callback cannot confirm display presentation. Physical hardware, three unfamiliar users, full matrix qualification and hosted CI remain separate work.

## Globals hardening follow-up

The December 31 local candidate is based on Studio revision `9669af1f9952990cc2964dd05324cc542c885758`. [Globals release evidence](../docs/Globals.md) records first failures, candidate changes and exact verification. E031 is bounded to reviewed style definitions and mounted samples; E032 records verified competing-writer and process-death cases, not universal filesystem guarantees.

E033 records the independently installed candidate's passed Tailwind, CSS transition and delayed-font paths after first-pass failures. This does not certify arbitrary asynchronous application states or every framework generation.
