# Quil Connect

Use Node 24.11+ (24.x) and npm in a trusted React project. This release candidate has no native installer. Do not run an unverified registry package. Use the verified tarball, or a pinned release once published.

Run `quil-connect --doctor` to inspect setup, `quil-connect --local` for the bundled test studio or `quil-connect --studio=https://YOUR-TRUSTED-ORIGIN` for a compatible hosted studio. Only enter an origin you trust to edit this project. Keep the private URL secret. Choose the application and approve its development script in the studio. Use Ctrl+C to close.

Optional `--claude` requests project-local registration. Use `--mcp` for manual stdio setup. The agent can inspect and propose through Quil. Other tools can write independently. Installations and changes outside Quil require separate review.

## Running the local candidate

From a trusted application directory with a package.json, use an absolute path to the tarball.

```sh
npm exec --offline --ignore-scripts --package=/path/to/quil-connect-1.0.0.tgz -- quil-connect --doctor
npm exec --offline --ignore-scripts --package=/path/to/quil-connect-1.0.0.tgz -- quil-connect --no-open
```

The local candidate serves the test studio. A release built with the production origin opens only the hosted studio and excludes the local HTML. Omit `--no-open` to request default browser launch. For a monorepo, start at the workspace manifest and pick the application in Quil. A nested package selected independently is a different grant. Avoid overlapping project sessions.

## Agent and recovery

Use the optional flags only for a trusted agent. Start the connector before reconnecting the MCP client. One client at a time can connect. Claude Code registration needs a native executable on PATH. Registration is local to the project. Existing or failed registrations may require manual review with `claude mcp list`. Review the printed instruction before submitting it to an agent. Avoid sharing the private URL, terminal logs or the contents of the connector session directory.

Closing the agent leaves the connector running. Ctrl+C stops the connector. To restart after a hard crash, check the owner PID and ensure that the old connector and preview really stopped before removing the affected stale JSON session record under ~/.quil-connect. Never delete the transaction journal to clear a session lock. The next project discovery checks for interrupted transactions. Leave ambiguous files untouched until reconciled.

## Updates

Use `--version` locally. After the registry release is verified, `--check-update` optionally queries the public npm registry for the package name and latest version. This never installs anything. Finish or recover edits, stop Quil Connect, then launch a verified pinned version. For rollback select a previously verified compatible release. Never force an older reader to open an incompatible journal.
