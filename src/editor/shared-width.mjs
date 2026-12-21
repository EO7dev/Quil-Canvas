// Bind existing trusted editor controls. The bridge belongs to the studio
// document only. An embedded project never receives it.
export function bindSharedWidth(
  { input, handle, apply, cancel, status },
  bridge,
) {
  let drag = null,
    busy = false,
    preview = false;
  const original = Number(input.value);
  function render() {
    input.disabled = handle.disabled = busy || preview;
    apply.disabled = busy || !preview;
    cancel.disabled = busy || !preview;
  }
  async function change(pixels) {
    if (busy || preview) return;
    busy = true;
    render();
    try {
      const result = await bridge.preview(pixels);
      if (!result) {
        input.value = String(original);
        status.textContent = "Cancelled";
        return;
      }
      preview = true;
      input.value = String(pixels);
      status.textContent =
        "Preview · " + result.scope + " · " + result.affected.join(", ");
    } catch (e) {
      status.textContent = String(e);
      input.value = String(original);
    } finally {
      busy = false;
      render();
    }
  }
  input.onchange = () => change(Number(input.value));
  handle.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    handle.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX };
  };
  handle.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    const pixels = original + Math.round(e.clientX - drag.x);
    drag = null;
    if (pixels !== original) void change(pixels);
  };
  handle.onpointercancel = handle.onlostpointercapture = () => {
    drag = null;
  };
  cancel.onclick = async () => {
    if (!preview || busy) return;
    await bridge.cancel();
    preview = false;
    input.value = String(original);
    status.textContent = "Cancelled";
    render();
  };
  apply.onclick = async () => {
    if (!preview || busy) return;
    busy = true;
    render();
    try {
      const outcome = await bridge.commit();
      status.textContent = outcome.state;
    } catch (e) {
      status.textContent = String(e);
    } finally {
      preview = false;
      busy = false;
      render();
    }
  };
  const escape = (e) => {
    if (e.key === "Escape") {
      drag = null;
      if (preview && !busy) cancel.click();
    }
  };
  document.addEventListener("keydown", escape);
  render();
  return () => {
    document.removeEventListener("keydown", escape);
    input.onchange =
      handle.onpointerdown =
      handle.onpointerup =
      handle.onpointercancel =
      handle.onlostpointercapture =
      cancel.onclick =
      apply.onclick =
        null;
  };
}
