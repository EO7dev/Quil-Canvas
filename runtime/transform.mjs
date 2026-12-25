// Pure M07 source operations. No filesystem, parser, renderer or writer access.
// Syntax-aware adapters choose the ranges; this module never grants authority.
import { createHash } from "node:crypto";
const digest = text => createHash("sha256").update(text).digest("hex");
const fail = code => { throw Object.assign(Error(code), {reason:code}); };
const max = 65536;
const validText = value => typeof value === "string" && value.isWellFormed() && !value.includes("\0");
function boundary(text, at) {
  return Number.isSafeInteger(at) && at >= 0 && at <= text.length &&
    !(at > 0 && at < text.length &&
      /[\uD800-\uDBFF]/.test(text[at-1]) && /[\uDC00-\uDFFF]/.test(text[at]));
}
function requireText(text) {
  if (!validText(text)) fail("INVALID_PATCH");
}
function checkRange(text, start, end) {
  if (!boundary(text,start) || !boundary(text,end) || end < start)
    fail("INVALID_PATCH");
}
export function applyReplacement(text, patch) {
  requireText(text);
  if (!patch || typeof patch !== "object" || Array.isArray(patch) ||
      Object.keys(patch).sort().join() !== "expected,replacement,start" ||
      !validText(patch.expected) || !validText(patch.replacement) ||
      patch.expected.length > max || patch.replacement.length > max)
    fail("INVALID_PATCH");
  const end = patch.start + patch.expected.length;
  checkRange(text,patch.start,end);
  if (text.slice(patch.start,end) !== patch.expected) fail("STALE_REVISION");
  return text.slice(0,patch.start) + patch.replacement + text.slice(end);
}
export function difference(before, after) {
  requireText(before); requireText(after);
  let start = 0, suffix = 0;
  while (start < before.length && start < after.length && before[start] === after[start])
    start++;
  // Common UTF-16 prefixes/suffixes may terminate in half an emoji.
  while (!boundary(before,start) || !boundary(after,start)) start--;
  while (suffix < before.length-start && suffix < after.length-start &&
      before[before.length-suffix-1] === after[after.length-suffix-1]) suffix++;
  while (!boundary(before,before.length-suffix) || !boundary(after,after.length-suffix)) suffix--;
  const patch = Object.freeze({start,expected:before.slice(start,before.length-suffix),
    replacement:after.slice(start,after.length-suffix)});
  if (patch.expected.length > max || patch.replacement.length > max) fail("UNSUPPORTED");
  if (applyReplacement(before,patch) !== after) fail("INVALID_PATCH");
  return patch;
}
export function inverseReplacement(patch) {
  return Object.freeze({start:patch.start,expected:patch.replacement,replacement:patch.expected});
}
// Exact disjoint parser-owned edits, all measured against the original source.
// Reject overlapping ranges, including duplicate insertions at one offset.
export function applySpans(text, spans) {
  requireText(text);
  if (!Array.isArray(spans) || !spans.length || spans.length > 512) fail("INVALID_PATCH");
  const sorted = [...spans].sort((a,b)=>a.start-b.start || a.end-b.end);
  let end = 0, previousStart = -1, output = "";
  for (const span of sorted) {
    if (!span || !validText(span.replacement) || span.replacement.length > max)
      fail("INVALID_PATCH");
    checkRange(text,span.start,span.end);
    if (span.start < end || span.start === previousStart) fail("INVALID_PATCH");
    if (span.expected !== text.slice(span.start,span.end)) fail("STALE_REVISION");
    output += text.slice(end,span.start) + span.replacement;
    end = span.end; previousStart = span.start;
  }
  return output + text.slice(end);
}
function sourceVersion(source) {
  if (!source || typeof source.file !== "string" || !source.file ||
      source.file.length > 1024 || !/^[a-f0-9]{64}$/.test(source.revision ?? ""))
    fail("INVALID_PATCH");
  requireText(source.text);
  if (digest(source.text) !== source.revision) fail("STALE_REVISION");
}
export function createSourcePatch(source, after) {
  sourceVersion(source);
  const p = difference(source.text,after);
  return Object.freeze({file:source.file,revision:source.revision,
    start:p.start,end:p.start+p.expected.length,expected:p.expected,replacement:p.replacement});
}
export function applySourcePatch(source, patch) {
  sourceVersion(source);
  if (!patch || Object.keys(patch).sort().join() !== "end,expected,file,replacement,revision,start" ||
      typeof patch.expected !== "string" || patch.end !== patch.start + patch.expected.length)
    fail("INVALID_PATCH");
  if (patch.file !== source.file || patch.revision !== source.revision) fail("STALE_REVISION");
  return applyReplacement(source.text,{start:patch.start,expected:patch.expected,replacement:patch.replacement});
}
export function invertSourcePatch(source, patch) {
  const after = applySourcePatch(source,patch);
  return Object.freeze({file:source.file,revision:digest(after),start:patch.start,
    end:patch.start+patch.replacement.length,expected:patch.replacement,replacement:patch.expected});
}
