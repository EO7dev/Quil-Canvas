// Mounted-only layout probes. These never authorize edits or write source.
function layoutPx(raw) {
  if (typeof raw !== "string" || !/^(?:\d+(?:\.\d+)?|\.\d+)px$/.test(raw)) return null;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n >= 0 && n <= 1e9 ? n : null;
}
function layoutConstraint(property, data) {
  const issues = [];
  const measured = layoutPx(data.current);
  let min = 0, max = 10000, basis = "bounded";
  if (property === "width" || property === "height") {
    const rawMin = data.min === "auto" && data.autoMinKnown ? "0px" : data.min;
    const lower = layoutPx(rawMin), upper = data.max === "none" ? 10000 : layoutPx(data.max);
    const dynamic = (s) => typeof s === "string" &&
      (/^(?:\d+(?:\.\d+)?|\.\d+)%$/.test(s) ||
        ["auto", "min-content", "max-content", "fit-content", "stretch"].includes(s));
    if (data.chrome === null || !Number.isFinite(data.chrome) || data.chrome < 0 ||
        !["content-box","border-box"].includes(data.boxSizing) || data.aspectRatio !== "auto") {
      min = max = null;
      basis = "unsupported";
    } else if (lower === null || upper === null) {
      min = max = null;
      basis = (lower !== null || dynamic(rawMin)) && (upper !== null || dynamic(data.max))
        ? "dynamic" : "unsupported";
    } else {
      min = Math.ceil(Math.max(lower, data.boxSizing === "border-box" ? data.chrome : 0));
      max = Math.min(10000, Math.floor(upper));
      if (min > max) {
        min = max = null;
        basis = "unsupported";
      }
    }
  }
  if (basis !== "bounded") issues.push("incomplete");
  if (measured === null) issues.push("unverified");
  return {property,min,max,measured,basis,issues};
}
function layoutIntent(tool, query) {
  const names = liveSizeProperties;
  const valueTool = ["assess_layout_change","get_layout_impact","verify_layout"].includes(tool);
  const propertyTool = valueTool || tool === "get_layout_constraints";
  if (!query || typeof query !== "object" || Array.isArray(query) ||
      Object.keys(query).some(k => !["property","value","strategy","context"].includes(k)) ||
      (propertyTool ? !names.includes(query.property) : query.property !== undefined)) return null;
  if (!valueTool) return query.value === undefined && query.strategy === undefined && query.context === undefined
    ? {proposal:null} : null;
  const strategy = query.strategy ?? "fixed";
  if (!["fixed","relative","fill","hug","auto"].includes(strategy) ||
      (strategy !== "fixed" && !["width","height"].includes(query.property)) ||
      (tool === "verify_layout" && strategy !== "fixed")) return null;
  const numeric = strategy === "fixed" || strategy === "relative";
  if (numeric ? !Number.isInteger(query.value) || query.value < 0 ||
      query.value > (strategy === "relative" ? 100 : 10000) : query.value !== undefined) return null;
  const value = numeric ? query.value : null;
  const css = strategy === "fixed" ? value + "px" : strategy === "relative" ? value + "%" :
    strategy === "fill" ? "100%" : strategy === "hug" ? "fit-content" : "auto";
  return {proposal:{property:query.property,strategy,value},css};
}
function gridAlignment(cell, width, marginStart, marginEnd) {
  if (!cell || !Number.isFinite(cell.width) || !Number.isFinite(width) ||
      width < 0 || marginStart !== 0 || marginEnd !== 0 || cell.width - width <= 0.5) return null;
  const free = cell.width - width;
  return {cellWidth:cell.width,itemWidth:width,options:[
    {value:"start",offset:0},{value:"center",offset:free/2},{value:"end",offset:free}
  ]};
}

