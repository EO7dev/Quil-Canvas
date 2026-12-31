// Lives inside the guest module. No DOM markers or source authority are added.
function createInspection(send, live, excluded = "#root,#app", canProbe = () => true, preview = {}) {
  let layoutResetFailed = false;
  let ids = new WeakMap(),
    refs = new Map(),
    history = new WeakMap();
  let opaque = [],
    lost = false;
  let mode = "interact",
    selection = null,
    hover = null,
    flash = null,
    flashTimer;
  let selectionEpoch = 0,
    selectionIntent = 0;
  let previous = "",
    previousBox = "",
    previousState = "",
    layout = 0,
    state = 0;
  let routeInstance = crypto.randomUUID(),
    locationKey = location.href,
    sequence = 0;
  let raf = 0,
    active = false;
  const keys =
    "width height min-width min-height max-width max-height box-sizing margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left row-gap column-gap overflow-x overflow-y display position top right bottom left flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self justify-content justify-self grid-template-columns grid-template-rows grid-column grid-row font-family font-size font-weight line-height letter-spacing text-align color background-color background-image border-top border-right border-bottom border-left border-radius box-shadow opacity transform".split(
      " ",
    );
  const identity = createIdentity();
  let transport;
  const scenes=typeof createScenes==="function"?createScenes():null;
  const captured=()=>playback.status()==="verified"&&scenes?.tracks(playback.mappingState()?.activation);
  // CSSOM leases belong to one document. Never install a root override.
  let globalDraft, globalProof, restoringGlobal=false;
  const tracked="color background-color border-top-color fill stroke font-family font-size font-weight line-height letter-spacing padding-top padding-right padding-bottom padding-left margin-top margin-right margin-bottom margin-left column-gap row-gap border-top-left-radius box-shadow opacity width height transition-duration animation-duration".split(" ");
  function restoreGlobal(){
    const g=globalDraft;
    if(!g)return true;
    globalDraft=undefined;
    clearTimeout(g.timer);
    let clean=true;
    for(const item of g.items){
      if(globalValues.equivalent(item.style.getPropertyValue(item.name),item.next)&&!item.style.getPropertyPriority(item.name))
        item.style.setProperty(item.name,item.old);
      if(!globalValues.equivalent(item.style.getPropertyValue(item.name),item.old)||item.style.getPropertyPriority(item.name)) clean=false;
    }
    // A competing CSSOM edit is not ours to overwrite. Block further preview
    // until an independent reload, rather than reporting discard success.
    if(!clean) layoutResetFailed=true;
    return clean;
  }
  async function globals(input){
    const response=(detail={})=>({value:{protocol:"globals-v1",...detail}});
    const {op,ticket,edits}=input||{};
    const limit=op==="observe"?400:2000;
    const collect=()=>{
      const result=[document.body];
      const tree=document.createTreeWalker(document.body,NodeFilter.SHOW_ELEMENT);
      while(result.length<limit+1&&tree.nextNode()){
        if(!["SCRIPT","STYLE","LINK","META","NOSCRIPT","NEXTJS-PORTAL"].includes(tree.currentNode.tagName))result.push(tree.currentNode);
      }
      return result;
    };
    const nodes=collect();
    const sameNodes=()=>{const current=collect();return current.length===nodes.length&&current.every((el,i)=>el===nodes[i]);};
    const snapshot=()=>nodes.map(el=>{
      const css=getComputedStyle(el);
      return tracked.map(k=>css.getPropertyValue(k)).join("\0");
    });
    const sheets=()=>[...new Set([...document.styleSheets,...document.adoptedStyleSheets])];
    const activeSheet=sheet=>!sheet.disabled&&(!sheet.media.length||matchMedia(sheet.media.mediaText).matches);
    const externalOpaque=(sheet,error)=>error?.name==="SecurityError"&&sheet.href&&new URL(sheet.href,location.href).origin!==location.origin;
    function opaqueSheets(){
      const urls=[];
      for(const sheet of sheets())if(activeSheet(sheet)){
        try{void sheet.cssRules.length}catch(error){
          if(!externalOpaque(sheet,error))throw error;
          urls.push([sheet.href,sheet.media.mediaText]);
        }
      }
      return urls.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
    }
    const context=()=>JSON.stringify([routeInstance,location.pathname,location.search,location.hash,innerWidth,innerHeight,document.documentElement.className,document.documentElement.dataset.theme,document.body.className,document.body.dataset.theme,matchMedia("(prefers-color-scheme: dark)").matches,opaqueSheets()]);
    // A reloaded document can compare the reviewed rendered sample, but cannot
    // claim continuity of its mount handles. Keep this weaker result distinct.
    async function signature(values){
      const index=new Map(nodes.map((el,i)=>[el,i]));
      const input=JSON.stringify([location.pathname,location.search,location.hash,innerWidth,innerHeight,document.documentElement.className,document.documentElement.dataset.theme,document.body.className,document.body.dataset.theme,matchMedia("(prefers-color-scheme: dark)").matches,opaqueSheets(),
        nodes.map((el,i)=>[index.get(el.parentElement)??-1,el.localName,el.getAttribute("class"),values[i]])]);
      const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(input));
      return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
    }
    function contrast(el){
      if(![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))return;
      const css=getComputedStyle(el);
      const rgb=/^rgb\((\d+), (\d+), (\d+)\)$/;
      function luminance(s){
        const m=rgb.exec(s);if(!m)return;
        const c=m.slice(1).map(x=>+x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
        return c[0]*.2126+c[1]*.7152+c[2]*.0722;
      }
      const fg=luminance(css.color);
      let bg;
      for(let p=el;p;p=p.parentElement){
        const style=getComputedStyle(p);
        if(style.opacity!=="1"||style.filter!=="none"||style.mixBlendMode!=="normal")return;
        if(bg===undefined){
          if(style.backgroundImage!=="none")return;
          if(style.backgroundColor==="rgba(0, 0, 0, 0)")continue;
          bg=luminance(style.backgroundColor);
          if(bg===undefined)return;
        }
      }
      if(fg===undefined||bg===undefined)return;
      return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05);
    }
    function matches(g){
      return g?.ticket===ticket&&Array.isArray(g.after)&&g.context===context()&&nodes.length===g.nodes.length&&
        g.nodes.every((el,i)=>el===nodes[i])&&snapshot().every((v,i)=>v===g.after[i]);
    }
    // Do not certify a transient frame while fonts, remounts, or CSS
    // transitions are changing measured values. Verification is read-only and
    // bounded; callers can check again without replaying a source write.
    const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
    function nextFrame(){
      return new Promise(resolve=>{
        const timer=setTimeout(()=>{cancelAnimationFrame(rafId);resolve(false)},120);
        const rafId=requestAnimationFrame(()=>{clearTimeout(timer);resolve(true)});
      });
    }
    function transitioning(){
      // A delayed CSS transition may report equal early frames. Don't certify
      // them if the browser already knows a tracked property will change.
      const visible=new Set(nodes);
      return document.getAnimations().some(a=>a.playState==="running"&&visible.has(a.effect?.target)&&
        typeof CSSTransition!=="undefined"&&a instanceof CSSTransition&&tracked.includes(a.transitionProperty));
    }
    async function waitStable(initialContext,expected,deadline,valid=()=>true){
      let prior=snapshot(),equalFrames=0;
      while(performance.now()<deadline){
        if(!await nextFrame()||!live()||!canProbe()||!valid()||context()!==initialContext||!sameNodes())return;
        const current=snapshot();
        if(equal(current,prior)&&!transitioning()&&(!expected||equal(current,expected))){
          if(++equalFrames===2)return current;
        }else equalFrames=0;
        prior=current;
      }
    }
    async function settled(expected,initialContext){
      if(document.fonts?.status==="loading")return false;
      return !!await waitStable(initialContext,expected,performance.now()+350)&&document.fonts?.status!=="loading";
    }
    if(op==="discard"){
      if(layoutResetFailed)return {error:"RECOVERY_REQUIRED"};
      if(restoringGlobal)return {error:"BUSY"};
      if(ticket===globalDraft?.ticket){
        const g=globalDraft;restoringGlobal=true;
        try{
          if(!restoreGlobal())return {error:"RECOVERY_REQUIRED"};
          // An interrupted mount may no longer be measurable. Source was
          // never changed; do not claim the old visual state was restored.
          if(g.context!==context()||g.nodes.length!==nodes.length||g.nodes.some((el,i)=>el!==nodes[i])||!sameNodes()||!await waitStable(g.context,g.before,performance.now()+2200)){
            layoutResetFailed=true;return {error:"RECOVERY_REQUIRED"};
          }
        }finally{restoringGlobal=false}
      }
      return response();
    }
    if(!live()||!canProbe()||interaction.node||interaction.blocked||layoutResetFailed||restoringGlobal||transport?.active())return {error:"BUSY"};
    if(op==="resample"){
      if(nodes.length>limit||!Array.isArray(edits)||edits.length<1||edits.length>33||!edits.every(it=>find(it,it.next,it.nextRevision)))return {error:"UNVERIFIED"};
      const candidate=snapshot(),initialContext=context(),proof=await signature(candidate);
      if(!await settled(candidate,initialContext)||!edits.every(it=>find(it,it.next,it.nextRevision)))return {error:"UNVERIFIED"};
      return response({signature:proof});
    }
    if(op==="verify"){
      const proof=globalProof;
      if(!matches(proof)||!proof.items.every(it=>find(it,it.next,it.nextRevision))||
        !await settled(proof.after,proof.context)||!matches(proof)||!proof.items.every(it=>find(it,it.next,it.nextRevision)))return {error:"UNVERIFIED"};
      return response({changed:proof.changed});
    }
    if(op==="valid"){
      if(!globalDraft||globalDraft.ticket!==ticket||context()!==globalDraft.context||
        !globalDraft.items.every(item=>find(item,item.next)?.style===item.style))return {error:"STALE_TARGET"};
      return response();
    }
    if(op==="finish"){
      if(!globalDraft||globalDraft.ticket!==ticket)return {error:"STALE_TARGET"};
      const g=globalDraft;restoringGlobal=true;
      try{
        const valid=matches(g)&&g.items.every(it=>find(it,it.next)?.style===it.style);
        if(!restoreGlobal())return {error:"RECOVERY_REQUIRED"};
        if(!await waitStable(g.context,g.before,performance.now()+2200)){
          layoutResetFailed=true;return {error:"RECOVERY_REQUIRED"};
        }
        if(!valid)return {error:"STALE_TARGET"};
      }finally{restoringGlobal=false}
      globalProof=g;
      setTimeout(()=>{if(globalProof===g)globalProof=undefined},15000);
      return response();
    }
    if(op==="observe"){
      const map=new Map(),selected=lookup(selection);
      const sampleNodes=nodes.slice(0,400);
      if(selected?.isConnected&&!sampleNodes.includes(selected))sampleNodes.unshift(selected);
      else if(selected){const n=sampleNodes.indexOf(selected);if(n>0)sampleNodes.unshift(...sampleNodes.splice(n,1));}
      for(const el of sampleNodes){
        if(!el.getClientRects().length)continue;
        const css=getComputedStyle(el);
        for(const k of tracked){
          const value=css.getPropertyValue(k);
          if(!value||value.length>160||/url\s*\(/i.test(value)||["none","auto","normal","0px","0s","rgba(0, 0, 0, 0)"].includes(value))continue;
          const key=k+"\0"+value;
          if(!map.has(key)&&map.size<1200)map.set(key,{name:k,value,count:0,selected:false});
          const r=map.get(key);
          if(r){r.count++;if(el===selected)r.selected=true}
        }
      }
      return response({rows:[...map.values()],limited:nodes.length>400,width:innerWidth});
    }
    function find(it,expected,revision=it.revision){
      if(!it||typeof it.owner!=="string"||typeof revision!=="string"||!/^([a-f0-9]{64})$/.test(revision))return;
      const found=[];
      try{
        // An inaccessible external sheet can affect the cascade, but cannot
        // substitute for the exact compiler-owned authored rule. Preserve
        // visible-sample-only coverage and report the opacity to the user.
        // Extraction still requires complete readable sheets.
        for(const sheet of sheets()){
          if(!activeSheet(sheet))continue;
          let rules;
          try{rules=sheet.cssRules}catch(error){
            if(!it.extraction&&externalOpaque(sheet,error))continue;
            return;
          }
          for(const rule of rules)
            if(rule.selectorText===it.scope&&(it.extraction||rule.style.getPropertyValue(it.name))&&
              (!it.insert||previewDriver.globalOwner?.(rule,it,revision)))found.push(rule);
        }
      }catch{return}
      const rule=found[0];
      if(it.extraction&&!it.insert){const style=document.createElement("span").style;style.setProperty(it.name,expected);expected=style.getPropertyValue(it.name).trim();if(!expected)return;}
      if(found.length===1&&globalValues.equivalent(rule.style.getPropertyValue(it.name).trim(),expected)&&!rule.style.getPropertyPriority(it.name)&&
        previewDriver.globalOwner?.(rule,it,revision))return rule;
    }
    const extraction=input.extraction===true;
    if(op!=="preview"||typeof ticket!=="string"||!Array.isArray(edits)||!edits.length||edits.length>(extraction?33:32)||globalDraft)return {error:"UNSUPPORTED"};
    if(nodes.length>limit)return {error:"PROJECT_LIMIT"};
    const validHex=v=>typeof v==="string"&&/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(v);
    if(extraction){
      const root=edits[0];
      if(edits.length<3||root?.insert!==true||root.scope!==":root"||root.value!==""||!/^--[a-z][a-z0-9-]{1,63}$/.test(root.name)||root.name.startsWith("--quil-")||!validHex(root.next))return {error:"INVALID_INPUT"};
      if(edits.slice(1).some(e=>!e||e.insert||!e.extraction||e.name!==edits[1].name||!/^([a-zA-Z][\w-]*|\.[a-zA-Z_][\w-]*)$/.test(e.scope)||!["color","background-color"].includes(e.name)||e.value!==root.next||e.next!=="var("+root.name+")"||!nodes.some(n=>n.matches(e.scope))))return {error:"INVALID_INPUT"};
      try{
        if(document.adoptedStyleSheets.length||nodes.some(n=>n.shadowRoot||getComputedStyle(n).getPropertyValue(root.name)))return {error:"AMBIGUOUS_SOURCE"};
        const conflicts=rules=>[...rules].some(r=>r.cssText.toLowerCase().includes(root.name.toLowerCase())||(r.cssRules&&conflicts(r.cssRules)));
        for(const sheet of document.styleSheets)if(conflicts(sheet.cssRules))return {error:"AMBIGUOUS_SOURCE"};
      }catch{return {error:"AMBIGUOUS_SOURCE"}}
    }
    const items=[];
    for(const edit of edits){
      if(!edit||typeof edit!=="object"||typeof edit.owner!=="string"||!/^([a-f0-9]{64})$/.test(edit.revision)||!/^([a-f0-9]{64})$/.test(edit.nextRevision))return {error:"INVALID_INPUT"};
      if(!extraction&&(!/^(:root|html|\.dark|\.light)$/.test(edit.scope)||!/^--[\w-]+$/.test(edit.name)||
         !globalValues.allowed(edit.value,edit.next,edit.name)||(globalValues.format(edit.next)==="oklch"&&!CSS.supports("color",edit.next))))return {error:"INVALID_INPUT"};
      const style=find(edit,edit.value)?.style;
      if(!style||items.some(i=>i.style===style&&i.name===edit.name))return {error:"AMBIGUOUS_SOURCE"};
      items.push({...edit,style,old:style.getPropertyValue(edit.name)});
    }
    const initialContext=context(),deadline=performance.now()+2400;
    const before=await waitStable(initialContext,undefined,deadline,()=>!globalDraft);
    if(!before)return {error:"UNVERIFIED"};
    const ratios=nodes.map(contrast);
    const beforeSignature=await signature(before);
    if(globalDraft||!live()||!canProbe()||context()!==initialContext||!sameNodes()||!snapshot().every((v,i)=>v===before[i]))return {error:"STALE_TARGET"};
    const g=globalDraft={items,ticket,nodes,before,context:context(),timer:setTimeout(restoreGlobal,60000)};
    try{
      const effects=[];
      for(const item of items){
        const previous=items.length>1?snapshot():before;
        item.style.setProperty(item.name,item.next);
        const next=await waitStable(initialContext,undefined,deadline,()=>globalDraft===g);
        if(!next){restoreGlobal();return {error:"UNVERIFIED"}}
        effects.push(next.filter((v,i)=>v!==previous[i]).length);
        if(!extraction&&input.allowUnchanged!==true&&!effects.at(-1)){restoreGlobal();return {error:"UNVERIFIED"}}
      }
      g.after=snapshot();
      g.changed=g.after.filter((v,i)=>v!==before[i]).length;
      if(extraction?g.changed!==0:(!g.changed&&input.allowUnchanged!==true)){restoreGlobal();return {error:"UNVERIFIED"}}
      let lower=0,assessed=0;
      for(let i=0;i<nodes.length;i++){
        if(g.after[i]===before[i]||ratios[i]===undefined)continue;
        const ratio=contrast(nodes[i]);
        if(ratio===undefined)continue;
        assessed++;
        if(ratio<ratios[i])lower++;
      }
      const reviewed=await signature(g.after);
      if(globalDraft!==g||!sameNodes()||!matches(g)){restoreGlobal();return {error:"STALE_TARGET"}}
      return response({changed:g.changed,total:nodes.length,lower,assessed,effects,signature:reviewed,beforeSignature,opaqueSheets:opaqueSheets().length});
    }catch{restoreGlobal();return {error:"UNSUPPORTED"}}
  }
  function invalidatePreview() {
    restoreGlobal();
    transport?.dispose();
    try {
      if (preview.invalidate?.() === false) layoutResetFailed = true;
    } catch {
      layoutResetFailed = true;
    }
  }
  let cases = [],
    leaseTimer;
  function renew() {
    clearTimeout(leaseTimer);
    leaseTimer = setTimeout(() => {
      invalidatePreview();
      cases = [];
      playback.reset();
      if (identity.configure([])) revoke();
    }, 6000);
  }
  function revoke() {
    invalidatePreview();
    clearInteraction();
    playback.resume();
    state++;
    refs.clear();
    ids = new WeakMap();
    lost = !!selection;
    selection = hover = flash = null;
    size.disconnect();
    schedule();
  }
  const playback = createPlayback(revoke);
  const interaction=createInteractionPreview((sheet) => preview.ownsSheet?.(sheet) === true);
  // Plain live inspection also runs without a framework driver. Missing
  // module evidence must refuse preview rather than break observation.
  function mountedModules(){
    try {
      if(typeof previewDriver==="undefined" || typeof previewDriver?.modules!=="function")return [];
      return Array.from(previewDriver.modules()??[]);
    }catch{return [];}
  }
  function clearInteraction(){
    if(!interaction.node)return !interaction.blocked;
    const ok=interaction.clear();
    state++;selectionEpoch++;
    if(!ok)layoutResetFailed=true;
    return ok;
  }
  function currentInteraction(node,deep=false){
    if(!interaction.node || interaction.node!==node)return null;
    return interaction.read(node,mountedModules(),deep);
  }
  function checkInteraction(){
    if(interaction.node && (interaction.node!==lookup(selection) ||
      !currentInteraction(interaction.node,true))){
      clearInteraction();
      return false;
    }
    return !interaction.blocked;
  }
  addEventListener("pagehide",()=>{invalidatePreview();clearInteraction();playback.reset();});
  function site(el) {
    const marker = el.getAttribute("data-quil-site");
    return marker && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(marker)
      ? marker
      : null;
  }
  const box = (el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x, y, width, height };
  };
  function identify(el) {
    let record = ids.get(el);
    const key = identity.key(el);
    if (
      !record ||
      key !== record.key ||
      record.site !== site(el) ||
      record.route !== routeInstance
    ) {
      if (record) refs.delete(record.id);
      record = {
        id: crypto.randomUUID(),
        key,
        site: site(el),
        route: routeInstance,
      };
      ids.set(el, record);
    }
    if (!refs.has(record.id)) {
      if (refs.size >= 2048) {
        for (const id of refs.keys())
          if (id !== selection && id !== flash) {
            refs.delete(id);
            break;
          }
      }
      refs.set(record.id, new WeakRef(el));
    }
    return record.id;
  }
  function lookup(id) {
    const el = refs.get(id)?.deref();
    if (
      !el?.isConnected ||
      el.ownerDocument !== document ||
      identify(el) !== id ||
      !el.getClientRects().length ||
      getComputedStyle(el).visibility === "hidden"
    )
      return null;
    return el;
  }
  function hit(x, y) {
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
    const hit = document.elementFromPoint(x, y);
    const el = hit?.closest("svg.lucide") ?? hit;
    return el && !el.matches("html,body,script,style," + excluded) ? el : null;
  }
  function target(el) {
    return { instance: identify(el), site: site(el) };
  }
  function context() {
    const scenario = document.querySelector(
      "meta[name=quil-active-scenario]",
    )?.content;
    return {
      layout,
      state,
      routeInstance,
      viewport: { width: innerWidth, height: innerHeight },
      scenario: playback.id() ?? (scenario?.slice(0, 80) || null),
    };
  }
  // Explicit display labels only. Never use layer names for mapping or authority.
  function layerName(el) {
    const label = el.getAttribute("data-quil-layer");
    return label && /^[A-Za-z][A-Za-z0-9 ._-]{0,39}$/.test(label) &&
      !el.closest("[data-quil-private]") ? { layer: label } : {};
  }
  const supportedStates = [
    "hover", "focus", "focus-visible", "focus-within", "active",
    "checked", "disabled", "invalid", "open",
  ].filter(name => CSS.supports("selector(:" + name + ")"));
  function observe(el, commandOnly = false) {
    const bounds = box(el),
      parent = el.parentElement,
      css = getComputedStyle(el),
      parentCSS = parent && getComputedStyle(parent);
    const computed = Object.fromEntries(
      keys.map((k) => [k, css.getPropertyValue(k).slice(0, 256)]),
    );
    const states = supportedStates.filter(selector => el.matches(":scope:" + selector));
    for (const k of [
      "busy",
      "expanded",
      "selected",
      "pressed",
      "disabled",
      "invalid",
    ])
      if (el.getAttribute("aria-" + k) === "true") states.push("aria-" + k);
    if (el.closest("dialog[open],[role=dialog]")) states.push("dialog");
    if (el.closest("[aria-busy=true]")) states.push("busy");
    const signal = el
      .closest("[data-quil-state]")
      ?.getAttribute("data-quil-state");
    if (["loading", "empty", "error", "success", "ready"].includes(signal))
      states.push(signal);
    const animated = motionOf(el);
    const parentBounds = parent ? box(parent) : null;
    const layoutEvidence = measureLayout(el, css, parent, parentCSS, animated);
    const geometry = JSON.stringify([
      layoutEvidence,
      bounds,
      parentBounds,
      innerWidth,
      innerHeight,
    ]);
    if (previousBox !== geometry) {
      layout++;
      previousBox = geometry;
    }
    const pin=currentInteraction(el);
    const signature = JSON.stringify([
      states,
      pin?.token??null,
      animated,
      computed,
      context().scenario,
    ]);
    if (previousState !== signature) {
      state++;
      previousState = signature;
    }
    const prior = history.get(el),
      activeStates = JSON.stringify(states);
    const dynamic = prior?.dynamic ?? new Set();
    if (prior && prior.activeStates !== activeStates) {
      for (const key of keys)
        if (prior.computed[key] !== computed[key] && !animated.includes(key))
          dynamic.add(key);
    }
    history.set(el, { computed, activeStates, dynamic });
    // A draft validates twice per update. Preserve geometry, state epochs,
    // identity and computed styles, skipping only inspector presentation data.
    if (commandOnly) return {
      computed, states, animated, confidence: layoutEvidence.confidence,
      identity: identity.confidence(el), context: context(),
    };
    const ancestors = [];
    for (
      let p = parent;
      p && p !== document.documentElement && ancestors.length < 24;
      p = p.parentElement
    )
      ancestors.push({ instance: identify(p), tag: p.localName, ...layerName(p) });
    const text =
      el.childNodes.length === 1 &&
      el.firstChild?.nodeType === 3 &&
      !el.closest("input,textarea,select,[contenteditable],[data-quil-private]")
        ? el.firstChild.data.slice(0, 160)
        : null;
    return {
      target: target(el),
      externalCandidate:
        !site(el) &&
        !!parent &&
        !!site(parent) &&
        parent.childElementCount === 1 &&
        el.classList.length > 0,
      tag: el.localName,
      ...layerName(el),
      bounds,
      computed,
      ancestors,
      parent: ancestors[0]?.instance ?? null,
      parentDisplay: parentCSS?.display ?? null,
      parentBounds,
      ...layoutEvidence,
      identity: identity.confidence(el),
      text,
      states,
      ...(pin?{interactionPreview:{kind:pin.kind,authored:pin.authored}}:{}),
      animated,
      dynamic: [...dynamic],
      context: context(),
    };
  }
  function visibleBox(el) {
    if (!el) return null;
    const rect = box(el);
    let left = 0,
      top = 0,
      right = innerWidth,
      bottom = innerHeight;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const css = getComputedStyle(p),
        b = p.getBoundingClientRect();
      if (css.overflowX !== "visible") {
        const scale = p.offsetWidth ? b.width / p.offsetWidth : 1;
        left = Math.max(left, b.left + (p.clientLeft || 0) * scale);
        right = Math.min(
          right,
          p.offsetWidth
            ? b.left + (p.clientLeft + p.clientWidth) * scale
            : b.right,
        );
      }
      if (css.overflowY !== "visible") {
        const scale = p.offsetHeight ? b.height / p.offsetHeight : 1;
        top = Math.max(top, b.top + (p.clientTop || 0) * scale);
        bottom = Math.min(
          bottom,
          p.offsetHeight
            ? b.top + (p.clientTop + p.clientHeight) * scale
            : b.bottom,
        );
      }
    }
    const x = Math.max(left, rect.x),
      y = Math.max(top, rect.y);
    return {
      x,
      y,
      width: Math.max(0, Math.min(right, rect.x + rect.width) - x),
      height: Math.max(0, Math.min(bottom, rect.y + rect.height) - y),
    };
  }
  function refresh() {
    raf = 0;
    if (!active || !live()) return;
    checkInteraction();
    const node = lookup(selection);
    if (selection && !node) {
      playback.resume();
      lost = true;
      selection = null;
      size.disconnect();
    }
    const shields =
      mode === "edit"
        ? opaque
            .map((el) => visibleBox(el))
            .filter((b) => b && b.width && b.height)
        : [];
    const observation = node ? observe(node) : null;
    const packet = {
      mode,
      intent: selectionIntent,
      shields,
      observation,
      outline: visibleBox(node),
      hover: visibleBox(lookup(hover)),
      highlight: visibleBox(lookup(flash)),
      lost,
    };
    const next = JSON.stringify(packet);
    if (next !== previous) {
      send({ kind: "selection", sequence: ++sequence, ...packet });
      previous = next;
    }
    if (observation?.animated.length || flash) schedule();
  }
  function schedule() {
    if (active && !raf && (selection || hover || flash || mode === "edit"))
      raf = requestAnimationFrame(refresh);
  }
  function force() {
    previous = "";
    if (raf) cancelAnimationFrame(raf);
    refresh();
  }
  let observedParent;
  function choose(el, explicit = true) {
    if (explicit) selectionIntent++;
    invalidatePreview();
    clearInteraction();
    selectionEpoch++;
    playback.resume();
    lost = false;
    const next = el ? identify(el) : null;
    // Re-observing the same pair immediately schedules another full geometry
    // pass. Always publish the new intent and sample the current styles below.
    if (!el || next !== selection || el.parentElement !== (observedParent?.deref() ?? null)) {
      size.disconnect();
      observedParent = el?.parentElement ? new WeakRef(el.parentElement) : undefined;
      if (el) {
        size.observe(el);
        if (el.parentElement) size.observe(el.parentElement);
      }
    }
    selection = next;
    hover = flash = null;
    force();
  }
  function reset() {
    scenes?.clear();
    invalidatePreview();
    clearInteraction();
    selectionEpoch++;
    playback.reset();
    mode = "interact";
    lost = false;
    opaque = [];
    selection = hover = flash = null;
    size.disconnect();
    clearTimeout(flashTimer);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    previous = "";
  }
  function navigation() {
    if (location.href === locationKey) return;
    locationKey = location.href;
    routeInstance = crypto.randomUUID();
    refs.clear();
    reset();
    state++;
  }
  const size = new ResizeObserver(schedule);
  const changes = new MutationObserver((records) => {
    if (!active) return;
    if (
      mode === "edit" &&
      records.some(
        (r) =>
          r.type === "childList" &&
          [...r.addedNodes, ...r.removedNodes].some(
            (n) =>
              n.nodeType === 1 &&
              (n.matches("iframe") || n.querySelector("iframe")),
          ),
      )
    ) {
      opaque = Array.from(document.querySelectorAll("iframe"));
      if (opaque.length > 64) {
        reset();
        force();
        return;
      }
    }
    for (const r of records) {
      if (r.type === "attributes" && identity.relevant(r.attributeName)) {
        for (const [id, ref] of refs) {
          const el = ref.deref();
          if (el && r.target.contains(el)) {
            refs.delete(id);
            ids.delete(el);
          }
        }
      }
      for (const removed of r.removedNodes) {
        if (removed.nodeType !== 1) continue;
        // Retire detached trees even when reinserted before the next frame.
        for (const [id, ref] of refs) {
          const el = ref.deref();
          if (!el || removed.contains(el)) {
            refs.delete(id);
            if (el) ids.delete(el);
          }
        }
      }
    }
    schedule();
  });
  changes.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  for (const name of [
    "resize",
    "scroll",
    "input",
    "change",
    "focusin",
    "focusout",
    "transitionrun",
    "transitionend",
    "animationstart",
    "animationend",
    "toggle",
  ])
    addEventListener(name, schedule, true);
  function gesture(e) {
    if (!active || mode !== "edit") return;
    if (!live()) {
      e.stopImmediatePropagation();
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (e.type === "pointermove") {
      const el = hit(e.clientX, e.clientY);
      const next = el ? identify(el) : null;
      if (hover !== next) {
        hover = next;
        if (!raf) raf = requestAnimationFrame(refresh);
      }
      schedule();
    }
    if (e.type === "pointerout" && !e.relatedTarget) {
      hover = null;
      force();
    }
    e.stopImmediatePropagation();
    if (
      e.cancelable &&
      !["pointermove", "mousemove", "pointerover", "pointerout"].includes(
        e.type,
      )
    )
      e.preventDefault();
    if (e.type === "click" && e.button === 0) choose(hit(e.clientX, e.clientY));
    if (e.type === "pointerdown" && e.button === 0) {
      const el = hit(e.clientX, e.clientY);
      if (el?.matches(":disabled")) choose(el);
    }
    if (e.type === "dblclick" && e.button === 0) {
      const el = hit(e.clientX, e.clientY);
      const child =
        el &&
        Array.from(el.children).find(
          (c) =>
            c.getClientRects().length &&
            getComputedStyle(c).visibility === "visible",
        );
      if (child) choose(child);
    }
    if (e.type === "keydown" && e.key === "Escape") {
      const parent = lookup(selection)?.parentElement;
      choose(
        parent && !parent.matches("html,body," + excluded) ? parent : null,
      );
    }
  }
  for (const type of [
    "click",
    "dblclick",
    "pointerdown",
    "pointerup",
    "pointermove",
    "pointerover",
    "pointerout",
    "mousedown",
    "mouseup",
    "mousemove",
    "mouseover",
    "mouseout",
    "contextmenu",
    "auxclick",
    "touchstart",
    "touchend",
    "keydown",
    "keypress",
    "keyup",
    "beforeinput",
    "input",
    "change",
    "reset",
    "dragover",
    "submit",
    "dragstart",
    "drop",
    "paste",
    "cut",
  ])
    addEventListener(type, gesture, { capture: true, passive: false });
  function peerControl(node,rect,modules) {
    const key=site(node);
    const owners=key?modules.filter(([,mod])=>mod.sites?.includes(key)):[];
    return {tag:node.localName,owner:owners.length===1?owners[0][0]:null,
      ordinal:owners.length===1?owners[0][1].sites.indexOf(key):-1,
      box:rect.slice(0,4)};
  }
  function inspectLayout(el,m,privateText,captureControls){
    if(appearance.isText(m.layout?.property)&&!privateText)return {error:"UNSUPPORTED"};
        if (layoutResetFailed) return { error: "RESET_FAILED" };
        if (!canProbe()) return { error: "BUSY" };
        if (!el || selection !== m.instance || mode !== "edit")
          return { error: "STALE_TARGET" };
        const view = observe(el);
        const pin=currentInteraction(el,true);
        if(interaction.node&&!pin)return {error:"STALE_TARGET"};
        const status = playback.status();
        if ((status && status !== "verified") ||
            (view.context.scenario && !playback.mappingState()))
          return { error: "UNVERIFIED" };
        const valid = () => live() && canProbe() && mode === "edit" &&
          selection === m.instance && lookup(selection) === el &&
          location.href === locationKey && routeInstance === view.context.routeInstance &&
          innerWidth === view.context.viewport.width && innerHeight === view.context.viewport.height &&
          (!pin||currentInteraction(el)?.token===pin.token);
        const result = layoutProbe(el, view, m.tool, m.layout, valid,pin?.kind??null,captureControls);
        if (result.error === "RESET_FAILED") layoutResetFailed = true;
        return result;
        }
  function request(m) {
    navigation();
    if (!active || m.routeInstance !== routeInstance)
      return { error: "STALE_TARGET" };
    // The matching document may be between HMR callbacks. Neither an old
    // render nor a temporarily absent selection authorizes a new write.
    if (!live()) {
      if (m.action === "render-check") return { value: "waiting" };
      if (["selected", "visual", "history-target"].includes(m.action))
        return { error: "BRIDGE_UNAVAILABLE" };
      return { error: "STALE_TARGET" };
    }
    // The parent authorizes own-save continuity before this private lookup.
    // Preserve an existing interaction pin when history cannot be restored.
    if(transport?.active() && !["transport","configure","select","pick","point","mode","context","selected","reset_scenario","inspect","highlight"].includes(m.action))
      return {error:"BUSY"};
    if(m.action==="globals")return globals(m.input);
    if (m.action === "history-target") return restoreHistory(m.history, m.intent);
    if(!checkInteraction()&&["visual","visual-preflight","layout-probe","interaction-preview"].includes(m.action)){
      force();
      return {error:layoutResetFailed?"RESET_FAILED":"STALE_TARGET"};
    }
    const el = lookup(m.instance);
    if (m.action === "transport") {
      const transition=m.instance==="scenario";
      const node=transition?document.body:el;
      const valid = target => live() && canProbe() && !interaction.node &&
        !interaction.blocked && !layoutResetFailed &&
        (target===document.body ? !!captured() :
        mode==="edit" && lookup(selection)===target &&
        (!playback.status()&&!context().scenario || playback.status()==="verified"&&!!playback.mappingState()));
      if (!node || (!transition && (node===document.body || lookup(selection)!==node))) return {error:"STALE_TARGET"};
      if (!valid(node)) return {error:transition?"UNSUPPORTED":"BUSY"};
      try {
        if(transition && (m.input.simulation||m.input.targetIds))return {error:"INVALID_INPUT"};
        transport ??= createTransport(valid, playback.motionFor,scenes);
        const tracks=transition?captured():null;
        if(m.input.op==="samples"){
          if(transition||typeof m.input.probe!=="string"||!preview.samples)return {error:"UNSUPPORTED"};
          return {value:{protocol:"transport-v1",state:"idle",epoch:0,samples:preview.samples(m.input.probe)}}
        }
        return {value:{protocol:"transport-v1",...transport.run(node,m.input,tracks),
          ...(tracks?{transition:tracks.map(t=>t.kind)}:{})}};
      } catch(e) {
        return {error:["UNSUPPORTED","STALE_TARGET","RESET_FAILED","BUSY"].includes(e.code)?e.code:"INVALID_INPUT"};
      }
    }
    switch (m.action) {
      case "configure":
        renew();
        cases = m.cases;
        if (identity.configure(cases)) revoke();
        playback.reconcile(cases);
        return { value: playback.status() ?? "idle" };
      case "activate_scenario":
      case "verify_scenario": {
        const scenario = cases.find(
          (r) =>
            r.kind &&
            !r.stale &&
            r.version === m.scenario?.version &&
            r.id === m.scenario?.id,
        );
        if (!scenario) return { error: "STALE_TARGET" };
        if(m.action==="activate_scenario") {
          invalidatePreview();
          if(!clearInteraction())return {error:"RESET_FAILED"};
        }
        renew();
        const before=m.action==="activate_scenario"?scenes?.begin():null;
        return playback.run({ ...m, scenario }, el).then(result=>{
          if(before&&result.value==="verified"&&playback.status()==="verified")
            scenes.finish(before,playback.mappingState()?.activation);
          return result;
        });
      }
      case "reset_scenario":
        scenes?.clear();
        invalidatePreview();
        if(!clearInteraction())return {error:"RESET_FAILED"};
        return playback.run(m, el);
      case "interaction-preview": {
        if(layoutResetFailed)return {error:"RESET_FAILED"};
        if(!canProbe())return {error:"BUSY"};
        if(!el||selection!==m.instance||mode!=="edit"||identity.confidence(el)==="uncertain")
          return {error:"STALE_TARGET"};
        if(![...interactionKinds,"clear"].includes(m.state))return {error:"INVALID_INPUT"};
        const status=playback.status();
        if(status&&status!=="verified")return {error:"UNVERIFIED"};
        if(!clearInteraction())return {error:"RESET_FAILED"};
        const modules=m.state==="clear"?[]:mountedModules();
        const result=m.state!=="clear"&&!modules.length
          ? {error:"UNSUPPORTED"}
          : interaction.pin(el,m.state,modules);
        if(result.error==="RESET_FAILED")layoutResetFailed=true;
        state++;selectionEpoch++;force();
        return result;
      }
      case "motion":
        invalidatePreview();
        return m.instance === selection
          ? playback.run(m, lookup(selection))
          : { error: "STALE_TARGET" };
      case "pick":
        // One frame, one hit and one intent. Avoid publishing a transient
        // empty selection between entering Edit and selecting the target.
        if (!Number.isFinite(m.x) || !Number.isFinite(m.y))
          return { error: "INVALID_INPUT" };
        if (document.querySelectorAll("iframe").length > 64)
          return { error: "UNSUPPORTED" };
        {
          const node = hit(m.x, m.y);
          if (!node) return { error: "STALE_TARGET" };
          mode = "edit";
          opaque = Array.from(document.querySelectorAll("iframe"));
          choose(node);
          return { value: null };
        }
      case "mode":
        if (!["edit", "interact"].includes(m.mode))
          return { error: "INVALID_INPUT" };
        invalidatePreview();
        if (
          m.mode === "edit" &&
          document.querySelectorAll("iframe").length > 64
        )
          return { error: "UNSUPPORTED" };
        mode = m.mode;
        hover = null;
        opaque =
          mode === "edit"
            ? Array.from(document.querySelectorAll("iframe"))
            : [];
        if (mode === "interact") choose(null);
        else {
          selectionIntent++;
          force();
        }
        return { value: null };
      case "point": {
        if (!Number.isFinite(m.x) || !Number.isFinite(m.y))
          return { error: "INVALID_INPUT" };
        const node = hit(m.x, m.y);
        return { value: node ? target(node) : null };
      }
      case "context":
        return { value: context() };
      case "render-check": {
        if (layoutResetFailed) return { error: "RESET_FAILED" };
        if (!canProbe()) return { error: "BUSY" };
        const check = m.check;
        const modules = new Map(previewDriver.modules() ?? []);
        const changed = modules.get(check.file);
        if (
          changed?.revision !== check.revision ||
          (changed.css && !changed.nextCss &&
            (!changed.style?.isConnected ||
              changed.text !== changed.style.textContent)) ||
          ![...modules.values()].some((mod) => mod.sites?.includes(check.site))
        )
          return { value: "waiting" };
        const hits = document.querySelectorAll(
          '[data-quil-site="' + CSS.escape(check.site) + '"]',
        );
        const controls=check.controls;
        const success=controls?"checked":"matched";
        if (controls) {
          // No old-frame match, stale modules, active playback or leaked preview.
          if (document.adoptedStyleSheets?.length || context().scenario) return {value:"different"};
          if ((doc===controls.document && (routeInstance!==controls.routeInstance ||
              !changed.css)) || route()!==controls.route || playback.status() ||
              interaction.node || interaction.blocked || location.href!==locationKey ||
              !check.viewport || innerWidth!==check.viewport.width || innerHeight!==check.viewport.height ||
              controls.dependencies.length!==modules.size ||
              controls.dependencies.some(({file,revision})=>{
                const entry=modules.get(file);
                return entry?.revision!==revision || (entry.css&&!entry.nextCss&&
                  (!entry.style?.isConnected||entry.text!==entry.style.textContent));
              })) return {value:"waiting"};
          const origin=check.page ? [...hits].find(n=>n.parentElement?.children[controls.index]===n)
            : check.external?hits[0]?.firstElementChild:hits[0];
          if(!origin || !layoutStable(origin) || origin.parentElement?.children[controls.index]!==origin)
            return {value:"waiting"};
          if (!check.page && !layoutSame(controls.targetBox,layoutRect(origin)))
            return {value:"different"};
          const peers=[...origin.parentElement.children].filter(n=>n!==origin);
          if(peers.length!==controls.peers.length)return {value:"different"};
          for(const [i,peer] of peers.entries()){
            const rect=layoutRect(peer),expected=controls.peers[i];
            if(!rect || !layoutStable(peer))return {value:"waiting"};
            const actual=peerControl(peer,rect,[...modules]);
            if(actual.owner!==expected.owner || actual.ordinal!==expected.ordinal ||
                actual.tag!==expected.tag ||
                (!(check.page && site(peer)===check.site) && !layoutSame(actual.box,expected.box)))
              return {value:"different"};
          }
        }
        if (check.page) {
          const page = check.page;
          if (check.external || !["width","height","padding","border-radius"].includes(check.property) ||
              !changed.sites?.includes(page.parentSite) || page.values.length !== hits.length ||
              page.viewport.width !== innerWidth || page.viewport.height !== innerHeight ||
              interaction.node || hits.length < 2) return {value:"waiting"};
          const parents = document.querySelectorAll('[data-quil-site="' + CSS.escape(page.parentSite) + '"]');
          if (parents.length !== 1 || [...hits].some(n => n.parentElement !== parents[0] ||
              n.localName !== check.tag || !n.getClientRects().length ||
              identity.confidence(n) === "uncertain" || !layoutStable(n))) return {value:"waiting"};
          const values = [...parents[0].children].filter(n => site(n) === check.site)
            .map(n => layoutPx(layoutMeasured(getComputedStyle(n),check.property)));
          return {value: values.every((v,i) => v !== null && Math.abs(v-page.values[i]) <= 0.5)
              ? success : "different"};
        }
        if (hits.length !== 1) return { value: "waiting" };
        const node = check.external
          ? hits[0].childElementCount === 1 && hits[0].firstElementChild
          : hits[0];
        if (
          !node ||
          node.localName !== check.tag ||
          !node.getClientRects().length ||
          identity.confidence(node) === "uncertain" ||
          node.getAnimations().length
        )
          return { value: "waiting" };
        if (changed.nextCss) {
          const proof = visualStyles(node, check.property, [...modules]);
          if (proof.conflict || proof.inline || proof.sheet?.file !== check.file ||
              proof.sheet.revision !== check.revision) return { value: "waiting" };
        }
        // A matching source revision can be mounted while web fonts are
        // still loading (e.g. Next's development overlay). Appearance
        // snapshots deliberately require loaded fonts; the temporary absence
        // of evidence isn't a settled value mismatch. Let the existing bounded
        // verification loop wait, without relaxing any source or value proof.
        if (appearance.isAppearance(check.property) && document.fonts?.status === "loading")
          return { value: "waiting" };
        if (document.fonts) {
          const stack=getComputedStyle(node).fontFamily.split(",").map(s=>s.trim().replace(/["']/g,""));
          const faces=[...document.fonts];
          for(const face of faces){
            const family=face.family.replace(/["']/g,"");
            if(face.status!=="error"||!stack.includes(family))continue;
            if(family===stack[0]+" Fallback"&&faces.some(f=>f.status==="loaded"&&f.style===face.style&&f.family.replace(/["']/g,"")===stack[0]))continue;
            return {value:"waiting"};
          }
        }
        const c = check.context;
        const intent=layoutIntent("assess_layout_change",{property:check.property,value:check.value,strategy:check.strategy});
        if(!intent)return {error:"INVALID_INPUT"};
        if(check.viewport&&(check.viewport.width!==innerWidth||check.viewport.height!==innerHeight))
          return {value:"inactive"};
        let temporary=null;
        if(check.interactionPreview){
          if(layoutResetFailed||mode!=="edit"||lookup(selection)!==node||!canProbe()||
             !interactionKinds.includes(c.kind))return {value:"inactive"};
          const pinned=currentInteraction(node,true);
          if(interaction.node&&pinned?.kind!==c.kind)return {value:"inactive"};
          if(!pinned){
            temporary=createInteractionPreview();
            const result=temporary.pin(node,c.kind,mountedModules());
            if(result.error){if(temporary.blocked)layoutResetFailed=true;return {value:"waiting"};}
            if(!result.value?.authored){
              if(!temporary.clear())layoutResetFailed=true;
              return {value:"different"};
            }
          }else if(!pinned.authored)return {value:"different"};
        }else if(interaction.node||!layoutRuleActive(node,c))return {value:"inactive"};
        let matches=false,restored=true;
        try{
          const owner=gapProperty(check.property)?layoutGapChildren(node):null;
          const eligible=(!liveSpacingProperties.includes(check.property)||spacingMode(node))&&
            (!gapProperty(check.property)||(owner&&check.gapOwner&&check.gapOwner.kind===owner.kind&&check.gapOwner.children===owner.children.length));
          if(appearance.isText(check.property))matches=eligible&&literalTextSnapshot(node)?.value===check.value;
          else if(appearance.isAppearance(check.property))matches=eligible&&appearanceSnapshot(node,check.property)?.value===check.value;
          else {
            const measured=eligible?layoutPx(layoutMeasured(getComputedStyle(node),check.property)):null;
            matches=intent.proposal.strategy==="fixed"?measured!==null&&Math.abs(measured-check.value)<=0.5:
              eligible&&layoutSpecified(node,check.property)===intent.css&&measured!==null&&
              Number.isFinite(check.expectedMeasured)&&Math.abs(measured-check.expectedMeasured)<=0.5;
          }
        }finally{
          if(temporary&&!temporary.clear()){layoutResetFailed=true;restored=false;}
        }
        return restored?{value:matches?success:"different"}:{error:"RESET_FAILED"};
      }
      case "layout-probe": return inspectLayout(el,m,false);
      case "visual-preflight": {
        if (layoutResetFailed) return {error:"RESET_FAILED"};
        if (!canProbe()) return {error:"BUSY"};
        if (!el || selection!==m.instance || mode!=="edit" ||
            !layoutIntent("assess_layout_change",m.layout))
          return {error:"STALE_TARGET"};
        // Private request from the local host. The source proof is sampled
        // in the same guest task as the layout probe, not provided by MCP.
        const first=request({...m,action:"visual",property:m.layout.property});
        if(first.error) return first;
        const snapshot=layoutFingerprint(el,identify);
        const typed=appearance.isTyped(m.layout.property),visualStamp=typed?appearanceStamp(el,m.layout.property):null;
        if(!snapshot||(typed&&!visualStamp)) return {error:"UNVERIFIED"};
        const modules=Array.from(previewDriver.modules()??[]);
        if(!modules.length||modules.length>512) return {error:"UNVERIFIED"};
        const dependencies=modules.map(([file,entry])=>{
          if(entry.css&&!entry.nextCss&&(!entry.style?.isConnected||entry.text!==entry.style.textContent))
            return null;
          return {file,revision:entry.revision};
        });
        if(dependencies.some(d=>!d))return {error:"STALE_REVISION"};
        dependencies.sort((a,b)=>a.file.localeCompare(b.file));
        let controls;
        const result=inspectLayout(el,{...m,tool:"assess_layout_change"},true,(peers,boxes,targetBox)=>{
          controls={targetBox,route:route(),index:[...el.parentElement.children].indexOf(el),
            peers:peers.map((n,i)=>peerControl(n,boxes[i],modules))};
        });
        if(result.error)return result;
        if(layoutFingerprint(el,identify)!==snapshot || (typed&&appearanceStamp(el,m.layout.property)!==visualStamp) || !checkInteraction()){
          layoutResetFailed=true;
          return {error:"RESET_FAILED"};
        }
        return {value:{controls,proof:first.value,report:result.value,snapshot:typed?JSON.stringify([snapshot,visualStamp]):snapshot,dependencies}};
      }
      case "visual": {
        if(layoutResetFailed)return {error:"RESET_FAILED"};
        if(!canProbe())return {error:"BUSY"};
        const node = lookup(selection);
        if (
          !node ||
          m.instance !== selection ||
          mode !== "edit" ||
          !live() ||
          location.href !== locationKey
        )
          return { error: "STALE_TARGET" };
        return visualProof(node, selection, m.property);
      }
      case "mapping": {
        if(!canProbe())return {error:"BUSY"};
        // Mapping traces currently describe native author rules only.
        if(interaction.node)return {error:"UNVERIFIED"};
        const node = lookup(selection);
        if (!node || m.instance !== selection || mode !== "edit")
          return { error: "STALE_TARGET" };
        const epoch = selectionEpoch;
        const valid = () =>
          epoch === selectionEpoch &&
          lookup(selection) === node &&
          location.href === locationKey &&
          live();
        const snapshot = observe(node);
        return mappingEvidence(
          node,
          snapshot,
          identify,
          epoch,
          playback.status(),
          playback.mappingState(),
          m.property,
          valid,
        );
      }
      case "selected":
        return { value: lookup(selection) ? observe(lookup(selection)) : null };
      case "inspect":
        return el ? { value: observe(el) } : { error: "STALE_TARGET" };
      case "select":
        if (mode !== "edit" || (m.instance !== null && !el))
          return { error: "STALE_TARGET" };
        choose(el);
        return { value: null };
      case "highlight":
        if (!el || selection !== m.instance) return { error: "STALE_TARGET" };
        flash = selection;
        clearTimeout(flashTimer);
        force();
        flashTimer = setTimeout(() => {
          flash = null;
          force();
        }, 1200);
        return { value: null };
      default:
        return { error: "INVALID_INPUT" };
    }
  }
  function visualProof(node, instance, property) {
    if(!liveCommandProperties.includes(property))return {error:"INVALID_INPUT"};
    if(liveSpacingProperties.includes(property)&&!spacingMode(node))return {error:"UNSUPPORTED"};
    const gap=gapProperty(property)?layoutGapChildren(node):null;
    if(gapProperty(property)&&!gap)return {error:"UNSUPPORTED"};
    const visual=appearance.isText(property)?literalTextSnapshot(node):appearance.isAppearance(property)?appearanceSnapshot(node,property):null;
    if(appearance.isTyped(property)&&!visual)return {error:"UNSUPPORTED"};
    const view = observe(node),
      status = playback.status();
    if (
      (status && status !== "verified") ||
      (view.context.scenario && !playback.mappingState())
    )
      return { error: "UNVERIFIED" };
    if (
      view.identity === "uncertain" ||
      view.animated.length ||
      view.confidence === "unstable" ||
      !node.parentElement ||
      node.closest(
        "input,textarea,select,[contenteditable],[data-quil-private]",
      )
    )
      return { error: "AMBIGUOUS_SOURCE" };
    const modules = Array.from(previewDriver.modules() ?? []);
    const ref = (el) => {
      const key = site(el);
      if (!key) return null;
      const hits = modules.filter(([, mod]) => mod.sites?.includes(key));
      if (hits.length !== 1) return null;
      return { site: key, file: hits[0][0], revision: hits[0][1].revision };
    };
    const parent = ref(node.parentElement);
    // Uninstrumented children need a single application-owned call and
    // either a verified CSS Module or a supported library adapter.
    const external = view.externalCandidate && !!parent;
    const target = external ? parent : ref(node);
    if (!target) return { error: "UNMAPPED" };
    const count = (s) =>
      document.querySelectorAll('[data-quil-site="' + s + '"]').length;
    const siblings = external
      ? [node]
      : [...node.parentElement.children].filter(
          (n) => site(n) === target.site,
        );
    const pageMeasured = ["width","height","padding","border-radius"].includes(property) &&
      !external && parent && count(parent.site) === 1 && siblings.length > 1 &&
      siblings.length <= 64 && count(target.site) === siblings.length ?
      siblings.map(n => {
        if (n.localName !== node.localName || !n.getClientRects().length || !layoutStable(n) ||
          identity.confidence(n) === "uncertain") return null;
        const value = layoutPx(layoutMeasured(getComputedStyle(n), property));
        return Number.isSafeInteger(value) && value >= 0 && value <= 10000 ? value : null;
      }) : null;
    return {
      value: {
        property,
        ...(pageMeasured && pageMeasured.every(n => n !== null) ? {pageValues:pageMeasured} : {}),
        ...(liveSpacingProperties.includes(property)?{spacingMode:"horizontal-ltr"}:{}),
        ...(gap?{gapOwner:{kind:gap.kind,children:gap.children.length}}:{}),
        compiled: property === "width" ? compiledWidth(node) : null,
        styles: appearance.isText(property)?{sheet:null,inline:false,conflict:false}:visualStyles(node, property, modules),
        external,
        instance,
        target,
        parent,
        parentCount: parent ? count(parent.site) : 0,
        tag: node.localName,
        count: count(target.site),
        siblings: siblings.length,
        index: siblings.indexOf(node),
        current: visual?visual.value:liveSpacingProperties.includes(property)?layoutMeasured(getComputedStyle(node),property):getComputedStyle(node).getPropertyValue(property),
        specified:appearance.isText(property)?null:layoutSpecified(node,property),
        viewport: innerWidth,
        viewportHeight: innerHeight,
        activeStates:view.states.filter(s=>interactionKinds.includes(s)),
        interactionPreview:currentInteraction(node,true),
        routeInstance,
        layout,
        state,
        epoch: selectionEpoch,
        activation: playback.mappingState(),
      },
    };
  }
  function restoreHistory(item, intent) {
    const uuid = (value) => typeof value === "string" &&
      /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
    const exact = (value, keys) => value && typeof value === "object" &&
      !Array.isArray(value) && Object.keys(value).sort().join() === keys;
    const ref = (value) => exact(value, "file,revision,site") &&
      uuid(value.file) && uuid(value.site) &&
      typeof value.revision === "string" && /^[a-f0-9]{64}$/.test(value.revision);
    const integer = (value, min) => Number.isSafeInteger(value) && value >= min;
    const property = item.property ?? "padding";
    // Legacy padding targets omit the property; M07b records name it.
    const keys = item.property === undefined
      ? "command,count,external,index,parent,parentCount,siblings,tag,target,value"
      : "command,count,external,index,parent,parentCount,property,siblings,tag,target,value";
    if (!exact(item, keys) ||
        !uuid(item.command) || !ref(item.target) || (item.parent !== null && !ref(item.parent)) ||
        typeof item.external !== "boolean" || typeof item.tag !== "string" ||
        !/^[a-zA-Z][\w-]{0,63}$/.test(item.tag) ||
        !integer(item.index, 0) || !integer(item.siblings, 1) || item.index >= item.siblings ||
        !integer(item.count, 1) || !integer(item.parentCount, 0) ||
        !appearance.validCommandValue(property,item.value) || !integer(intent, 0) ||
        !liveCommandProperties.includes(property))
      return { error: "INVALID_INPUT" };
    // A direct guest deselection can precede its selection packet reaching
    // the parent. Never restore over intent the parent has not observed.
    if (intent !== selectionIntent) return { error: "STALE_TARGET" };
    if (layoutResetFailed) return { error: "RESET_FAILED" };
    if (!canProbe()) return { error: "BUSY" };
    if (interaction.node || interaction.blocked || playback.status() || context().scenario)
      return { error: "UNSUPPORTED" };
    // The caller may restore an absent selection, never replace a user's
    // newer selection made while this history request was in flight.
    if (lookup(selection)) return { error: "STALE_TARGET" };
    const modules = mountedModules();
    const mounted = (value) => modules.filter(([file, entry]) =>
      file === value.file && entry.revision === value.revision && entry.sites?.includes(value.site)).length === 1;
    if (!mounted(item.target) || (item.parent && !mounted(item.parent)))
      return { error: "STALE_REVISION" };
    const nodes = (key) => Array.from(document.querySelectorAll('[data-quil-site="' + key + '"]'));
    const targets = nodes(item.target.site);
    if (targets.length !== item.count) return { error: "STALE_TARGET" };
    const parents = item.parent ? nodes(item.parent.site) : [];
    if (parents.length !== item.parentCount) return { error: "STALE_TARGET" };
    let anchor;
    if (targets.length === 1) anchor = targets[0];
    else {
      // Repeated sites are recoverable only inside a unique proven parent.
      // A document-wide ordinal or an arbitrary first match is not identity.
      if (item.external || !item.parent || parents.length !== 1)
        return { error: "UNSUPPORTED" };
      const siblings = targets.filter((node) => node.parentElement === parents[0]);
      if (siblings.length !== item.siblings) return { error: "STALE_TARGET" };
      anchor = siblings[item.index];
    }
    const node = item.external
      ? anchor?.childElementCount === 1 && anchor.firstElementChild
      : anchor;
    if (!node?.isConnected || !node.getClientRects().length ||
        getComputedStyle(node).visibility === "hidden" || node.localName !== item.tag ||
        ![("exact"), ("derived")].includes(observe(node).confidence))
      return { error: "STALE_TARGET" };
    const proof = visualProof(node, identify(node), property);
    if (proof.error) return proof;
    const sameRef = (a, b) => a === null || b === null ? a === b :
      a.file === b.file && a.revision === b.revision && a.site === b.site;
    const value = proof.value;
    if (!sameRef(value.target, item.target) || !sameRef(value.parent, item.parent) ||
        value.index !== item.index || value.siblings !== item.siblings ||
        value.count !== item.count || value.parentCount !== item.parentCount ||
        value.external !== item.external || value.tag !== item.tag ||
        value.current !== appearance.commandCurrent(property,item.value) || value.activation || value.interactionPreview)
      return { error: "STALE_TARGET" };
    const shields = Array.from(document.querySelectorAll("iframe"));
    if (shields.length > 64) return { error: "UNSUPPORTED" };
    // All candidate checks precede this editor-only selection change. The
    // returned proof is freshly sampled after the normal selection epoch.
    mode = "edit";
    opaque = shields;
    choose(node, false);
    return visualProof(node, selection, property);
  }
  // Internal browser-only baseline for the managed command preview. Its
  // semantic stamp excludes the observation counters changed by our own
  // preview, while retaining selection, source, native state and scenario.
  function commandSnapshot(instance, property = "padding") {
    if (!liveCommandProperties.includes(property))
      return { error: "INVALID_INPUT" };
    if (layoutResetFailed) return { error: "RESET_FAILED" };
    if (!active || !live() || mode !== "edit" || selection !== instance ||
        location.href !== locationKey) return { error: "STALE_TARGET" };
    if (!checkInteraction()) return { error: "STALE_TARGET" };
    // M06 starts with base padding. Do not reset a user's pinned state to
    // manufacture a base-state edit.
    if (interaction.node) return { error: "UNSUPPORTED" };
    const node = lookup(instance);
    if (!node || !node.parentElement) return { error: "STALE_TARGET" };
    const view = observe(node, true);
    if (view.identity === "uncertain" || !["exact", "derived"].includes(view.confidence) ||
        view.animated.length || (playback.status() && playback.status() !== "verified"))
      return { error: "UNVERIFIED" };
    const modules = mountedModules();
    if (!modules.length || modules.length > 512) return { error: "UNSUPPORTED" };
    const dependencies = [];
    for (const [file, entry] of modules) {
      if (typeof file !== "string" || !/^[a-f0-9]{64}$/.test(entry?.revision ?? ""))
        return { error: "UNVERIFIED" };
      if (entry.css && !entry.nextCss && (!entry.style?.isConnected || entry.text !== entry.style.textContent))
        return { error: "STALE_REVISION" };
      dependencies.push([file, entry.revision]);
    }
    dependencies.sort((a, b) => a[0].localeCompare(b[0]));
    const fingerprint = layoutFingerprint(node, identify);
    const family = layoutFamily(node.parentElement);
    if (!fingerprint || !family || family.some((element) => !layoutStable(element)))
      return { error: "UNVERIFIED" };
    if(liveSpacingProperties.includes(property)&&!spacingMode(node))return {error:"UNSUPPORTED"};
    const gap=gapProperty(property)?layoutGapChildren(node):null;
    if(gapProperty(property)&&!gap)return {error:"UNSUPPORTED"};
    const visual=appearance.isText(property)?literalTextSnapshot(node):appearance.isAppearance(property)?appearanceSnapshot(node,property):null;
    if(appearance.isTyped(property)&&!visual)return {error:"UNSUPPORTED"};
    const value = visual?visual.value:mountedCommandValue(node,property);
    return { value: {
      gap,
      visual,
      visualFamily:visual?family.map(layoutRect):null,
      node,
      family,
      value,
      source: JSON.stringify(dependencies),
      context: JSON.stringify([
        selectionEpoch, routeInstance, location.href, innerWidth, innerHeight,
        view.states, view.context.scenario, playback.mappingState(),
      ]),
      appearance: JSON.stringify([fingerprint, view.computed, view.confidence, view.identity,visual?[visual.value,visual.geometry,visual.rect]:null]),
    } };
  }
  return {
    request,
    transporting:()=>!!transport?.active(),
    commandSnapshot,
    commandProof(instance, property = "padding") {
      if (!liveCommandProperties.includes(property))
        return { error: "INVALID_INPUT" };
      return request({ action: "visual", instance, property, routeInstance });
    },
    blockPreview() { layoutResetFailed = true; },
    rollback() {
      scenes?.clear();
      invalidatePreview();
      // A rebuild can replace a declaration without changing a single pixel.
      clearInteraction();
      selectionEpoch++;
      state++;
      return playback.reset();
    },
    lookup,
    navigation,
    context,
    reset,
    force,
    schedule,
    start() {
      reset();
      active = true;
      force();
    },
    stop() {
      reset();
      active = false;
    },
  };
}

function motionOf(el) {
  const props = new Set();
  for (let p = el; p; p = p.parentElement) {
    for (const animation of p.getAnimations()) {
      if (animation.playState !== "running" && !animation.pending) continue;
      if (p !== el) {
        props.add("ancestor");
        continue;
      }
      const frames = animation.effect?.getKeyframes?.() ?? [];
      for (const frame of frames)
        for (const key of Object.keys(frame)) {
          if (
            !["offset", "computedOffset", "easing", "composite"].includes(key)
          )
            props.add(key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()));
        }
      if (!props.size) props.add("unknown");
    }
  }
  return [...props].slice(0, 64);
}
