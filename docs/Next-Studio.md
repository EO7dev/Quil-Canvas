# Next.js Studio preview

Quil runs trusted Next.js 16 projects on a local development server. Use an installed project with a dev script of `next dev`, optionally followed by `--webpack`, `--turbo` or `--turbopack`. Review the launch and approve only code and dependencies you trust. The temporary directory isolates edits. It is **not a security sandbox**. Server code can read local files, contact services and perform mutations.

## Preview settings

Most projects need no additional settings. When needed, place a literal JSON object in `quil.next.json` in the selected app. Each setting is optional and disabled by default.

```json
{
  "ignoreEnvFiles": true,
  "publicEnv": { "NEXT_PUBLIC_LABEL": "Demo" },
  "allowProxy": true,
  "ephemeralAuthSecret": true
}
```

- **NX01** — Dotenv files are never loaded by Quil. An example file is ignored. Other dotenv files block launch unless explicitly ignored. Public variables are exposed to the browser. Use synthetic data only. The Next child receives selected OS variables and preview values. Regular images and fonts under public are snapshotted at review and checked during launch. Limits are 4,096 entries, 16 levels, 16 MiB per asset and 64 MiB total. Restart after asset changes. No links or arbitrary file copies.
- **NX02** — Static Next options include `images.unoptimized`. TypeScript may extend a local `./tsconfig.base.json` or the exact shared base at the granted workspace root. Shared settings only supply compiler flags. Keep paths and plugins local. Quil does not run arbitrary config callbacks or import sibling package source.
- **NX03** — Tailwind 3 supports a literal TypeScript config with conventional content globs, theme data, optional forms plugin and default PostCSS pair with Autoprefixer 10. Tailwind 4 accepts declared, installed tw-animate-css and shadcn companion stylesheets. Rendering a utility, variable or component does not imply write access. Simple CSS Module classes unrelated to conditional classes retain source evidence. Ambiguous targets remain ineligible.
- **NX04** — One indexed proxy or middleware hook may run after explicit opt-in. A generated Auth.js secret lasts one preview session. Use local test services for API and auth flows. Production credentials are unnecessary for the benchmark.
- **NX05** — Open a dynamic route under Pages and enter actual segments. The optional catch-all can be blank. Unknown slots and intercepting routes cannot reliably identify a standalone page. Use the app to reach those states.
- **NX06** — Exercise server components, loading boundaries, route handlers and Server Actions through the running app. Test actions only against disposable data. These flows do not turn backend logic into visually editable source.
- **NX07** — Local Studio visual comparison runs two separately staged servers after approval. Both revisions must be trusted. Capture accepts same-origin browser GETs and the framework HMR socket. Redirects, runtime errors, dependency changes and stale observations invalidate the result. Browser restrictions do not constrain server-side requests. Agent checks reject a redirect instead of claiming the requested page passed.
- **NX08** — Navigation and generation checks refresh authored inputs. Static chunk requests avoid a full source scan. Retired inspection replies cannot answer a newer request. Treat a saved but unverified outcome as a reason to check status and source before retrying.

## NX09 regression procedure

Use the repository's Node version, install dependencies, build with `npm run build:connect`, and run `npm test`. Set CHROMIUM to the browser executable and QUIL_NEXT_MODULES to an absolute node_modules directory with Next 16 and React 19. The configured starter also needs TypeScript 6, React and Node types, Tailwind 4 and its PostCSS adapter. Run `node --test tests/next-workflows.mjs` for server workflows and comparison. The broader suite uses `npm run check:next`.

