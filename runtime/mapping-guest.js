// Runs only on an explicit inspection request. Never send text, location or
// stylesheet bytes to MCP. The host independently reads the approved files.
const authoredMirrors = new Map();
// Direct Vite CSS can carry an appended inline source map. Only separate a
// compiler suffix at the recorded source boundary. Callers still hash the
// complete authored prefix and verify the mounted stylesheet independently.
function authoredStyleText(record, style, text) {
  if (!record?.direct || record.moduleCss || record.style !== style ||
      record.text !== text || !Number.isSafeInteger(record.sourceLength) ||
      record.sourceLength <= 0 || record.sourceLength >= text.length) return text;
  const suffix = text.slice(record.sourceLength);
  return /^\s*\/\*# sourceMappingURL=data:application\/json[^,\s*]*,[A-Za-z0-9+/=]+ \*\/\s*$/.test(suffix)
    ? text.slice(0, record.sourceLength) : text;
}
async function mappingEvidence(
  node,
  view,
  identify,
  epoch,
  scenario,
  activation,
  property,
  current,
) {
  const digest = async (value) =>
    Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
      ),
      (n) => n.toString(16).padStart(2, "0"),
    ).join("");
  if (!view.target.site) return { error: "UNMAPPED" };
  if (
    (view.context.scenario && !activation) ||
    (scenario && scenario !== "verified")
  )
    return { error: "UNVERIFIED" };
  if (
    view.identity === "uncertain" ||
    view.animated.some((k) =>
      [property, "all", "ancestor", "unknown"].includes(k),
    )
  )
    return { error: "AMBIGUOUS_SOURCE" };
  try {
    if (document.getElementsByTagName("*").length > 4096)
      return { error: "UNSUPPORTED" };
    const modules = [...(previewDriver.modules() ?? [])];
    const owners = modules.filter(([, m]) =>
      m.sites?.includes(view.target.site),
    );
    if (owners.length !== 1) return { error: "UNMAPPED" };
    const [file, entry] = owners[0];
    const compiled = property === "width" ? compiledWidth(node) : null;
    const styles = [],
      loaded = [{ file, revision: entry.revision, output: entry.output }];
    if (compiled?.file) {
      const item = modules.find(([key]) => key === compiled.file)?.[1];
      loaded.push({
        file: compiled.file,
        revision: item.revision,
        output: item.output,
      });
    }
    if (property !== "text" && !compiled) {
      let styleSize = 0;
      for (const [id, m] of modules) {
        if (!m.css || !m.style?.isConnected) continue;
        const text = m.style.textContent;
        styleSize += text?.length ?? 0;
        if (styleSize > 4000000 || loaded.length >= 128)
          return { error: "UNSUPPORTED" };
        const source = authoredStyleText(m, m.style, text);
        if (!source || text !== m.text || (await digest(source)) !== m.revision ||
            !m.style.isConnected || m.style.textContent !== text)
          continue;
        styles.push({
          file: id,
          viteId: m.style.getAttribute("data-vite-dev-id"),
          text: source,
        });
        loaded.push({ file: id, revision: m.revision, output: m.output });
      }
    }
    if (!current()) return { error: "STALE_TARGET" };
    const instance = view.target.instance;
    const capture = quilEvidence.openProbe({
      origin: location.origin,
      nonce: "",
      styles,
      live: { node, identify, mirrors: authoredMirrors, textOnly: property === "text" || !!compiled },
    });
    const data = capture?.({ instance });
    if (!data || !current()) return { error: "STALE_TARGET" };
    const literalCopy=property==="text"&&data.literal&&view.text!==null&&node.childNodes.length===1&&node.firstChild?.nodeType===3&&
      appearance.validText(node.firstChild.data)&&data.text===node.firstChild.data&&view.text===data.text.slice(0,160);
    const textHash =
      property === "text" &&
      view.text !== null &&
      data.literal && (data.text === view.text || literalCopy)
        ? await digest(data.text)
        : null;
    delete data.route;
    delete data.calls;
    data.classes = null;
    data.text = null;
    if (!current()) return { error: "STALE_TARGET" };
    const { layout, state, routeInstance, viewport } = view.context;
    const evidence = {
      compiled,
      data,
      epoch,
      activation,
      loaded,
      ordinal: entry.sites.indexOf(data.site),
      textHash,
      context: {
        layout,
        state,
        routeInstance,
        viewport,
        scenario: scenario ?? null,
        states: view.states,
      },
    };
    if (JSON.stringify(evidence).length > 400000)
      return { error: "UNSUPPORTED" };
    return { value: evidence };
  } catch {
    return { error: "UNSUPPORTED" };
  }
}
