function measureLayout(el, css, parent, p, animated) {
  let confidence = animated.length ? "unstable" : "exact",
    cell = null,
    flex = null;
  for (let n = el; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (
      s.transform !== "none" ||
      s.translate !== "none" ||
      s.rotate !== "none" ||
      s.scale !== "none" ||
      s.perspective !== "none" ||
      s.offsetPath !== "none" ||
      s.clipPath !== "none" ||
      s.maskImage !== "none" ||
      s.zoom !== "1" ||
      (s.overflow !== "visible" && s.borderRadius !== "0px")
    ) {
      if (confidence !== "unstable") confidence = "approximate";
      break;
    }
  }
  if (p?.display.includes("flex"))
    flex = {
      direction: p.flexDirection,
      wrap: p.flexWrap,
      siblings: parent.childElementCount - 1,
    };
  if (
    p?.display.endsWith("grid") &&
    confidence === "exact" &&
    p.direction === "ltr" &&
    p.writingMode === "horizontal-tb" &&
    css.position !== "absolute" &&
    css.position !== "fixed" &&
    ["normal", "start", "stretch"].includes(p.justifyContent) &&
    ["normal", "start", "stretch"].includes(p.alignContent)
  ) {
    function axis(template, start, end, gap) {
      const parts = template.split(" ");
      if (parts.length > 256 || !parts.every((x) => /^\d+(\.\d+)?px$/.test(x)))
        return;
      const tracks = parts.map(parseFloat);
      const from =
        start === "auto" && tracks.length === 1 ? 0 : Number(start) - 1;
      const to =
        end === "auto"
          ? from + 1
          : /^span \d+$/.test(end)
            ? from + Number(end.slice(5))
            : Number(end) - 1;
      if (gap !== "normal" && !/^\d+(\.\d+)?px$/.test(gap)) return;
      const g = gap === "normal" ? 0 : parseFloat(gap);
      if (
        !Number.isInteger(from) ||
        !Number.isInteger(to) ||
        from < 0 ||
        to <= from ||
        to > tracks.length ||
        !Number.isFinite(g)
      )
        return;
      const sum = (a, b) => tracks.slice(a, b).reduce((x, y) => x + y, 0);
      return [sum(0, from) + g * from, sum(from, to) + g * (to - from - 1)];
    }
    const x = axis(
        p.gridTemplateColumns,
        css.gridColumnStart,
        css.gridColumnEnd,
        p.columnGap,
      ),
      y = axis(p.gridTemplateRows, css.gridRowStart, css.gridRowEnd, p.rowGap);
    if (x && y) {
      const b = parent.getBoundingClientRect();
      cell = {
        x:
          b.left +
          parseFloat(p.borderLeftWidth) +
          parseFloat(p.paddingLeft) -
          parent.scrollLeft +
          x[0],
        y:
          b.top +
          parseFloat(p.borderTopWidth) +
          parseFloat(p.paddingTop) -
          parent.scrollTop +
          y[0],
        width: x[1],
        height: y[1],
      };
      confidence = "derived";
    }
  }
  return {
    cell,
    confidence,
    flex,
    corners: confidence === "approximate" ? transformedCorners(el) : null,
  };
}

// Translation (including transform-origin and scroll) is recovered by matching
// the corner extrema to the browser's viewport bounding box.
function transformedCorners(el) {
  if (!(el instanceof HTMLElement) || el.getClientRects().length !== 1)
    return null;
  let matrix = new DOMMatrix();
  for (let n = el; n; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (
      s.perspective !== "none" ||
      s.rotate !== "none" ||
      s.scale !== "none" ||
      s.clipPath !== "none" ||
      s.maskImage !== "none" ||
      s.zoom !== "1" ||
      s.offsetPath !== "none"
    )
      return null;
    if (s.transform !== "none") {
      const transform = new DOMMatrix(s.transform);
      if (!transform.is2D) return null;
      matrix = transform.multiply(matrix);
    }
  }
  if (!Number.isFinite(matrix.inverse().a)) return null;
  const w = el.offsetWidth,
    h = el.offsetHeight;
  const points = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ].map(([x, y]) => matrix.transformPoint({ x, y }));
  const x = points.map((p) => p.x),
    y = points.map((p) => p.y);
  const rect = el.getBoundingClientRect();
  if (
    Math.abs(Math.max(...x) - Math.min(...x) - rect.width) > 0.5 ||
    Math.abs(Math.max(...y) - Math.min(...y) - rect.height) > 0.5
  )
    return null;
  return points.map((p) => ({
    x: rect.x + p.x - Math.min(...x),
    y: rect.y + p.y - Math.min(...y),
  }));
}
