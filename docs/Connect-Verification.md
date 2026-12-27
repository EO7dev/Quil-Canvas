# Quil Connect local verification

This is a development candidate against Quil-Canvas main at fb1d98109122531f84a2c1d824d0609554a4ddd2. The scoped npm name and version are proposed. No registry ownership, release, deployment or hosted CI result is implied.

## Evidence

Linux x64, Node 24.24.0. The local build uses the repository's installed dependencies. The connector tests install the packed artifact offline into temporary directories with a clean npm cache and no install scripts.

| Check | Coverage |
| --- | --- |
| npm run check:connect | Build and 7 connector cases. Offline npm exec, doctor, malformed arguments, symlink manifest, manager conflicts, root replacement, duplicate process, idle expiry, credential replay, wrong origin and protocol, creation, editing, deletion, rescan and restart. |
| MCP in the connector suite | Real SDK client and stdio relay, failed mutual authentication, required connect, proposal-only tools, disconnect without studio loss, rotated credentials, unavailable agent fallback and simulated Claude CLI registration. |
| npm test | 201 engine and integration cases including stale evidence, recovery and hybrid approval. |
| node --test tests/coordination.mjs | 16 coordination and external writer cases. |
| Browser tests | 6 local transport cases, 6 hybrid cases and 1 local connector workflow. Separate hosted workflow exercised the same connector browser test against a pinned HTTPS origin. |

The connector browser test launched Vite after studio approval, observed an external CSS change from 200 to 246 pixels, waited for catalog rescan and selected the rendered element. The hosted candidate omitted local HTML, refused another origin and local mode, and failed release packaging without a studio origin. Playwright supplied the built HTML at https://studio.example with real loopback RPC and live Vite. The environment lacked standalone Chrome. Browser checks used Electron 45.8.2 Chromium via local Playwright adapters, including a visible headless window for cross-origin selection. The browser denial test exposed a request sent despite an explicitly denied permission. The client now checks permission before pairing. No assertions or timeouts in existing tests were relaxed.

## Open release checks

- Real HTTPS deployment, redirects, permissions in supported standalone browsers, enterprise network policies and default browser launch.
- Windows and macOS clean-machine tests, access controls on the session directory, crash cleanup and process termination. Node 24.11 is the configured lower bound, not the version tested.
- Real Claude Code registration, reconnect across versions, conflicts with existing configuration, permissions and removal. The stub checked arguments only. Manual MCP remains available.
- Registry scope ownership, release rights and dependency notice review. The update check used simulated registry responses. Exercise a real upgrade and compatible rollback before distribution.
- Separate application environments and layouts need their own qualification. No expansion of Hybrid Apply scope is implied.

## Live editing follow-up

Linux x64, Node 24.24.0, standalone headless Chromium 158. The local connector and a separate release candidate pinned to https://studio.example exercised the browser workflow. The HTTPS page was served by a Playwright fixture. Real DNS, TLS, browser permission prompts and customer network policy remain open checks.

### State ownership

Run `node --test tests/artboards.mjs` with CHROMIUM set for Vite. For Next.js 16.5.3 with React installed, set QUIL_NEXT_MODULES to the fixture node_modules directory and run `node --test tests/next-artboards.mjs`. In addition to direct sizing, the registered-state cases cover both routers with Webpack and Turbopack, edit padding and literal copy, compare the exact source, reopen Default and reselect the state to verify the result.

The state-only operation changes a direct JSX branch owned by the registered ID. For example, in a component with a stable parameter named state, an exact guard can separate empty billing from Default.

```jsx
function Card({state}) {
  if (state === "billing.empty") {
    return <main><article style={{padding:16}}>Empty bill</article></main>
  }
  return <main><article style={{padding:16}}>Default bill</article></main>
}
```

Only use a discriminator that represents the real state in production. The guard limits the source patch to that branch. Other calls that enter the identical branch will also see the edit. Quil does not infer new business conditions or inject preview IDs into production. A shared operation requires confirmation and a matching sharedState ID. Dismiss the prompt to leave shared code untouched. If a source lacks a distinct branch, ask the agent to separate it before editing. A saved receipt alone cannot establish visual correctness. Reopen the state and refresh registration when a declared dependency changes. History requires matching scenario evidence and selection.

### Reload recovery

In the primary preview, initially empty uncontrolled search inputs with stable IDs or names and text inputs named search, query, filter or q qualify automatically. For other public text fields or textareas use a unique key such as `data-quil-preserve="catalog-filter"`. Set `data-quil-private` on a field or container to exclude it. Never put secrets in search fields. Duplicate keys, password fields, files, disabled controls and autofilled inputs are excluded. The browser uses a single in-memory handoff of up to 32 entries of 2048 characters each, expiring after 30 seconds. Query strings, fragments, explicit route changes, new user interaction and artboard transfers are excluded.

For controlled React views, install one application-owned development adapter. For example, inside a component with a tab state use the following effect. Change the key when the meaning of the data, account or workspace changes. Keep the key opaque and non-sensitive. Restore UI state only. Do not replay network operations, invalidate credentials or capture a whole store.

```jsx
useEffect(() => {
  const adapter = {
    key: "catalog.v1",
    save: () => tab,
    restore: next => {
      if (["Overview", "Items"].includes(next)) setTab(next)
    }
  }
  window.__quilReload = adapter
  return () => {
    if (window.__quilReload === adapter) delete window.__quilReload
  }
}, [tab])
```

The adapter returns a synchronous bounded string and must validate its contents before applying it. The new document has up to three seconds to register the same key. Missing, incompatible or throwing adapters fall back to the fresh application view. The browser never sends the checkpoint to the connector or coding agent.

See [deployment plan](Quil-Deployment-Plan.md) for release gates.
