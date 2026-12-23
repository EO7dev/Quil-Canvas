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
