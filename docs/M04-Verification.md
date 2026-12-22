# M04 · Live source inspection

The source explanation remains a read-only operation. [Scoped editing](Scoped-Editing.md) describes the separate studio write path and the supported live compiler profiles.

## Try it

Use Node 24 and the locked dependencies. Run `npm run build` and start the local studio or MCP host. Open a React/Vite project and approve a supported development script, or have the paired agent register a server with Quil’s Vite plugin. A plain attachment remains interaction-only.

Navigate to the intended screen in **Interact**. If needed, activate a registered offline scenario. Choose **Edit**, select an element, pick a property and click **Explain source**. The studio displays current mounted impact. If more than one mount uses the owner, click **Review shared source** within 15 seconds. The source readout shows the authored value, computed CSS value, relative file, line, half-open UTF-16 range, render site and available media and layer conditions. Local component calls are lexical candidates. Their order does not identify which call produced a particular mount.

A payment list can show 20 mounted buttons using one JSX literal and only 19 using the same width. A local override can own the twentieth width. Neither number says how many consumers exist on other screens or in unloaded data. The scenario used to reach this render does not constrain a base rule to that scenario.

## Supported evidence

| Area | Live behavior |
| --- | --- |
| JSX and TSX | Verify the original opening tag against the indexed file and revision. Resolve one direct literal text node matching original source. Refuse expressions, nested content, private fields and text beyond the inspection limit of 160 UTF-16 units. |
| CSS | Accept direct pixel width, height, uniform padding or border radius, and justify-self start, center or end. Evaluate supported selector specificity, media, layers, importance, explicit inheritance and order. A competing opaque rule, inline override, ambiguous fallback, dynamic expression or unsupported cascade can block a property. |
| State | Check the registered provider, scenario ID, version and document-local activation counter. Refuse failed, unverified or pending transitions and uncertain identities. An unobservable reuse of a DOM node remains undetectable. Geometry confidence is independent of source attribution. |
| Scope | Shared review unlocks one source explanation. A single matched mount remains read-only. Neither outcome can authorize an edit or coordinated patch. |
| Limits | Explicit queries only. At most 4,096 document elements, 127 stylesheet records, four million stylesheet code units, 400,000 serialized evidence characters and 512 KiB per mapping request. Smaller queries can still exceed bridge deadlines. Other RPCs retain the 4 KiB limit. |

The browser captures matched rules only on request. The host checks the source lease, original bytes and regenerated marker, then runs the existing resolver. It checks files again after resolving. The studio repeats capture and discards a mismatched result. Module output digests participate in freshness checks. They are reported by the development runtime and do not independently authenticate arbitrary transforms. Use trusted development applications.

## Agent workflow

1. Connect to the selected workspace and call `get_selection` for its current instance.
2. Call `explain_property` with the instance and property. A successful reply has an opaque owner ID and trace, mounted count, media condition flag, coverage and scope.
3. Pass the same instance, property and trace to `get_impact` or `get_edit_scopes`. These repeat validation. The host retains at most 64 traces and 64 one-use reviews for 15 seconds. After a mismatch, reselect if necessary and request a fresh explanation. MCP has no shared approval operation.

## Reproduce the checks

Set CHROMIUM to a Chromium executable. After building, run `npm run check:live-mapping`, `npm run check:states`, `npm run check:inspection`, `npm run check:mapping` and `npm run check:scope`.

The live suite checks both launch paths, duplicate responsive values, expected source ranges, TSX with Unicode and CRLF, a repeated list with one override, uncertain identity, expressions, inline competition, malformed module IDs, marker mismatches, changed evidence, replay, expiry, HMR and production output. The StrictMode state test checks that resetting an active scenario revokes the previous trace even when a base CSS rule is unchanged.

## Remaining gates

General compiler chains, automatic page-wide coverage, large-document mapping and latency gates remain open. The supported Next.js and Vite profiles, scoped writes and one-step undo are described in [Scoped editing](Scoped-Editing.md). Layout validation, render rollback and multi-step history remain separate work.
