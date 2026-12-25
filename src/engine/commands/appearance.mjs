// A deliberately finite appearance vocabulary. No CSS snippets, URLs, functions,
// custom properties, selectors or arbitrary font names cross the command boundary.
// The same factory is used by the host, studio and trusted browser guest.
export function appearanceDefinitions() {
  const properties = Object.freeze([
    "text-align","justify-self","align-self","align-items","justify-content",
    "font-family","font-size","font-weight","font-style","line-height","letter-spacing",
    "color","background-color","border-color","border-width","border-style","opacity",
  ]);
  const isAppearance = p => properties.includes(p);
  const TEXT_LIMIT=512;
  const commandProperties=Object.freeze([...properties,"text"]);
  const isText=p=>p==="text";
  const isTyped=p=>isAppearance(p)||isText(p);
  // Strings are data, never source code. Refuse invalid UTF-16, blank or
  // leading/trailing whitespace, controls, bidi overrides and line breaks.
  const validText=value=>typeof value==="string"&&value.length>0&&value.length<=TEXT_LIMIT&&
    value.isWellFormed()&&value.trim()===value&&!/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/u.test(value);
  const textTags=Object.freeze(["div","span","p","article","aside","section","main","header","footer","nav","h1","h2","h3","h4","h5","h6","strong","em","b","i","small","a","button","label","li","dt","dd","td","th","figcaption","blockquote","caption"]);
  const textTag=tag=>textTags.includes(tag);
  const textProtectedAttribute=key=>typeof key!=="string"||/^(?:children|dangerouslysetinnerhtml|contenteditable|suppresshydrationwarning|translate|aria-live|aria-hidden|data-quil-private)$/i.test(key)||
    /^data-.*(?:i18n|l10n|localiz|translat)/i.test(key);
  // Keep the original JSXText grammar, not an expression or HTML insertion.
  // Entities are escaped first by mapping each character exactly once.
  const escapeText=value=>validText(value)?value.replace(/[&<>{}"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;","{":"&#123;","}":"&#125;",'"':"&quot;","'":"&#39;"})[ch]):null;
  const colors = ["color","background-color","border-color"];
  const pixelRanges = {"font-size":[8,128],"line-height":[8,256],"letter-spacing":[0,16],"border-width":[1,32]};
  const keywords = {
    "text-align":["left","center","right"],
    "justify-self":["start","center","end"],
    "align-self":["start","center","end"],
    "align-items":["start","center","end"],
    "justify-content":["start","center","end"],
    "font-family":["serif","sans-serif","monospace","system-ui"],
    "font-style":["normal","italic"],
    "border-style":["solid","dashed","dotted"],
  };
  function normalized(property, raw) {
    if (!isAppearance(property) || typeof raw !== "string" || raw.length > 64) return null;
    if(colors.includes(property)){
      if(/^#[0-9a-fA-F]{6}$/.test(raw))return raw.toLowerCase();
      if(/^#[0-9a-fA-F]{3}$/.test(raw))return "#"+Array.from(raw.slice(1),x=>x+x).join("").toLowerCase();
      const m=/^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/.exec(raw);
      return m&&m.slice(1).every(x=>+x<=255)?"#"+m.slice(1).map(x=>(+x).toString(16).padStart(2,"0")).join(""):null;
    }
    if(Object.hasOwn(pixelRanges,property)){
      const [min,max]=pixelRanges[property], m=/^(0|[1-9]\d{0,2})px$/.exec(raw);
      return m&&+m[1]>=min&&+m[1]<=max?raw:null;
    }
    if(property==="font-weight")return /^[1-9]00$/.test(raw)?raw:raw==="normal"?"400":raw==="bold"?"700":null;
    if(property==="opacity")return /^(?:0\.[1-9]|1)$/.test(raw)?raw:null;
    if(Object.hasOwn(keywords,property)){
      // The mounted alignment guard excludes reverse/RTL/wrapping contexts.
      if(["align-self","align-items","justify-content"].includes(property)&&["flex-start","flex-end"].includes(raw))raw=raw.slice(5);
      return keywords[property].includes(raw)?raw:null;
    }
    return null;
  }
  // CSS Text defines a resolved getComputedStyle value of normal for zero tracking.
  // Only the observed representation is normalized; source still needs an
  // existing explicit fixed-pixel literal and input is strict pixel intent.
  const observed=(property,raw)=>property==="letter-spacing"&&raw==="normal"?"0px":normalized(property,raw);
  const validAppearance = (property,value) => typeof value==="string"&&normalized(property,value)===value;
  const validCommandValue = (property,value) => isText(property)?validText(value):isAppearance(property)?validAppearance(property,value):
    Number.isSafeInteger(value)&&value>=0&&value<=10000;
  const anyAppearance = value => properties.some(p=>validAppearance(p,value));
  const anyTyped=value=>validText(value)||anyAppearance(value);
  // Text commands do not have a CSS representation. The canonical value
  // comparison helper is used only for proof and history binding.
  const commandCss = (property,value) => !isText(property)&&validCommandValue(property,value)?isAppearance(property)?value:value+"px":null;
  const commandCurrent=(property,value)=>isText(property)?validText(value)?value:null:commandCss(property,value);
  function related(property,key){
    if(key==="all"||key===property)return true;
    if(property.startsWith("font-")||["line-height","letter-spacing"].includes(property))
      return key==="font";
    if(property==="text-align")return ["text-align-last","text-indent","direction","writing-mode"].includes(key);
    if(property==="background-color")return key==="background";
    if(property.startsWith("border-")){
      const slot=property.slice(7);
      return key==="border"||(/^border-(?:top|right|bottom|left|inline|block)(?:-|$)/.test(key)&&
        (!/(?:-width|-color|-style|-radius)$/.test(key)||key.endsWith("-"+slot)));
    }
    if(property==="justify-self"||property==="align-self")return key==="place-self";
    if(property==="align-items")return key==="place-items";
    if(property==="justify-content")return key==="place-content";
    return false;
  }
  function sourceValue(property,value,numeric){
    if(numeric){
      if(!Number.isFinite(value))return null;
      if(Object.hasOwn(pixelRanges,property)&&property!=="line-height")return normalized(property,value+"px");
      if(property==="font-weight"||property==="opacity")return normalized(property,String(value));
      return null; // unitless line-height is not a fixed pixel source.
    }
    return normalized(property,value);
  }
  function jsxValue(property,value,numeric){
    if(!validAppearance(property,value))return null;
    if(numeric&&Object.hasOwn(pixelRanges,property)&&property!=="line-height")return value.slice(0,-2);
    if(numeric&&(property==="font-weight"||property==="opacity"))return value;
    return JSON.stringify(value);
  }
  function input(property,text){
    if(typeof text!=="string")return null;
    if(isText(property))return validText(text)?text:null;
    if(!isAppearance(property))return /^\d{1,5}$/.test(text)&&+text<=10000?+text:null;
    return normalized(property,text);
  }
  const options=property=>Object.hasOwn(keywords,property)?[...keywords[property]]:property==="font-weight"?["100","200","300","400","500","600","700","800","900"]:[];
  const hint=property=>isText(property)?"One line of literal copy, 1–512 UTF-16 units. No markup is executed.":colors.includes(property)?"Opaque hexadecimal color, e.g. #335577.":Object.hasOwn(pixelRanges,property)?pixelRanges[property].join("–")+" whole pixels; include px.":property==="opacity"?"0.1–1 in tenths.":options(property).join(", ")+".";
  return {properties,commandProperties,isAppearance,isText,isTyped,validText,textTag,textProtectedAttribute,escapeText,TEXT_LIMIT,normalized,observed,validAppearance,validCommandValue,anyAppearance,anyTyped,commandCss,commandCurrent,related,sourceValue,jsxValue,input,options,hint};
}
export const appearance=appearanceDefinitions();
