import { appearance } from "../src/engine/commands/appearance.mjs";
import { SIZE_PROPERTIES } from "../src/engine/commands/spacing.mjs";
// A sizing intent is an explicit authored decision, not a computed pixel value.
// No arbitrary CSS, token replacement, expressions, or prop type widening.
export function sizingIntent(property,value,strategy){
  const mode=strategy??"fixed";
  if(appearance.isText(property))return mode==="fixed"&&appearance.validText(value)?{mode,text:value,value,explicit:false}:null;
  if(appearance.isAppearance(property))return mode==="fixed"&&appearance.validAppearance(property,value)?{mode,css:value,value,explicit:false,jsx:JSON.stringify(value)}:null;
  if(!SIZE_PROPERTIES.includes(property)||
     !["fixed","relative","fill","hug","auto"].includes(mode)||
     (mode!=="fixed"&&!["width","height"].includes(property)))return null;
  const numeric=mode==="fixed"||mode==="relative";
  if(numeric?(!Number.isInteger(value)||value<0||value>(mode==="relative"?100:10000)):value!==undefined)return null;
  const css=mode==="fixed"?value+"px":mode==="relative"?value+"%":
    mode==="fill"?"100%":mode==="hug"?"fit-content":"auto";
  return {mode,css,value,explicit:strategy!==undefined,jsx:mode==="fixed"?String(value):JSON.stringify(css)};
}
export function sourceSizingAllowed(raw,intent,property){
  if(typeof raw!=="string"||!intent)return false;
  if(/^(?:0|\d+(?:\.\d+)?px)$/.test(raw))return true;
  return intent.explicit&&["width","height"].includes(property)&&
    (/^(?:\d+(?:\.\d+)?|\.\d+)%$/.test(raw)||["auto","fit-content"].includes(raw));
}
export function utilitySizingToken(prefix,intent){
  return prefix+"w-"+(intent.mode==="fill"?"full":intent.mode==="hug"?"fit":intent.mode==="auto"?"auto":"["+intent.css+"]");
}
