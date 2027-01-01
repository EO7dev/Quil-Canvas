# Quil Canvas demo release checklist

Use a fresh copy for each rehearsal or recording. Leave boxes open until verified on the presentation machine. A GO covers only the rehearsed demo.

**Presenter** __________  **Date** __________  **Commit** __________  
**Machine / browser** __________  **Evidence or recording** __________

## 1. Prepare before recording

- [ ] Use a clean, disposable checkout of `feat/quil-react-studio`. Record `git rev-parse --short HEAD` above and confirm `git status --short` is empty.
- [ ] Check Git, npm, Node 24.11+ within 24.x and desktop Chrome or Chromium. Set `CHROMIUM` to the browser executable if needed.
- [ ] From the Quil root, run `npm ci --ignore-scripts` and then `npm run practice`. Let the first build and Orbit dependency installation finish before presenting.
- [ ] Keep the terminal running. Hide the private pairing URL, notifications, personal tabs and credentials from the recording.
- [ ] Choose **Open project → Inspect npm → Review dev**. Verify the practice folder and script, then **Approve and start**. Wait for **Live**.

**Orbit uses simulated funds. Practice writes to real files in the Quil checkout.** Resetting a scenario or restarting the server leaves applied source edits in place.

## 2. Rehearse the core story

| Done | Show | Pass when |
| --- | --- | --- |
| [ ] | **Preview** → Payments → Review transfer | The review state appears. Reset returns to the default flow. |
| [ ] | Transactions → Empty, then Connection error | Each state is distinct and can be reset. |
| [ ] | Overview → **Design** → Default → **Select** | Clicking inside the balance card's left edge selects it. Layers shows its parent hierarchy. |
| [ ] | **Padding → Adjust padding live → This instance** | Change 30 to 38. The preview responds. Escape cancels and the file stays unchanged. |
| [ ] | Repeat the adjustment and press Enter | The new spacing persists. Verify the change with `git diff -- practice/main.jsx` in a second terminal. |
| [ ] | **Code** → Inline and Split | The correct file and the 30 → 38 change appear. No unrelated edits are present. |
| [ ] | **Visual diff** below the patch | Capture `/` in Default at desktop width. Compare side by side and drag the slider. Confirm the spacing change. |
| [ ] | Change to mobile and capture again | Both images use the new width and the same state. If showing tablet or another fixture, rehearse those too. |
| [ ] | Return to **Design** → **Undo adjustment** | Reselect the card if needed. Padding returns to 30. Verify `git status --short` is empty. |

## 3. Optional segments

Only include segments that pass a rehearsal on the same commit.

- [ ] **Real repository** — Stop practice. Use a trusted, clean React/Vite sample with a working lockfile. Run `npm run studio -- "/absolute/path/to/app"`. Record the session ID and worktree path privately. Verify the Code header shows `quil/<id>`.
- [ ] **Isolation and recovery** — Apply one change. Confirm the original checkout is clean and the worktree contains the change. Stop Quil and resume with `npm run studio -- "/absolute/path/to/app" --resume SESSION_ID`. Verify the edit persists. Use `--diff SESSION_ID` for the full session history of tracked changes.
- [ ] **Agent edit** — Verify the actual agent connection, target worktree, approval, diff and recovery beforehand. Skip this segment if any step is unverified.
- [ ] **Review handoff** — Show a local checkpoint only after reviewing every tracked and staged change. Keep remote pushes, live PR creation and merges out of the standard demo.

## 4. Recovery during the demo

| Symptom | Action |
| --- | --- |
| Pairing link expired | Stop the previous connector. Relaunch practice or resume the same session ID. Open the new private link within five minutes. |
| Preview stalls | Check **Recover preview** before retrying launch. Confirm the selected app and script. |
| Screenshot missing or stale | Check Chromium, route and fixture. Wait for edits to settle and recapture. Never present old images as current. |
| Undo unavailable | Reselect the edited element and inspect the Git diff. Preserve unexpected changes and switch to a fresh demo copy if necessary. |
| Live run cannot recover | Use a verified recording and identify it as prerecorded, or skip the affected segment. |

## 5. Decide and close

- [ ] **GO** only when setup and the core story pass end to end, the recording view is private and a recovery path is ready.
- [ ] **HOLD** if source edits, undo, file isolation or screenshot accuracy remain uncertain. Record the failed step and rerun it before presenting.
- [ ] After presenting, choose **Stop preview**, press Ctrl+C and check both working trees if using a session. Keep any unfinished work.

**Decision** __________  **Skipped segments** __________  **Issues to revisit** __________

Public distribution, billing, hosting, broad framework certification and multiplayer are outside this demo milestone.

[Setup and session commands](../README.md) · [Orbit walkthrough](Quil-React-Studio.md)
