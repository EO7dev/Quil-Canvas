import { alignments, limits } from "./rules.mjs";
// Convert a screen-space delta once, relative to the original pointer-down.
// Center anchor moves both edges. End anchor uses the left handle.
export function resize(initial, delta, scale, align) {
  if (
    ![initial, delta, scale].every(Number.isFinite) ||
    scale <= 0 ||
    !alignments.includes(align)
  )
    throw Error("Invalid geometry");
  const d = align === "center" ? 2 : align === "end" ? -1 : 1;
  return Math.max(
    limits.width[0],
    Math.min(limits.width[1], Math.round(initial + (d * delta) / scale)),
  );
}