The separate browser benchmark uses [Vercel Next Learn](https://github.com/vercel/next-learn/tree/bb2558441a6673ab76c89914c25018bffa27a2ba/dashboard). Install dependencies with npm in a disposable starter-example or final-example directory. The tested installation used `npm install --legacy-peer-deps --ignore-scripts --package-lock=false` with Next 16.5.3. The upstream manifest uses latest tags, so check resolved versions before comparing results.

```sh
QUIL_NEXT_LEARN=/absolute/path/to/starter-example node --test tests/next-learn.mjs
QUIL_NEXT_LEARN=/absolute/path/to/final-example QUIL_NEXT_FINAL=1 node --test tests/next-learn.mjs
```

The test stages the app, config and assets with npm's installed lock metadata. It leaves the upstream app source alone. The completed version uses a temporary Auth.js secret and replaces the Google font module with empty class names in the copy. It checks the unauthenticated redirect and theme colour. Both runs require a real edit, verified render, separate browser read and verified undo with byte-exact source restoration. This benchmark does not cover hosted fonts, an authenticated database session or production builds.

## NX10–NX15 operating guide

### Approve a preview

The local launch review reports the selected compiler, mounted home, eligible source boundary, declared read-only packages and comparison mode. A literal `--port` or `-p` between 1024 and 65535 is accepted after the compiler flag. Quil uses an isolated port. Literal `basePath` and `trailingSlash` apply to catalog routes. Enter the full mounted path when navigating manually.

Use installed, declared packages. The bounded `transpilePackages` profile checks for a unique physical installation, pins supported script, JSON and CSS inputs, and rejects nested dependencies and links. Packages share a 512-entry, 2 MiB source budget with a 128 KiB per-file limit. Compiled output and shared dependency source remain read-only. Scoped TypeScript presets may supply reviewed compiler flags with bounded relative inheritance. Aliases belong in the project. Reopen the preview after changing dependencies, config or assets.

For projects with executable Next config, run the following from the Quil checkout.

```sh
npm run preview:next -- /absolute/app
npm run preview:next -- /absolute/app --trust-config REVIEW_DIGEST
```

The first invocation inspects source. The second starts an uninstrumented loopback server in a disposable copy. Open its URL in a separate browser. Stop with Ctrl+C. The digest covers supported source files and Next package metadata. Dependencies must be separately trusted. Application code and plugins run with host permissions. Keep secrets outside the app. This preview excludes dotenv files, skips Studio editing and does not load the Studio database provider.

### Signed-in previews

Provide QUIL_NEXT_POSTGRES_URL to the local Studio process through a private environment. Use a loopback PostgreSQL URL with explicit user, password and database. Query strings and fragments are rejected. Provision a disposable database and least-privilege credentials. Never supply production data or secrets. Check the database name on the approval screen. The server receives POSTGRES_URL. Use ephemeralAuthSecret for Auth.js and allowProxy only after reviewing the app's request hook. Restart Studio to change the service. The server can run real actions even when the editor makes no source edits.

Automatic comparisons and agent preview actions are disabled with this service. They require equivalent isolated seeds. Use a fresh browser login for independent checks. Stop on mismatched account, record, route, session or data version. Saving and undoing source do not roll back application data. Check the receipt before retrying any operation after lost connectivity.

Original app fonts stay in the app. In addition to public assets, Quil copies reviewed local font and icon files in app, pages, src and fonts within the shared traversal budget. QUIL_NEXT_SYSTEM_NETWORK=1 forwards selected system proxy and CA settings for builds needing remote fonts. Authenticated proxies are rejected. This setting does not enforce offline isolation. A browser font error can prevent verification. Resolve the asset failure before evaluating typography. Offline Google font substitution is unsupported.

### Run acceptance tests

Install dependencies and run npm run build:connect first. Use Node 24, set CHROMIUM and QUIL_NEXT_MODULES as above and run heavy lanes sequentially. The two upstream acceptance tests require Linux, disposable app directories, npm installed metadata and these additional settings.

- QUIL_DASHBOARD points to the Next Learn final-example above with its original font module, Next 16, working bcrypt and postgres.js installed. The harness changes the dev script in the copy to Webpack. QUIL_PG_BIN points to a working PostgreSQL bin directory with initdb, pg_ctl and postgres. Run as a non-root user with OpenSSL available. The test creates its own temporary TLS cluster, role and random login.
- QUIL_TURBOREPO points to [Turborepo basic](https://github.com/vercel/turborepo/tree/680c0fc5bbe12a81c9f26c869d6fd7001f68d711/examples/basic). QUIL_TURBO_MODULES points to a standalone npm node_modules tree containing Next, React, TypeScript, type declarations and physical copies of packages/ui and packages/typescript-config under @repo. Both copies use an explicit transpilePackages setting for @repo/ui.

```sh
node --test tests/*.test.mjs
node --test --test-concurrency=1 tests/next-workflows.mjs tests/next-native.mjs
node --test tests/next-authenticated.mjs
node --test tests/next-monorepo.mjs
node --test --test-name-pattern='pages renders and persists fixed' tests/next-preview.mjs
QUIL_NEXT_CYCLES=20 node --test --test-name-pattern='app renders and persists fixed' tests/next-preview.mjs
```

Keep initial failures separate from reruns. A closed port alone is insufficient. Check the closed event, mirror removal, process exit, console output, original source bytes and fresh-browser measurements. Do not promote the release on a wrong-source write, unexpected database change, leaked credential, stale comparison or false verification.

### Protected comparison for local test adapters

Run the additional Next Learn lane with the same environment as the signed-in test.

```sh
QUIL_ISOLATED_REVIEW=1 node --test tests/next-authenticated.mjs
```

A trusted local harness may set the comparison function's isolate callback. Studio RPC cannot supply a callback, credentials or cookies. The adapter must provision two disjoint read-only fixtures, prove account, role, record, seed, route and data revision from its own evidence, authenticate into fresh browser contexts, and dispose of both fixtures. The included integration creates separate TLS databases and roles and checks that each rejects DELETE. The adapter owns this guarantee. Browser request filtering alone cannot prevent server code from making external calls. Only use trusted projects with disposable resources. Regular database-backed Studio sessions remain blocked from automatic comparison and agent preview.
