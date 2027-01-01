# Agent workspace demo

Start Quil from this checkout on Node 24.11+ within 24.x. Install dependencies once with `npm ci --ignore-scripts`. Use a trusted project with a working npm dev script. For a real app start from a clean Git checkout. Quil creates a design session.

```sh
npm run practice -- --agent codex
# Or, after closing the practice session
npm run studio -- /absolute/path/to/app --agent claude
```

Use the private link printed in the terminal. Open the project, inspect npm, review the dev script and approve launch. Open **Agent** when Live. Use the local launcher for this workflow. Hosted, attached, direct and standalone packaged connector sessions do not offer this complete draft workflow.

## Provider setup and access

| Preferred agent | Executable | Proposal channel |
| --- | --- | --- |
| claude | claude | Headless text with tools disabled |
| codex | codex | Ephemeral read-only exec |
| antigravity | agy | Prompt file and JSON response |
| opencode | opencode | JSON text events |

Install and sign in to your preferred CLI separately. Quil looks for a binary on PATH outside the project and node_modules. Detection does not establish authentication, billing, model access or version compatibility. The adapters are experimental. Direct generation runs your chosen CLI, may consume paid credits and may transmit project content. Quil passes a limited environment, including the home directory for CLI login. API keys supplied only by environment variables are omitted.

The optional `--agent` flag also prints MCP configuration for an external agent in the same session worktree. Use the printed command and arguments in your client's local configuration. Keep the connector running. Only the separate `--claude` option attempts automatic local registration. Avoid sharing terminal links or committing client settings. Direct edits by an external agent in that worktree bypass variation review. Ask it to return a proposal only when comparing options.

Generation gives the CLI a filtered source copy including current unsaved-to-Git file changes, plus a brief with selection, route, state hints, file paths, source examples and root AGENTS.md or CLAUDE.md instructions. Hidden files, .git and .env files are excluded. Review source for embedded secrets first. A copy isolates ordinary file edits. A trusted executable still has your OS account permissions. Draft previews run project code, link installed dependencies and can use local or remote services. Keep production credentials and payment endpoints out of the demo.

## Try a functional change

Select **New page**, target `/payments/new` and request two variations.

> Add a transfer page linked from Payments. Reuse the app router, store, currency formatter and input components. Keep recipient and amount on validation failure. Disable duplicate submissions. Show pending, retry and confirmation states. Use the existing demo service. Give each state a reproducible recipe. Never send a real payment.

1. Use **Generate** or review and copy an external brief. Import one response at a time. An edited request, changed parent or changed session source requires a fresh brief.
2. Open **Review changes**. Read every changed file and inspect the state recipes. Preview each option to compare two live artboards horizontally. Switch between phone, tablet and desktop widths. A state button opens its starting route. Follow the listed steps interactively or use **Check states** for automated replay and captures.
3. Select **Refine** to fork a draft. For manual changes, review it and choose **Edit in Quil**. Open the separate tab and launch the copied app. Return to the original tab and choose **Stop and retain edits** before reviewing again.
4. Review again and choose **Merge selection**. Quil checks the session and source revisions, uses Git three-way file merges for independent edits and rejects overlaps. A failed state check blocks that draft until corrected and rechecked. Checks are optional. **Undo last merge** requires the merged snapshot to remain unchanged. Review the result in Code before using the usual design session checkpoint and submission flow. Quil never automatically merges to main.

## State and file contract

**Discover states** requests just the states object below, with no name, route or files at the top level. Suggested states and hook names are hints. Registered runtime scenarios and current selection supply additional context. Selecting a hint starts an edit request. Implement durable state changes in application logic, including any development-only fixture entry points. Draft recipes expire with the preview and are not automatically registered as persistent MCP fixtures.

Example response for an existing route that already imports this component

```json
{
  "name": "Retry transfer",
  "route": "/payments",
  "files": [
    {
      "path": "src/Retry.tsx",
      "content": "export function Retry({ retry }: { retry: () => void }) { return <button onClick={retry}>Retry</button> }"
    }
  ],
  "states": [
    {
      "label": "Pending after retry",
      "route": "/payments",
      "steps": [{"click": "button:has-text('Retry')"}],
      "expect": "[role=status]"
    }
  ]
}
```

Return complete files. Use local routes, Playwright selectors and only click or fill steps. A fill step takes a selector in `fill` and text in `value`. Checks open fresh browser contexts and restrict page requests to the preview origin. They cannot prove API correctness. Without a visible target assertion Quil reports render-only evidence. Check captures are bounded and can omit larger images.

## Limits and recovery

- Up to three sequential variations per request, six drafts in memory and two running previews or editors. Stop a preview to free its slot. Cancel stops generation. Already completed drafts remain reviewable.
- Up to 24 JS, JSX, TS, TSX or CSS files per proposal, 200,000 bytes of JSON, 512,000 combined changed source bytes and 32 MiB of captured project files. Large monorepos, symlinks in source, dependency changes, deletes and config edits are outside this workflow.
- Stale approvals require a fresh review. On conflict, refine from the current session. On a failed write Quil attempts rollback of completed files and reports rollback conflicts. Inspect Git before retrying after interruption. The rollback is in memory and cannot recover a killed process.
- If the CLI fails, check the installed version and login in your own terminal or use the external handoff. Provider stderr stays out of the UI.

## Verification

Set CHROMIUM to the installed Chromium executable. Install Orbit dependencies with `npm ci --prefix practice --ignore-scripts`. Use the repository's Next test dependencies and set QUIL_NEXT_MODULES to their node_modules directory for compact checks.

```sh
npm run check:agents
node --test --test-concurrency=1 tests/connect.mjs tests/connect-browser.mjs tests/local.mjs tests/runtime.mjs tests/design-sessions.mjs tests/inspection.mjs
npm run check:compact
```

The agent tests use controlled CLI processes and real local Vite and Chromium sessions. No paid live model call is required. Compact rotation zero executes 38 original matrix tests. The plan checks the union of the rotation names without executing the full matrix. This is sampled coverage. Use `npm run check:compact -- --only=16` to reproduce an individual case.

### Live Codex smoke test

Sign in to Codex on the machine running Quil. Check `codex login status` and make sure your CLI profile is writable. If you use a custom profile, set CODEX_HOME before launching Quil. Quil forwards the Codex profile path, proxy settings and TLS certificate paths to Codex. The proposal command uses read-only mode with shell tools disabled. Quil includes project guidance in the brief and skips automatic instruction discovery in the disposable directory.

The opt-in command below sends a small synthetic React fixture to the real provider and can consume credits. It opens the studio, selects Codex, generates an interaction, checks the rendered state in Chromium, merges the reviewed fixture and undoes the change. Run it only with a trusted CLI and test environment.

```sh
npm run build:connect
QUIL_LIVE_CODEX=1 node --test tests/live-codex.mjs
```

The ordinary agent tests remain offline. To exercise the Next.js save race, run `node --test tests/next-source.test.mjs` and `npm run check:compact -- --only=16`. The browser case pauses the writer during replacement and still requires verified save, undo and redo.
