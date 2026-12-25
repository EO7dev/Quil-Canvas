// M07c: bounded ownership model for authored spacing declarations.
// Only existing nonnegative integer pixel values are accepted. Logical axes
// are interpreted only after the guest proves horizontal-tb, left-to-right writing mode.
export const LEGACY_SIZE_PROPERTIES = Object.freeze(["width","height","padding","border-radius"]);
export const SPACING_PROPERTIES = Object.freeze(["padding-top","padding-right","padding-bottom","padding-left","padding-inline","padding-block","gap","row-gap","column-gap"]);
export const SIZE_PROPERTIES = Object.freeze([...LEGACY_SIZE_PROPERTIES,...SPACING_PROPERTIES]);
export const isSpacingProperty = p => SPACING_PROPERTIES.includes(p);
export const isGap = p => ["gap","row-gap","column-gap"].includes(p);
const slots = Object.freeze({
  padding:["top","right","bottom","left"],
  "padding-top":["top"],"padding-right":["right"],"padding-bottom":["bottom"],"padding-left":["left"],
  "padding-inline":["left","right"],"padding-block":["top","bottom"],
  gap:["row","column"],"row-gap":["row"],"column-gap":["column"],
});
export const cssKey = key => typeof key==="string" ? key.replace(/[A-Z]/g,m=>"-"+m.toLowerCase()) : "";
const family = p=>isGap(p)||["grid-gap","grid-row-gap","grid-column-gap"].includes(p)?"gap":p==="padding"||p.startsWith("padding-")?"padding":null;
export const spacingRelated = (a,b) => a==="all" || (family(a)!==null && family(a)===family(b));
function values(raw, count) {
  if (typeof raw!=="string" || raw.length>64 || !/^\s*(?:0|\d{1,5}px)(?:\s+(?:0|\d{1,5}px)){0,3}\s*$/.test(raw)) return null;
  const parts=raw.trim().split(/\s+/).map(v=>Number.parseInt(v,10));
  if(parts.some(v=>!Number.isSafeInteger(v)||v<0||v>10000)||parts.length>count) return null;
  if(count===4) {
    if(parts.length===1)return [parts[0],parts[0],parts[0],parts[0]];
    if(parts.length===2)return [parts[0],parts[1],parts[0],parts[1]];
    if(parts.length===3)return [parts[0],parts[1],parts[2],parts[1]];
  }
  if(count===2&&parts.length===1)return [parts[0],parts[0]];
  return parts.length===count?parts:null;
}
// Every target slot must have exactly one existing known owner. Reject
// duplicate/overlapping declarations, unsupported logical start/end aliases,
// nonliteral values and missing slots. Unrelated declarations are not rewritten.
export function spacingEdits(property, declarations, value) {
  if(!isSpacingProperty(property) || !Number.isSafeInteger(value)||value<0||value>10000||
    !Array.isArray(declarations)||declarations.length>128) return null;
  const requested=slots[property], owners=new Map(), candidates=[];
  for(const declaration of declarations) {
    if(!declaration||typeof declaration.key!=="string")return null;
    const key=declaration.key;
    if(!spacingRelated(key,property))continue;
    const owned=slots[key];
    if(!owned||declaration.unsafe||owned.some(slot=>owners.has(slot)))return null;
    const parsed=values(declaration.raw,owned.length);
    if(!parsed)return null;
    for(const slot of owned)owners.set(slot,declaration);
    const next=parsed.map((n,i)=>requested.includes(owned[i])?value:n);
    if(owned.some(slot=>requested.includes(slot)))candidates.push({
      declaration,
      before:parsed,
      selectedBefore:parsed.filter((_,i)=>requested.includes(owned[i])),
      after:next,
      css:next.every(n=>n===next[0])?next[0]+"px":next.map(n=>n+"px").join(" "),
      changed:next.some((n,i)=>n!==parsed[i]),
    });
  }
  if(!requested.every(slot=>owners.has(slot)))return null;
  return candidates;
}