const layoutProperties = ["width", "height", "padding", "border-radius"];
const liveSpacingProperties = ["padding-top","padding-right","padding-bottom","padding-left","padding-inline","padding-block","gap","row-gap","column-gap"];
const liveSizeProperties = [...layoutProperties,...liveSpacingProperties];
const gapProperty = p => ["gap","row-gap","column-gap"].includes(p);
const spacingMode = node => {const css=getComputedStyle(node);return css.writingMode==="horizontal-tb"&&css.direction==="ltr";};
const layoutNames = [
  "get_layout_context", "get_layout_constraints", "get_editable_properties",
  "assess_layout_change", "get_layout_impact", "verify_layout", "get_layout_issues",
];
function layoutMeasured(css, property) {
  if (property==="padding-inline"||property==="padding-block"||property==="gap") {
    const keys=property==="padding-inline"?["padding-left","padding-right"]:property==="padding-block"?["padding-top","padding-bottom"]:["row-gap","column-gap"];
    const values=keys.map(k=>css.getPropertyValue(k));
    return values.every(v=>v===values[0])?values[0]:"";
  }
  if (property === "padding" || property === "border-radius") {
    const keys = property === "padding"
      ? ["padding-top", "padding-right", "padding-bottom", "padding-left"]
      : ["border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius"];
    const values = keys.map(k => css.getPropertyValue(k));
    return values.every(v => v === values[0]) ? values[0] : "";
  }
  return css.getPropertyValue(property);
}
function layoutSpecified(node,property) {
  try{
    const value=node.computedStyleMap().get(property)?.toString();
    return typeof value==="string"&&value.length<=64?value:null;
  }catch{return null;}
}
function layoutParent(css) {
  if (!css) return "unknown";
  if (css.display.includes("flex")) return "flex";
  if (css.display.includes("grid")) return "grid";
  if (css.display.includes("inline")) return "inline";
  if (["block","flow-root","list-item"].includes(css.display)) return "block";
  return "unknown";
}
function layoutRect(node) {
  const r = node.getBoundingClientRect();
  const values = [r.x,r.y,r.width,r.height,node.scrollWidth,node.scrollHeight,node.clientWidth,node.clientHeight,node.scrollLeft,node.scrollTop];
  return values.every(v => Number.isFinite(v) && Math.abs(v) < 1e9) ? values : null;
}
function layoutSame(a,b) {
  return !!a && !!b && a.every((v,i) => Math.abs(v-b[i]) <= 0.5);
}
function layoutStable(node) {
  const css = getComputedStyle(node);
  // A transition may be created by the temporary proposal even when no
  // animation is currently running. Refuse rather than interrupt it.
  const durations=css.transitionDuration.split(",").map(v=>Number.parseFloat(v));
  const delays=css.transitionDelay.split(",").map(v=>Number.parseFloat(v));
  const properties=css.transitionProperty.split(",").map(v=>v.trim());
  const unsafe=properties.some((p,i)=>
    (durations[i%durations.length]>0||delays[i%delays.length]>0)&&
    !["none","color","background-color","border-color","outline-color","text-decoration-color"].includes(p));
  return !unsafe && !node.getAnimations().some(a => a.pending || a.playState === "running" || a.playState === "paused");
}
function layoutRuleActive(node,c) {
  if (!c || c.kind==="base") return true;
  if (c.kind==="media") return ["min","max"].includes(c.edge) &&
    Number.isInteger(c.px) && c.px>=1 && c.px<=9999 &&
    matchMedia("("+c.edge+"-width: "+c.px+"px)").matches;
  return ["hover","focus","focus-visible","active","disabled"].includes(c.kind) &&
    // Qualify the native state: bare :hover/:active exclude non-links in quirks mode.
    node.matches(":scope:"+c.kind);
}
function layoutFamily(parent) {
  // Bound local descendant work. Ancestors are included, but their other
  // subtrees are not traversed. Large local trees remain inspection-only.
  const family=[parent];
  const walk=document.createTreeWalker(parent,NodeFilter.SHOW_ELEMENT);
  for(let n=walk.nextNode();n;n=walk.nextNode()) {
    if(family.length>=256) return null;
    family.push(n);
  }
  for(let p=parent.parentElement;p;p=p.parentElement) {
    if(family.length>=280) return null;
    family.push(p);
  }
  return family;
}
// A gap belongs to a mounted flex/grid container, never to an item or
// anonymous/unobservable layout. Reject unbounded, wrapped and invisible
// children; their geometry cannot be attributed to one authored gap.
function layoutGapChildren(node) {
  const css=getComputedStyle(node),kind=layoutParent(css);
  if(!["flex","grid"].includes(kind)||!spacingMode(node)||
    (kind==="flex"&&css.flexWrap!=="nowrap")||
    node.childElementCount<2||node.childElementCount>64||node.childNodes.length>256||
    [...node.childNodes].some(n=>n.nodeType===Node.TEXT_NODE&&(n.length>4096||n.textContent.trim())))return null;
  const children=[...node.children].map(child=>{
    const style=getComputedStyle(child),rect=layoutRect(child);
    return rect&&rect[2]>0&&rect[3]>0&&child instanceof HTMLElement&&
      style.visibility==="visible"&&!["none","contents"].includes(style.display)&&
      ["static","relative"].includes(style.position)&&layoutStable(child)?{child,rect}:null;
  });
  return children.every(Boolean)?{kind,children}:null;
}
function gapGeometry(before,after) {
  if(!before||!after||before.kind!==after.kind||before.children.length!==after.children.length||
    before.children.some((entry,i)=>entry.child!==after.children[i].child))return null;
  let moved=0,resized=0;
  for(const [i,entry] of before.children.entries()){
    const a=entry.rect,b=after.children[i].rect;
    if(!layoutSame(a.slice(0,2),b.slice(0,2)))moved++;
    if(!layoutSame(a.slice(2,4),b.slice(2,4))||
      b[4]-b[6]>Math.max(0,a[4]-a[6])+1||b[5]-b[7]>Math.max(0,a[5]-a[7])+1)resized++;
  }
  return {moved,resized};
}
function layoutFingerprint(node,identify) {
  const parent=node.parentElement;
  if(!parent || parent.childElementCount>65) return null;
  const family=layoutFamily(parent);
  if(!family) return null;
  const values=family.map(el=>{
    const r=layoutRect(el),s=getComputedStyle(el);
    return r&&[identify(el),r.map(v=>Math.round(v*1000)/1000),
      s.display,s.position,s.writingMode,s.direction,s.boxSizing,s.minWidth,s.maxWidth,s.minHeight,s.maxHeight,
      s.aspectRatio,s.flexDirection,s.flexWrap,s.flexGrow,s.flexShrink,s.flexBasis,
      s.gridTemplateColumns,s.gridTemplateRows,s.gridColumnStart,s.gridColumnEnd,
      s.gridRowStart,s.gridRowEnd,s.rowGap,s.columnGap,s.justifyContent,s.alignItems,
      s.alignSelf,s.justifySelf,s.overflowX,s.overflowY,s.visibility,
      s.padding,s.margin,s.borderWidth];
  });
  if(values.some(v=>!v)) return null;
  const result=JSON.stringify([innerWidth,innerHeight,scrollX,scrollY,values]);
  return result.length<=120000?result:null;
}
function layoutSelector(node) {
  if (node.getRootNode() !== document) return null;
  const path=[];
  for(let el=node;el!==document.documentElement;el=el.parentElement) {
    if (!el?.parentElement || path.length >= 24) return null;
    let index=1;
    for(let p=el.previousElementSibling;p;p=p.previousElementSibling) {
      if (++index > 2048) return null;
    }
    path.unshift(":nth-child("+index+")");
  }
  const selector=":root > "+path.join(" > ");
  return path.length && document.querySelector(selector)===node ? selector : null;
}
function layoutProbe(node, view, tool, query, valid, interactionPreview=null) {
  const intent = layoutIntent(tool, query);
  if (!layoutNames.includes(tool) || !intent) return {error:"INVALID_INPUT"};
  const property=query.property, proposal=intent.proposal, value=proposal?.value;
  const needsValue=!!proposal, needsProperty=!!property;
  if (!valid() || !node.parentElement) return {error:"STALE_TARGET"};
  const parent=node.parentElement, css=getComputedStyle(node), parentCSS=getComputedStyle(parent);
  const kind=layoutParent(parentCSS);
  if(liveSpacingProperties.includes(property)&&!spacingMode(node))return {error:"UNSUPPORTED"};
  const gapBefore=gapProperty(property)?layoutGapChildren(node):null;
  if(gapProperty(property)&&!gapBefore)return {error:"UNSUPPORTED"};
  const sizes=(axis)=> {
    const sides=axis==="width"?["left","right"]:["top","bottom"];
    const parts=sides.flatMap(s=>[layoutPx(css.getPropertyValue("padding-"+s)),layoutPx(css.getPropertyValue("border-"+s+"-width"))]);
    return parts.some(v=>v===null)?null:parts.reduce((a,b)=>a+b,0);
  };
  const constraints=(needsProperty?[property]:layoutProperties).map(p=>{
    const c=layoutConstraint(p,{
      current:layoutMeasured(css,p),min:css.getPropertyValue("min-"+p),
      max:css.getPropertyValue("max-"+p),chrome:sizes(p),
      boxSizing:css.boxSizing,aspectRatio:css.aspectRatio,
      autoMinKnown:kind==="block"||kind==="inline",
    });
    if (view.identity==="uncertain" || !["exact","derived"].includes(view.confidence) || !node.getClientRects().length ||
        css.visibility!=="visible" || ["absolute","fixed"].includes(css.position))
      c.issues=[...new Set([...c.issues,"unverified"])];
    return c;
  });
  const rect=layoutRect(node), pr=layoutRect(parent);
  if (!rect || !pr) return {error:"UNVERIFIED"};
  const report={
    instance:view.target.instance,tool,routeInstance:view.context.routeInstance,
    viewport:view.context.viewport,layout:view.context.layout,state:view.context.state,
    confidence:view.confidence,identity:view.identity,parentLayout:kind,
    boxSizing:["content-box","border-box"].includes(css.boxSizing)?css.boxSizing:"unknown",
    box:{width:rect[2],height:rect[3]},parent:{width:pr[2],height:pr[3]},
    constraints,proposal,
    positioning:["absolute","fixed","relative","sticky"].includes(css.position)?css.position:"flow",
    flex:kind==="flex"?{direction:parentCSS.flexDirection,wrap:parentCSS.flexWrap,
      grow:Number(css.flexGrow),shrink:Number(css.flexShrink)}:null,
    alignment:kind==="grid" && parentCSS.direction==="ltr" &&
      parentCSS.writingMode==="horizontal-tb" && !["absolute","fixed"].includes(css.position)
      ? gridAlignment(view.cell,rect[2],layoutPx(css.marginLeft),layoutPx(css.marginRight)):null,
    ...(interactionPreview?{interactionPreview}:{}),
    ...(gapBefore?{gapOwner:{kind:gapBefore.kind,children:gapBefore.children.length}}:{}),
    assessment:null,sourceEditable:false,coverage:"mounted-only",
  };
  if (!needsValue) return {value:report};
  const constraint=constraints[0];
  const result={issues:[...constraint.issues],moved:0,measured:constraint.measured,measurement:"none",appliedCss:null};
  report.assessment=result;
  const issue=(name)=>{if(!result.issues.includes(name))result.issues.push(name);};
  const fixed=proposal.strategy==="fixed";
  if (fixed && constraint.min!==null && (value<constraint.min||value>constraint.max)) issue("clamped");
  if (query.context && (interactionPreview?
      interactionPreview!==query.context.kind:!layoutRuleActive(node,query.context))) {
    issue("inactive");issue("unverified");return {value:report};
  }
  if(tool==="verify_layout"){
    result.measurement="observed";
    if(result.measured===null) issue("unverified");
    else if(Math.abs(result.measured-value)>0.5) issue("clamped");
    return {value:report};
  }
  // An automatic flex/grid minimum or intrinsic/relative bound is not a
  // finite permit. A particular candidate may still be measured in Chromium.
  // A nonuniform browser default may be replaced only if source mapping
  // independently establishes an eligible uniform declaration.
  if(constraint.basis==="unsupported" ||
     (constraint.issues.includes("unverified") && (constraint.measured!==null ||
       view.identity==="uncertain" || !["exact","derived"].includes(view.confidence) ||
       css.visibility!=="visible" || ["absolute","fixed"].includes(css.position))) ||
     node.getRootNode()!==document || parent.childElementCount>65 || kind==="unknown" ||
     !(node instanceof HTMLElement || node instanceof SVGElement) || node.localName.includes("-") ||
     node.hasAttribute("is") || node.closest("input,textarea,select,[contenteditable],[data-quil-private]")){
    issue("incomplete");issue("unverified");return {value:report};
  }
  const selector=layoutSelector(node);
  const peers=Array.from(parent.children).filter(n=>n!==node);
  const family=layoutFamily(parent);
  if(!selector || !family || family.some(n=>!layoutStable(n))){
    issue("unverified");return {value:report};
  }
  const before=[rect,pr,...peers.map(layoutRect)];
  const familyBefore=family.map(layoutRect),scrollBefore=[scrollX,scrollY];
  if(familyBefore.some(r=>!r)){issue("unverified");return {value:report};}
  if(before.some(r=>!r)){issue("unverified");return {value:report};}
  const original=Array.from(document.adoptedStyleSheets??[]);
  let sheet, after, actual=null, appliedCss=null,restored=false, conflict=false, applied=false, failed=false,gapImpact=null;
  const sameSheets=(a,b)=>a.length===b.length&&a.every((s,i)=>s===b[i]);
  try{
    // A constructed stylesheet avoids changing any authored style attribute
    // or dispatching a mutation observer for a temporary inline edit.
    sheet=new CSSStyleSheet();
    sheet.replaceSync(selector+"{"+property+":"+intent.css+" !important;}");
    document.adoptedStyleSheets=[...original,sheet];
    applied=true;
    after=[layoutRect(node),layoutRect(parent),...peers.map(layoutRect)];
    actual=layoutPx(layoutMeasured(getComputedStyle(node),property));
    appliedCss=layoutSpecified(node,property);
    if(gapBefore){gapImpact=gapGeometry(gapBefore,layoutGapChildren(node));if(!gapImpact)failed=true;}
    if(!fixed&&appliedCss!==intent.css)failed=true;
    if(after.some(r=>!r)||!valid()||family.some(n=>!layoutStable(n))) failed=true;
  }catch{failed=true;}
  finally{
    try{
      if(sheet){
        const current=Array.from(document.adoptedStyleSheets??[]);
        const expected=applied?[...original,sheet]:original;
        conflict=!sameSheets(current,expected);
        // Never overwrite an unrelated stylesheet change.
        if(current.includes(sheet)) document.adoptedStyleSheets=current.filter(s=>s!==sheet);
      }
      const currentPeers=Array.from(parent.children).filter(n=>n!==node);
      const current=[layoutRect(node),layoutRect(parent),...peers.map(layoutRect)];
      restored=!conflict&&valid()&&sameSheets(Array.from(document.adoptedStyleSheets??[]),original)&&
        currentPeers.length===peers.length&&currentPeers.every((n,i)=>n===peers[i])&&
        current.every((r,i)=>layoutSame(r,before[i]))&&
        family.every((n,i)=>n.isConnected&&layoutSame(layoutRect(n),familyBefore[i])&&layoutStable(n))&&
        scrollX===scrollBefore[0]&&scrollY===scrollBefore[1];
    }catch{restored=false;}
  }
  if(!restored) return {error:"RESET_FAILED"};
  if(failed||!applied||!after||actual===null){issue("unverified");return {value:report};}
  result.measurement="simulated";result.measured=actual;result.appliedCss=appliedCss;
  if(gapImpact){result.gapMoved=gapImpact.moved;result.gapResized=gapImpact.resized;}
  if(gapImpact?.resized)issue("clamped");
  // Do not compare a resolved pixel measurement to a percentage or a keyword.
  if(fixed&&Math.abs(actual-value)>0.5) issue("clamped");
  if(constraint.measured===null && ["padding","border-radius"].includes(property))
    result.issues=result.issues.filter(i=>i!=="unverified");
  result.moved=after.slice(2).filter((r,i)=>!layoutSame(r.slice(0,4),before[i+2].slice(0,4))).length;
  if(result.moved) issue("siblings-moved");
  if(!layoutSame(after[1].slice(0,4),before[1].slice(0,4))||result.moved) issue("reflow");
  for(const i of [0,1]){
    if(after[i][4]-after[i][6]>Math.max(0,before[i][4]-before[i][6])+1) issue("overflow-x");
    if(after[i][5]-after[i][7]>Math.max(0,before[i][5]-before[i][7])+1) issue("overflow-y");
  }
  if(kind==="grid"&&view.cell&&property==="width"&&after[0][2]>view.cell.width+0.5)
    issue("overflow-x");
  if(kind==="grid"&&view.cell&&property==="height"&&after[0][3]>view.cell.height+0.5)
    issue("overflow-y");
  return {value:report};
}
