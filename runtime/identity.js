function createIdentity() {
  let attributes = [];
  const fixed = [
    "data-quil-key",
    "data-key",
    "data-index",
    "aria-rowindex",
    "aria-posinset",
  ];
  let fields = fixed;
  function configure(items) {
    const next = items
      .filter(
        (r) => !r.stale && /^data-[a-z][a-z0-9-]{0,40}-id$/.test(r.attribute),
      )
      .map((r) => r.attribute);
    if (JSON.stringify(next) === JSON.stringify(attributes)) return false;
    attributes = next;
    fields = [...attributes, ...fixed];
    return true;
  }
  function key(el) {
    const chain = [];
    for (let p = el; p; p = p.parentElement)
      for (const name of fields) {
        if (p.hasAttribute(name)) chain.push([name, p.getAttribute(name)]);
      }
    return JSON.stringify(chain);
  }
  function confidence(el) {
    let seen = false;
    for (let p = el; p; p = p.parentElement) {
      for (const name of fields) {
        if (!p.hasAttribute(name)) continue;
        if (!attributes.includes(name) && name !== "data-quil-key") {
          if (
            !attributes.some((k) => p.hasAttribute(k)) &&
            !p.hasAttribute("data-quil-key")
          )
            return "uncertain";
          continue;
        }
        const value = p.getAttribute(name);
        if (
          !value?.trim() ||
          !p.parentElement ||
          p.parentElement.childElementCount > 2048
        )
          return "uncertain";
        for (const sibling of p.parentElement.children)
          if (sibling !== p && sibling.getAttribute(name) === value)
            return "uncertain";
        seen = true;
      }
    }
    return seen ? "declared" : "mounted";
  }
  return {
    configure,
    key,
    confidence,
    relevant: (name) => fields.includes(name) || name === "data-quil-site",
  };
}
