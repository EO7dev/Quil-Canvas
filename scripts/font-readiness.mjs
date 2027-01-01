// Runs in the browser. Next emits an adjusted local fallback for a web
// font. Linux may lack that local face even when the primary is loaded.
export async function settleFonts() {
  await document.fonts.ready;
  const faces = [...document.fonts];
  for (const face of faces) {
    if (face.status !== "error") continue;
    const name = face.family.replace(/["']/g, "");
    const primary = name.endsWith(" Fallback") && name.slice(0, -9);
    if (
      !primary ||
      !faces.some(
        (f) =>
          f.family.replace(/["']/g, "") === primary &&
          f.status === "loaded" &&
          f.style === face.style,
      )
    )
      throw Error("Missing font");
    // A face with this suffix could also be requested directly.
    for (const node of document.querySelectorAll("body *")) {
      if (!node.getClientRects().length) continue;
      const stack = getComputedStyle(node)
        .fontFamily.split(",")
        .map((s) => s.trim().replace(/["']/g, ""));
      if (stack.includes(name) && stack[0] !== primary)
        throw Error("Missing primary font");
    }
  }
}
