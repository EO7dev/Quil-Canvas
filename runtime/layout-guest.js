// Mounted-only layout probes. These never authorize edits or write source.
// The pure constraint helper is tested separately from the browser integration.
function layoutPx(raw) {
  if (typeof raw !== "string" || !/^(?:\d+(?:\.\d+)?|\.\d+)px$/.test(raw)) return null;
  const n=Number.parseFloat(raw);
  return Number.isFinite(n) && n>=0 && n<=1e9 ? n : null;
}
function layoutConstraint(property, data) {
  const issues=[];
  const measured=layoutPx(data.current);
  let min=0,max=10000;
  if (property==="width" || property==="height") {
    const rawMin=data.min==="auto" && data.autoMinKnown ? "0px" : data.min;
    const lower=layoutPx(rawMin), upper=data.max==="none"?10000:layoutPx(data.max);
    if (lower===null || upper===null || data.chrome===null || !["content-box","border-box"].includes(data.boxSizing) || data.aspectRatio!=="auto") {
      min=max=null;
      issues.push("incomplete");
    } else {
      min=Math.ceil(Math.max(lower,data.boxSizing==="border-box"?data.chrome:0));
      max=Math.min(10000,Math.floor(upper));
      if (min>max) {min=max=null;issues.push("incomplete");}
    }
  }
  if (measured===null) issues.push("unverified");
  return {property,min,max,measured,issues};
}

const layoutProperties = ["width", "height", "padding", "border-radius"];
const layoutNames = [
  "get_layout_context", "get_layout_constraints", "get_editable_properties",
  "assess_layout_change", "get_layout_impact", "verify_layout", "get_layout_issues",
];
function layoutMeasured(css, property) {
  if (property === "padding" || property === "border-radius") {
    const keys = property === "padding"
      ? ["padding-top", "padding-right", "padding-bottom", "padding-left"]
      : ["border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius"];
    const values = keys.map(k => css.getPropertyValue(k));
    return values.every(v => v === values[0]) ? values[0] : "";
  }
  return css.getPropertyValue(property);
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
  return css.transitionDuration.split(",").every(v => Number.parseFloat(v) === 0)
    && !node.getAnimations().some(a => a.pending || a.playState === "running" || a.playState === "paused");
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
function layoutProbe(node, view, tool, query, valid) {
  const property = query?.property, value = query?.value;
  const needsValue = ["assess_layout_change","get_layout_impact","verify_layout"].includes(tool);
  const needsProperty = needsValue || tool === "get_layout_constraints";
  if (!layoutNames.includes(tool) ||
      !query || Object.keys(query).some(k=>!["property","value"].includes(k)) ||
      (needsProperty ? !layoutProperties.includes(property) : property!==undefined) ||
      (needsValue ? !Number.isInteger(value)||value<0||value>10000 : value!==undefined))
    return {error:"INVALID_INPUT"};
  if (!valid() || !node.parentElement) return {error:"STALE_TARGET"};
  const parent=node.parentElement, css=getComputedStyle(node), parentCSS=getComputedStyle(parent);
  const kind=layoutParent(parentCSS);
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
    if (view.identity==="uncertain" || !["exact","derived"].includes(view.confidence) || !node.getClientRects().length)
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
    constraints,proposal:needsValue?{property,value}:null,
    assessment:null,sourceEditable:false,coverage:"mounted-only",
  };
  if (!needsValue) return {value:report};
  const constraint=constraints[0];
  const result={issues:[...constraint.issues],moved:0,measured:constraint.measured,measurement:"none"};
  report.assessment=result;
  const issue=(name)=>{if(!result.issues.includes(name))result.issues.push(name);};
  if (constraint.min!==null && (value<constraint.min||value>constraint.max)) issue("clamped");
  if(tool==="verify_layout"){
    result.measurement="observed";
    if(result.measured===null) issue("unverified");
    else if(Math.abs(result.measured-value)>0.5) issue("clamped");
    return {value:report};
  }
  if(constraint.min===null||constraint.issues.includes("unverified")||constraint.measured===null||
     node.getRootNode()!==document || parent.childElementCount>65 || kind==="unknown" ||
     !(node instanceof HTMLElement || node instanceof SVGElement) || node.localName.includes("-") ||
     node.hasAttribute("is") || node.closest("input,textarea,select,[contenteditable],[data-quil-private]")){
    issue("incomplete");issue("unverified");return {value:report};
  }
  const selector=layoutSelector(node);
  const peers=Array.from(parent.children).filter(n=>n!==node);
  const family=[node,parent,...peers];
  let ancestor=parent.parentElement, depth=0;
  while(ancestor && depth++<24){family.push(ancestor);ancestor=ancestor.parentElement;}
  if(!selector || ancestor || family.some(n=>!layoutStable(n))){
    issue("unverified");return {value:report};
  }
  const before=[rect,pr,...peers.map(layoutRect)];
  if(before.some(r=>!r)){issue("unverified");return {value:report};}
  const original=Array.from(document.adoptedStyleSheets??[]);
  let sheet, after, actual=null, restored=false, conflict=false, applied=false, failed=false;
  const sameSheets=(a,b)=>a.length===b.length&&a.every((s,i)=>s===b[i]);
  try{
    // A constructed stylesheet avoids changing any authored style attribute
    // or dispatching a mutation observer for a temporary inline edit.
    sheet=new CSSStyleSheet();
    sheet.replaceSync(selector+"{"+property+":"+value+"px !important;}");
    document.adoptedStyleSheets=[...original,sheet];
    applied=true;
    after=[layoutRect(node),layoutRect(parent),...peers.map(layoutRect)];
    actual=layoutPx(layoutMeasured(getComputedStyle(node),property));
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
        current.every((r,i)=>layoutSame(r,before[i]))&&family.every(layoutStable);
    }catch{restored=false;}
  }
  if(!restored) return {error:"RESET_FAILED"};
  if(failed||!applied||!after||actual===null){issue("unverified");return {value:report};}
  result.measurement="simulated";result.measured=actual;
  if(Math.abs(actual-value)>0.5) issue("clamped");
  result.moved=after.slice(2).filter((r,i)=>!layoutSame(r.slice(0,4),before[i+2].slice(0,4))).length;
  if(result.moved) issue("siblings-moved");
  if(!layoutSame(after[1].slice(0,4),before[1].slice(0,4))||result.moved) issue("reflow");
  for(const i of [0,1]){
    if(after[i][4]-after[i][6]>Math.max(0,before[i][4]-before[i][6])+1) issue("overflow-x");
    if(after[i][5]-after[i][7]>Math.max(0,before[i][5]-before[i][7])+1) issue("overflow-y");
  }
  if(property==="border-radius" && value*2>Math.min(after[0][2],after[0][3])) issue("incomplete");
  return {value:report};
}
