# Compare bill splitting designs in Orbit

Run `npm run practice` after installing Quil. Approve the local preview and choose **Split a bill** in Planning, or open `/split` from the route field.

The active design is **Receipt**. Enter $100.00 and three people. The first person gets $33.34 and the next two get $33.33. Go back to change the amount, confirm once and try a new split. The last split stays available as you navigate until you reload. The demo never sends a payment. **Review bill split** and **Bill split saved** are also available as standalone scenarios.

## Try the other two designs without model credits

1. Open **Agent** and choose **Current session** as the starting point and `/split` as the target. Enter a request such as “Compare the Circle layout.”
2. Choose **Prepare external handoff**. Paste the entire contents of [circle.json](circle.json) into **Agent response** and choose **Import proposal**. You can do this without copying the brief or sharing it externally.
3. Repeat with [quick-split.json](quick-split.json). Each proposal replaces just the split component and its stylesheet. Use the matching Orbit revision to avoid overwriting custom changes.
4. On each card, choose **Review changes**, read the diff and approve **Preview artboard**. Compare at 390 px. Type 100 in one and 25 in the other. The two previews should remain independent.
5. **Check states** replays validation, review and success in Chromium. **Merge selection** changes the practice project. **Undo last merge** restores Receipt if the files have not changed since merging. Closing the preview clears drafts.

The alternatives live outside the running app. They share the same route and application state contract. Quick split includes a fix that prevents Back and New split from accidentally submitting the form.

## Repeat the regression checks

Run `npm run check:orbit` with Chromium installed. The comparison test runs against a disposable copy, checks independent results, merges one selection, checks its file contents and undoes it. It uses the saved proposals. Generating new versions with a live provider is a separate action and may consume credits.
