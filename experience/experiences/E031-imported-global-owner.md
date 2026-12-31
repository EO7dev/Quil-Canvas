# E031 · The imported theme and the opaque font were different problems

**Retrieval cues** — CSS imports, Tailwind v4, shadcn, compiler source maps, adopted stylesheets, exact owner, opaque stylesheet

## What happened

The real shadcn-admin theme inventory could find an authored primary color, but preview refused it. Its runtime stylesheet was produced from an index CSS file importing both Tailwind and the theme. A matching value in that stylesheet was not enough to establish ownership of the theme file.

After inspecting the actual Vite compiler output with diagnostic source maps enabled, the map gave exact source positions for the selector and declaration, including the imported file and its content. The local compiler record could bind that declaration to the authored revision rather than infer from the import graph.

The first mapped attempt still refused. Browser inspection established a cross-origin font stylesheet whose CSSOM could not be read, plus two constructed stylesheets. Those were separate from the proven imported declaration.

## What changed and what we saw

The owned Vite bridge checks exact compiler mappings, source content and authored file identity. The browser checks the loaded stylesheet and actual matching rule. An unrelated readable constructed stylesheet no longer blocks the rule, but a competing readable rule still does. Opaque external sheets are not an identity certificate; the review identifies the limitation and measures only the mounted sample. A tool that cannot inspect the entire cascade cannot claim it did.

The real upstream theme preview later succeeded, and the following save and exact-byte undo succeeded in the controlled upstream checkout. The full qualification run is recorded in the release report. The earlier refusal and later transition/restore failures were retained separately.

## When to reconsider

A map that resolves only the selector or omits source content is not sufficient. Do not confuse marker provenance with an actual winning declaration or all-route effect coverage. Arbitrary compiler transformations, CSS-in-JS providers, shadow DOM and unobserved routes may still require refusal. Do not weaken the wrong-stylesheet counterexample.

## Evidence

[Baseline revision 9669af1](https://github.com/EO7dev/Quil-Canvas/commit/9669af1f9952990cc2964dd05324cc542c885758) · [Globals verification](../../docs/Globals.md) · [Vite provenance](../../runtime/vite-global-provenance.mjs) · [Browser adversarial tests](../../tests/globals-adversarial.mjs) · [Real upstream lane](../../tests/globals-shadcn.mjs)

---

**Observed** · [Evidence and limits](../EVIDENCE.md) · [Task index](../MEMORY.md)

Related accounts · [E002](E002-the-right-number-was-not-proof-of-the-right-owner.md) · [E003](E003-transform-chains-and-runtime-abstractions-changed-ownership.md) · [E013](E013-webpack-success-concealed-a-turbopack-and-custom-config-gap.md)

Further reading · [runtime and frameworks](../04-runtime-and-frameworks/README.md)
