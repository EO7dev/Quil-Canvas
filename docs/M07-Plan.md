# M07 · Deterministic transformations and live controls

Baseline: merged M06 at `5201e2617d623cfb9999aea944b78befa2ef65e8`, contract v0.12. See [issue #7](https://github.com/EO7dev/Quil-Canvas/issues/7), [IXDE plan](IXDE-Plan.md) and [editor toolkit](Editor-Toolkit.md).

## Reuse rather than rebuild
The imported-app visual resolver already handles supported JSX styles and forwarded/default props, direct CSS Modules, and restricted compiled width. The M05 layout probes own layout assessment; M06 owns gesture, preview, cancellation, recovery and history. The local coordinator alone writes authored files. Legacy desktop and sample transformations do not establish support for imported apps.

## Delivery slices
1. Exact patch primitive: immutable file/revision-bound UTF-16 replacement, validated nonoverlapping spans, deterministic diff and lossless inverse. Reuse it in JSX/CSS and command history/writer; no filesystem access in the primitive.
2. Generalize the M06 numeric command to supported fixed width, height and uniform radius. Retain old padding capabilities and journal compatibility. Require selected property identity in all new evidence and history. Existing explicit relative/fill/hug/auto remains on its tested discrete path.
3. Spacing/gaps: existing uniform or independent edges/axes, prove shorthand/logical ownership and parent/child layout. Reject overlapping declarations.
4. Alignment, typography, colour and borders: bounded typed values; property-specific parsing, render evidence and restoration. Do not infer editable source from computed style.
5. Literal content and conditions: syntax-aware literal text, no dynamic/translated text, injection-safe escaping; explicit supported tokens and conditions only.

Each new control must pass source ownership and revision checks, preview/cancel without writes, one confirmed save, reload, preservation of unaffected source and scope, exact undo/redo and failure tests. Keep unsupported combinations visible as refusals. No multi-file visual transactions, structural rewriting, implicit scope expansion, new journal or duplicate writer. Report implemented slices separately; do not close M07 on partial delivery.

## M07c bounded implementation profile

- Fixed whole-pixel spacing: existing individual physical padding edges, horizontal/vertical linked axes, and flex/grid gap (uniform, row or column). Literal JSX and direct CSS Module shorthands/longhands are eligible only when all requested slots have unique existing source ownership. Refuse overlapping, dynamic, nonpixel, missing, logical start/end alias and non-horizontal-LTR contexts. A mixed axis is not a scalar.
- The edited declaration retains unrelated spacing values. A shorthand may expand in its own bounded syntax span; no new style, class, source file or writer is introduced. For direct repeated syntax, only explicitly confirmed shared scope is offered; forwarded props, compiled utilities, conditional live spacing and margins remain excluded.
- Gap requires a real bounded flex/grid container and stable visible in-flow children, with nowrap flex. Both simulation and managed preview refuse resizing; save and history rely on the exact recorded property, gap owner and source bytes. Existing M06/M07b commands remain supported.
- Required evidence: test exact source, independent reload, unaffected sides/peers, cancellation/no writes, one save, guarded inverse, gap owner/child geometry, malformed and substituted property, missing ownership, conflicting shorthand/longhand/logical declaration, unsafe layout and full CI.

## M07d bounded appearance implementation profile

- Typed base-rule live controls: text alignment, horizontal grid self-alignment, vertical grid/flex self-alignment, nowrap flex/grid item alignment and justification, generic font family, fixed pixel font size/line height/letter spacing, numeric font weight, font style, opaque text/background/border color, uniform nonzero border width/style, and opacity in tenths. The original integer pixel commands retain their type and protocol.
- The finite property-specific grammar accepts only canonical typed intent values, never arbitrary CSS or source from the studio/agent. The same validator runs at the host and guest; every capture, scope, draft, assessment, receipt and replay binds the selected property. Typed updates cannot be sent through the discrete visual write endpoint.
- Only existing direct literal JSX and CSS Module declarations are eligible; no guessed inline styles, arbitrary families, token replacement, shorthand conversion, conditional overrides, forwarding, compiled or injected style edit. Uniform border longhands require visible supported borders on every side. Text-related controls require a bounded visible text leaf, and alignment requires demonstrated movement within stable existing layout without resizing. Inherited, dynamic, mixed or overlapping sources fail closed. Direct shared styles require explicit global scope; no new page/instance override.
- The temporary managed sheet is removed and baseline appearance/geometry verified before the guarded single-file write. Actual canonical computed values, bounded geometry, alignment movement and overflow are checked by property; paint-only edits may not change layout. Fresh independent read and exact inverse remain mandatory. A match does not prove unvisited routes, font glyph availability or all runtime states.
- Browser and protocol tests cover the bounded profile, cancel/no-op, injection/cross-property substitution, missing and ambiguous ownership, stale concurrent source, mixed numeric/typed history and independent reload. Full CI evidence belongs in PR #69; do not claim unsupported CSS, responsive/state or arbitrary framework coverage.

Zero tracking is canonicalized to `0px` only in render evidence, because CSSOM may serialize that computed length as `normal` ([CSS Text 3, tracking](https://www.w3.org/TR/css-text-3/#letter-spacing-property)). Authored `normal` or inherited values remain ineligible; tests retain explicit zero-pixel source and check actual text width after positive tracking and restoration.
