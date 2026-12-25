// One bounded browser-only draft. Source authority remains with the host;
// finish captures proof only after the owned stylesheet or text is restored.
function createCommandPreview(inspection, live) {
  let current = null,
    blocked = false,
    queued = false;
  const known = new Set(),
    retired = new Map();
  const uuid = (value) =>
    typeof value === "string" &&
    /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
  const fail = (error) => ({ error });
  const same = (a, b) =>
    a.length === b.length && a.every((item, i) => item === b[i]);
  const observer = new MutationObserver((records) => {
    if (current && externalChange(current,records)) invalidate("STALE_TARGET");
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeOldValue: true,
    characterData: true,
    characterDataOldValue: true,
  });
  const size = new ResizeObserver(scheduleCheck);
  for (const event of [
    "resize",
    "scroll",
    "focusin",
    "focusout",
    "input",
    "change",
    "toggle",
    "pointerover",
    "pointerout",
    "pointerdown",
    "pointerup",
    "animationstart",
    "transitionrun",
  ])
    addEventListener(event, scheduleCheck, true);

  function changed(records) {
    if (records.length > 256) return true;
    return records.some((record) => {
      if (record.type === "attributes")
        return (
          record.oldValue !== record.target.getAttribute(record.attributeName)
        );
      if (record.type === "characterData")
        return record.oldValue !== record.target.data;
      return !!(record.addedNodes.length || record.removedNodes.length);
    });
  }
  function externalChange(record,records){
    if(record?.text&&records.some(r=>r.type==="characterData"&&r.target===record.text.node)){
      record.text.conflicted=true;
      return true;
    }
    return changed(records);
  }
  function scheduleCheck() {
    if (!current || queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      check();
    });
  }
  function sheetMatches(record) {
    try {
      const sheet = record.sheet;
      return (
        !!sheet &&
        !sheet.disabled &&
        !sheet.media.mediaText &&
        sheet.cssRules.length === 1 &&
        sheet.cssRules[0] instanceof CSSStyleRule &&
        sheet.cssRules[0].cssText === record.ownedText
      );
    } catch {
      return false;
    }
  }
  function ownsSheet(sheet) {
    return !!current && current.sheet === sheet && sheetMatches(current);
  }
  function styles(record) {
    const regular = Array.from(document.styleSheets);
    const allAdopted = Array.from(document.adoptedStyleSheets);
    if (
      record?.sheet &&
      (!sheetMatches(record) ||
        allAdopted.filter((sheet) => sheet === record.sheet).length !== 1)
    )
      throw Error("STALE_TARGET");
    const adopted = allAdopted.filter((sheet) => sheet !== record?.sheet);
    const sheets = [...regular, ...adopted];
    if (sheets.length > 128) throw Error("UNSUPPORTED");
    let count = 0,
      bytes = 0;
    const content = sheets.map((sheet) => {
      const rules = Array.from(sheet.cssRules, (rule) => {
        const text = rule.cssText;
        if (
          ++count > 2048 ||
          (bytes += text.length) > 500000 ||
          rule instanceof CSSImportRule
        )
          throw Error("UNSUPPORTED");
        return text;
      });
      return [sheet.disabled, sheet.media.mediaText, rules];
    });
    return { regular, adopted, content: JSON.stringify(content) };
  }
  function sameStyles(a, b) {
    return (
      same(a.regular, b.regular) &&
      same(a.adopted, b.adopted) &&
      a.content === b.content
    );
  }
  function capture(instance, record) {
    if (!live()) return fail("STALE_TARGET");
    try {
      const snapshot = inspection.commandSnapshot(instance, record.property);
      if (snapshot.error) return snapshot;
      return { value: { ...snapshot.value, styles: styles(record) } };
    } catch (error) {
      return fail(
        ["UNSUPPORTED", "STALE_TARGET"].includes(error.message)
          ? error.message
          : "UNVERIFIED",
      );
    }
  }
  function drift(record, snapshot, appearance) {
    if (
      snapshot.node !== record.base.node ||
      snapshot.context !== record.base.context ||
      (record.text&&snapshot.visual?.textNode!==record.text.node)
    )
      return "STALE_TARGET";
    if (snapshot.source !== record.base.source) return "STALE_REVISION";
    if (
      !sameStyles(snapshot.styles, record.base.styles) ||
      snapshot.appearance !== appearance
    )
      return "STALE_TARGET";
    return null;
  }
  function validate(record) {
    if (externalChange(record,observer.takeRecords())) return fail("STALE_TARGET");
    const snapshot = capture(record.instance, record);
    if (snapshot.error) return snapshot;
    const error = drift(record, snapshot.value, record.expected.appearance);
    return error ? fail(error) : snapshot;
  }
  function remove(record) {
    if(record.text)return restoreText(record);
    if (!record.sheet) return true;
    try {
      const before = Array.from(document.adoptedStyleSheets);
      const remaining = before.filter((sheet) => sheet !== record.sheet);
      // Keep every external stylesheet, including externally changed order.
      if (remaining.length !== before.length)
        document.adoptedStyleSheets = remaining;
      const after = Array.from(document.adoptedStyleSheets);
      if (!same(after, remaining) || after.includes(record.sheet)) return false;
      record.sheet = null;
      return true;
    } catch {
      return false;
    }
  }
  function ownTextRecord(records,node,previous){
    return records.length===1&&records[0].type==="characterData"&&records[0].target===node&&records[0].oldValue===previous;
  }
  function updateText(record,next){
    const t=record.text;
    if(!t||!t.node.isConnected||t.node.parentNode!==record.base.node||record.base.node.childNodes.length!==1||
      t.node.data!==t.applied||!appearance.validText(next)||externalChange(record,observer.takeRecords()))throw Error("STALE_TARGET");
    if(next===t.applied)return;
    const old=t.applied;
    try{t.node.data=next;}
    finally{if(t.node.data===next)t.applied=next;}
    const evidence=observer.takeRecords();
    if(t.node.data!==next||t.node.parentNode!==record.base.node||!ownTextRecord(evidence,t.node,old)){
      t.conflicted=true;throw Error("STALE_TARGET");
    }
  }
  function restoreText(record){
    try{
      const t=record.text,before=observer.takeRecords(),actual=t.node.data;
      if(before.some(r=>r.type==="characterData"&&r.target===t.node))t.conflicted=true;
      if(actual===t.original){t.applied=t.original;return true;}
      // Compare-and-restore: an app-authored replacement wins. Never
      // overwrite a new value, moved text or a substituted node.
      if(t.conflicted||actual!==t.applied||t.node.isConnected&&t.node.parentNode!==record.base.node)return false;
      t.node.data=t.original;
      const records=observer.takeRecords();
      // Detached trees are not observed; only the original node may be
      // restored there. A connected write needs our exact mutation record.
      const witnessed=t.node.isConnected?ownTextRecord(records,t.node,actual):records.length===0;
      if(before.length||!witnessed||t.node.data!==t.original)return false;
      t.applied=t.original;
      return true;
    }catch{return false;}
  }
  function close(record, error = "STALE_TARGET") {
    if (current === record) current = null;
    size.disconnect();
    const clean = remove(record);
    retired.set(record.command, {
      clean,
      error: clean ? error : "RESET_FAILED",
      recovery: clean ? null : record,
    });
    if (!clean) {
      blocked = true;
      inspection.blockPreview();
    }
    inspection.schedule();
    return clean;
  }
  function invalidate(error = "STALE_TARGET") {
    if (current) return close(current, error);
    return !blocked;
  }
  function check() {
    if (!current) return !blocked;
    const result = validate(current);
    return result.error ? invalidate(result.error) : true;
  }
  function validPayload(payload) {
    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload) ||
      !uuid(payload.command)
    )
      return false;
    const keys = {
      begin: payload.property === undefined ? "action,command,instance" : "action,command,instance,property",
      update: "action,command,sequence,value",
      finish: "action,command,sequence",
      cancel: "action,command",
    };
    if (Object.keys(payload).sort().join() !== keys[payload.action])
      return false;
    if (payload.action === "begin")
      return (
        uuid(payload.instance) &&
        liveCommandProperties.includes(
          payload.property ?? "padding",
        )
      );
    if (payload.action === "cancel") return true;
    if (
      !Number.isSafeInteger(payload.sequence) ||
      payload.sequence < (payload.action === "update" ? 1 : 0)
    )
      return false;
    return (
      payload.action !== "update" ||
      (appearance.anyTyped(payload.value)||appearance.validCommandValue("padding",payload.value))
    );
  }
  function reserve(command) {
    if (known.has(command)) return false;
    // Never evict a tombstone and thereby revive an old command.
    if (known.size >= 4096) return false;
    known.add(command);
    return true;
  }
  function begin(payload) {
    if (current)
      return fail(
        current.command === payload.command ? "STALE_TARGET" : "BUSY",
      );
    if (!reserve(payload.command))
      return fail(known.has(payload.command) ? "STALE_TARGET" : "BUSY");
    retired.set(payload.command, { clean: true, error: "STALE_TARGET" });
    observer.takeRecords();
    const property = payload.property ?? "padding";
    const result = capture(payload.instance, { property });
    if (result.error) return result;
    const base = result.value,
      node = base.node;
    if (
      !(node instanceof HTMLElement) ||
      node.localName.includes("-") ||
      node.hasAttribute("is") ||
      node.closest(
        "input,textarea,select,[contenteditable],[data-quil-private]",
      ) ||
      !appearance.validCommandValue(property,base.value)
    )
      return fail("UNSUPPORTED");
    const selector = layoutSelector(node);
    if (!selector) return fail("UNSUPPORTED");
    const proof = inspection.commandProof(payload.instance, property);
    if (proof.error) return proof;
    if (proof.value.activation || proof.value.interactionPreview)
      return fail("UNSUPPORTED");
    const text=appearance.isText(property)?base.visual:null;
    if(appearance.isText(property)&&(!text||text.textNode.parentNode!==node||text.value!==base.value))return fail("UNVERIFIED");
    current = {
      command: payload.command,
      instance: payload.instance,
      property,
      base,
      expected: base,
      selector,
      sequence: 0,
      value: base.value,
      sheet: null,
      ownedText: "",
      text:text?{node:text.textNode,original:text.value,applied:text.value,conflicted:false}:null,
    };
    retired.delete(payload.command);
    for (const element of base.family) size.observe(element);
    return {
      value: {
        action: "begin",
        command: payload.command,
        instance: payload.instance,
        ...(payload.property === undefined ? {} : {property}),
        value: base.value,
        proof: proof.value,
      },
    };
  }
  function update(record, payload) {
    if(!appearance.validCommandValue(record.property,payload.value))return fail("INVALID_INPUT");
    const valid = validate(record);
    if (valid.error) {
      const clean = close(record, valid.error);
      return fail(clean ? valid.error : "RESET_FAILED");
    }
    if (
      payload.sequence < record.sequence ||
      (payload.sequence === record.sequence && payload.value !== record.value)
    )
      return fail("STALE_TARGET");
    if (payload.sequence !== record.sequence) {
      try {
        if(record.text)updateText(record,payload.value);
        else {
        const sheet = record.sheet ?? new CSSStyleSheet();
        record.sheet = sheet;
        sheet.replaceSync(
          record.selector +
            "{" +
            record.property +
            ":" +
            appearance.commandCss(record.property,payload.value) +
            " !important;}",
        );
        record.ownedText = sheet.cssRules[0].cssText;
        if (!document.adoptedStyleSheets.includes(sheet))
          document.adoptedStyleSheets = [...record.base.styles.adopted, sheet];
        }
        const applied = capture(record.instance, record);
        if (applied.error) throw Error(record.text&&applied.error==="UNSUPPORTED"?"UNSAFE_LAYOUT":applied.error);
        if (
          applied.value.node !== record.base.node ||
          applied.value.context !== record.base.context ||
          applied.value.source !== record.base.source ||
          !sameStyles(applied.value.styles, record.base.styles)
        )
          throw Error("STALE_TARGET");
        if (applied.value.value !== payload.value) throw Error("UNSAFE_LAYOUT");
        if(record.text){
          const before=record.base.visual,after=applied.value.visual;
          if(!after||after.textNode!==record.text.node||!appearanceFamilySafe(record.property,record.base.visualFamily,applied.value.visualFamily)||
            after.rect[4]-after.rect[6]>Math.max(0,before.rect[4]-before.rect[6])+1||after.rect[5]-after.rect[7]>Math.max(0,before.rect[5]-before.rect[7])+1)throw Error("UNSAFE_LAYOUT");
        }
        if(appearance.isAppearance(record.property)){
          const a=record.base.visual,b=applied.value.visual,impact=appearanceImpact(record.property,a,b);
          if(!impact||!appearanceFamilySafe(record.property,record.base.visualFamily,applied.value.visualFamily)||alignmentAppearance(record.property)&&payload.value!==record.base.value&&!impact.moved||
            b.rect[4]-b.rect[6]>Math.max(0,a.rect[4]-a.rect[6])+1||b.rect[5]-b.rect[7]>Math.max(0,a.rect[5]-a.rect[7])+1)throw Error("UNSAFE_LAYOUT");
        }
        if(gapProperty(record.property)){
          const impact=gapGeometry(record.base.gap,applied.value.gap);
          if(!impact||impact.resized||(payload.value!==record.base.value&&!impact.moved))throw Error("UNSAFE_LAYOUT");
        }
        record.sequence = payload.sequence;
        record.value = payload.value;
        record.expected = applied.value;
        inspection.schedule();
      } catch (error) {
        const code = [
          "STALE_TARGET",
          "STALE_REVISION",
          "UNSAFE_LAYOUT",
          "UNSUPPORTED",
        ].includes(error.message)
          ? error.message
          : "UNVERIFIED";
        const clean = close(record, code);
        return fail(clean ? code : "RESET_FAILED");
      }
    }
    return {
      value: {
        action: "update",
        command: record.command,
        instance: record.instance,
        sequence: record.sequence,
        value: record.value,
      },
    };
  }
  function finish(record, payload) {
    if (payload.sequence !== record.sequence) return fail("STALE_TARGET");
    const valid = validate(record);
    const clean = close(record, valid.error ?? "STALE_TARGET");
    if (!clean) return fail("RESET_FAILED");
    if (valid.error) return valid;
    const restored = capture(record.instance, record);
    if (restored.error) return restored;
    const error = drift(record, restored.value, record.base.appearance);
    if (error) return fail(error);
    // The host must use this exact post-restore proof for fresh M05 checks.
    // It must not replace it with evidence from a later, different state.
    const proof = inspection.commandProof(record.instance, record.property);
    if (proof.error) return proof;
    return {
      value: {
        action: "finish",
        command: record.command,
        instance: record.instance,
        sequence: record.sequence,
        value: record.value,
        proof: proof.value,
      },
    };
  }
  function cancel(command) {
    if (current?.command === command) {
      if (!close(current)) return fail("RESET_FAILED");
    } else if (retired.get(command)?.clean === false) {
      const saved = retired.get(command);
      if (!saved.recovery || !remove(saved.recovery))
        return fail("RESET_FAILED");
      // Recover the visual override, but keep editing blocked after an
      // unverified restoration. Only a fresh document resets that boundary.
      saved.clean = true;
      saved.recovery = null;
    } else if (!known.has(command)) {
      if (!reserve(command)) return fail("BUSY");
      retired.set(command, { clean: true, error: "STALE_TARGET" });
    }
    return { value: { action: "cancel", command } };
  }
  function request(payload) {
    if (!validPayload(payload)) return fail("INVALID_INPUT");
    try {
      if (payload.action === "cancel") return cancel(payload.command);
      if (blocked) return fail("RESET_FAILED");
      if (payload.action === "begin") return begin(payload);
      if (!current || current.command !== payload.command)
        return fail(retired.get(payload.command)?.error ?? "STALE_TARGET");
      return payload.action === "update"
        ? update(current, payload)
        : finish(current, payload);
    } catch {
      return fail(invalidate("UNVERIFIED") ? "UNVERIFIED" : "RESET_FAILED");
    }
  }
  return {
    request,
    invalidate,
    check,
    ownsSheet,
    get busy() {
      return !!current;
    },
    get blocked() {
      return blocked;
    },
  };
}
