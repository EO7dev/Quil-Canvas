# Quil editor scope after M04.5

Use this decision alongside the [editor toolkit](Editor-Toolkit.md) when planning editor work. The [M04.5 implementation notes](https://github.com/EO7dev/Quil-Canvas/blob/d480f82e705f70990ecc1156db82719f0c260347/docs/Scoped-Editing.md) describe the feature branch. MVP targets below still require implementation and testing.

**Release goal.** A user can refine a real screen, choose where the change applies, save it, check the result and undo it without translating the design into code. A tool can ship for a documented set of source patterns. When Quil cannot isolate the requested change, it must leave the source untouched and explain why.

## Decisions on the four limitations

| Area | Required for MVP | Planned after MVP | Fully deferred, with no planned release |
| --- | --- | --- | --- |
| Changes across files | One coordinated file per edit, revision checks, recovery and guarded undo. Reading several files to resolve a component is allowed. | Group related writes, recovery and undo when a single user action requires several files. | Unrestricted project-wide refactoring from a visual edit. |
| Third-party components | Use verified public inputs and application-owned styles. Preserve explicit overrides. | Add adapters for frequently used libraries, including documented variants, slots, theme tokens and CSS variables. | Editing installed packages, private library internals or generated class names. |
| Responsive and state-specific overrides | Retain the supported CSS Module breakpoints and pseudo-classes. Keep the existing active Tailwind width path. Clearly identify the rule being changed. | Extend conditional editing to common Tailwind variants, plain CSS and supported CSS-in-JS patterns. Add combined conditions and verified application-state editing incrementally. | Inferring a business state solely from appearance or silently applying a failed conditional edit to the base style. |
| Styling beyond four size controls | Build everyday layout, typography, appearance and content tools during the editor phase. | Add advanced effects, motion controls and deeper content stress testing. | Freeform vector illustration and unrestricted canvas positioning that ignores the application's layout. |

**Page scope stays in the MVP.** Use existing props, styles and scoped overrides to change one instance, a page or a shared default wherever Quil can prove the scope. An independent page-level inheritance system is fully deferred. A page edit must preserve explicit instance decisions, even when their values happen to match the current default.

**M06 live-edit boundary.** The first [command lifecycle slice](M06-Plan.md) handles existing uniform integer pixel padding in the base rule. It reuses current single-file source strategies and advertises only proved scopes. Existing discrete responsive/state edits remain separate; a live base edit never silently removes an active scenario or CSS state pin. Complete cancellation, duplicate-request handling, conflict detection, journal recovery and undo/redo are required before extending the live control set.

## MVP acceptance scenario

Use an imported card on Checkout and Reports. Give one Checkout card an explicit compact style.

1. Adjust gap, padding, alignment and sizing. Change the title's typography, colour and literal copy. Refine the card background, border and radius.
2. Apply a supported page edit. Reload both routes and confirm that the compact card and Reports retain their original values.
3. On a supported CSS Module, edit one breakpoint and one hover rule separately. Check both sides of the breakpoint and the resting state.
4. Verify the saved source and the rendered value separately. Label inactive, mismatched and unverified results accurately. A single mounted match cannot establish product-wide correctness.
5. Undo a change. Repeat after an agent modifies the same file and confirm that undo refuses to overwrite the newer work.

If the component needs a new prop in one file and a caller change in another, stop before writing either file. Never substitute a product-wide edit.

## Post-MVP sequencing

1. **Expand rule and component coverage.** Prioritize patterns that repeatedly block real edits. For each adapter, test the targeted view and an unaffected view after reload, including override preservation and undo.
2. **Enable multi-file edits when required.** Before enabling the first such operation, reserve all files, validate every revision, stage the complete change and record recovery information. Test failure after each write, process interruption, conflicting agent changes and grouped undo. Preserve intervening work and report unresolved recovery explicitly.
3. **Extend visual refinement.** Add gradients, layered shadows, blur, transition timing and realistic content previews once core editing is reliable. Keep temporary test data out of application source.

Fully deferred items have no backlog commitment. Revisit them only through an explicit product scope decision. Safety restrictions on overwriting unrelated work and silently widening scope apply to every release.
