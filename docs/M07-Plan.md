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
