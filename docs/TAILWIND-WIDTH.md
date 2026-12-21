# Tailwind width inspection

Use `createMapper(root, approvedFiles, buildInputs, { tailwind: "app.css" })` with the project's Tailwind Vite plugin before the Quil plugin. Include the JSX file and the original stylesheet in approvedFiles. Include relevant lockfiles and configuration in buildInputs. After selection, call `session.tailwindWidth(observation, 336)`.

The adapter compares the installed versions, approved input, compiler output, full live CSSOM, active media conditions and original JSX. It returns a candidate range in the original literal, an emitted declaration range for inspection, the compiled selector, the effective interval and a reason for each disabled scope. The interval uses an inclusive lower bound and an exclusive upper bound. A null upper bound means no proven later winner in this stylesheet.

## Supported fixture

The measured combination uses Tailwind and @tailwindcss/vite 4.3.5, Vite 8.4.4 and React 19.3.1. The initial adapter takes one utilities stylesheet, an explicit file scan and an integer pixel theme.

```css
@import "tailwindcss/utilities.css" layer(utilities) source(none);
@source "./main.jsx";
@theme { --spacing: 4px; --breakpoint-md: 768px; --breakpoint-lg: 1024px; }
```

Run `npm run check:tailwind` with CHROMIUM set to the browser executable, or QUIL_TEST_ELECTRON=1 and HEADLESS=1 for Linux Electron. Two isolated projects use fresh Vite and production compilers. Only the disposable candidate copy replaces the first md:w-80 with md:w-[336px]. The mapper never writes to either project.

| Viewport | Original token | Original px | Candidate px | Protected sibling px |
| ---: | --- | ---: | ---: | ---: |
| 767 | w-64 | 256 | 256 | 256 |
| 768 | md:w-80 | 320 | 336 | 320 |
| 900 | md:w-80 | 320 | 336 | 320 |
| 1023 | md:w-80 | 320 | 336 | 320 |
| 1024 | lg:w-96 | 384 | 384 | 384 |
| 1280 | lg:w-96 | 384 | 384 | 384 |

A separate test sets the prefix to tw, spacing to 5px and md to 840px. The important md rule wins even above lg. Removing lg also leaves an open upper bound on the regular md rule. JSX token order does not choose the winner.

## Boundaries

The candidate requires a direct literal on a host JSX element, one complete width per breakpoint, and a matching computed width. Size utilities affect two axes and remain protected. Duplicate sources, spreads, dynamic construction, unknown variants, plugin directives, extra stylesheets, missing output and stale inputs block the proposal. An active width cannot authorize editing the spacing scale. Every candidate requires independent caller, scope, layout, compilation and persistence validation before any future write.

Tailwind v3, default full imports, multiple scan roots, rem scales, custom utilities and other compiler versions remain unverified. No compatibility percentage is implied.
