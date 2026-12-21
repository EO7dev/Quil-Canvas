import { read } from "../src/engine/stylesheet.mjs";
// Serialized only into the trusted bundled studio, never into user projects.
function inspect(source, expected, rebuild) {
  const doc = document.querySelector(
    'iframe[title="Orbit cards"]',
  )?.contentDocument;
  const rules = doc?.getElementById("rules");
  if (!rules || doc.querySelectorAll("article").length !== 2) return false;
  if (rebuild) {
    const fresh = doc.createElement("style");
    fresh.id = "rules";
    fresh.textContent = source;
    rules.replaceWith(fresh);
  } else if (rules.textContent !== source) return false;
  return Object.entries(expected).every(([id, values]) => {
    const nodes = doc.querySelectorAll("article#" + id);
    if (nodes.length !== 1) return false;
    const el = nodes[0],
      cell = el.parentElement;
    const style = doc.defaultView.getComputedStyle(el),
      grid = doc.defaultView.getComputedStyle(cell);
    const a = el.getBoundingClientRect(),
      b = cell.getBoundingClientRect();
    const width = parseInt(values.width);
    const offset =
      (360 - width) * { start: 0, center: 0.5, end: 1 }[values["justify-self"]];
    return (
      grid.display === "grid" &&
      grid.gridTemplateColumns === "360px" &&
      grid.direction === "ltr" &&
      b.width === 360 &&
      b.height === 216 &&
      style.boxSizing === "border-box" &&
      style.aspectRatio === "auto" &&
      style.transform === "none" &&
      style.maxWidth === "none" &&
      style.padding === "19px" &&
      style.overflow === "hidden" &&
      style.justifySelf === values["justify-self"] &&
      style.borderRadius === values["border-radius"] &&
      a.width === width &&
      a.height === 184 &&
      a.left - b.left === offset &&
      a.top - b.top === 16
    );
  });
}
export function layoutCheck(wc, source, rebuild) {
  const expected = {
    operating: read(source, "operating"),
    reserve: read(source, "reserve"),
  };
  const args = [source, expected, rebuild]
    .map((value) => JSON.stringify(value))
    .join(",");
  return wc.executeJavaScript("(" + inspect.toString() + ")(" + args + ")");
}
