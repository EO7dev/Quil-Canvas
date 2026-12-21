import { edit, read } from "./stylesheet.mjs";
// Absolute updates always use the frozen source. The DOM is only a preview.
export function gesture(base, id, property, command) {
  const original = read(base, id)[property];
  if (original === undefined) throw Error("UNSUPPORTED");
  let sequence = 0,
    closed = false,
    source = base,
    value = original;
  function update(request) {
    if (
      closed ||
      request.command !== command ||
      Object.keys(request).sort().join() !== "command,sequence,value" ||
      !Number.isSafeInteger(request.sequence) ||
      request.sequence <= sequence
    )
      throw Error("STALE_TARGET");
    const next = edit(base, id, property, request.value);
    sequence = request.sequence;
    value = request.value;
    source = next;
    return source;
  }
  return {
    update,
    cancel() {
      closed = true;
      return base;
    },
    finish(last) {
      if (closed || last !== sequence) throw Error("STALE_TARGET");
      closed = true;
      return Object.freeze({
        command,
        scope: "instance",
        intent: "edit",
        id,
        property,
        base,
        value,
        sequence,
      });
    },
  };
}
