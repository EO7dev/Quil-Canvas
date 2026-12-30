import type { connectFrame } from "../engine/runtime/frame";
import { appearance } from "../engine/commands/appearance.mjs";
import { useEffect, useRef, useState } from "react";
import { selectionIntentChanged, type SelectionIntent } from "../engine/inspection/live";
import type {
  EditScope,
  LiveCommandRequest,
  LiveCommandResult,
  SessionId,
  StudioRuntime,
  CommandProperty,
  CommandValue,
} from "../../contracts/Quil-Engine-Contract";

type Available = Extract<LiveCommandResult, { state: "available" }>;
type History = { undo: number; redo: number; undoProperty?: CommandProperty; redoProperty?: CommandProperty };
type Pending = "capabilities" | "begin" | "commit" | "cancel" | "undo" | "redo" | "status" | "verifyAgain";
const saved = (r?: LiveCommandResult) =>
  r?.state === "verified" || r?.state === "saved-unverified";
const restorationPending = (r?: LiveCommandResult) =>
  r?.state === "rejected" && r.error.code === "RESET_FAILED";
const historyRecovery = (r?: LiveCommandResult) =>
  r?.state === "saved-unverified" && r.error?.code === "RECOVERY_REQUIRED";
const terminal = (r?: LiveCommandResult) =>
  saved(r) || r?.state === "unchanged" || (r?.state === "rejected" && !restorationPending(r));

const properties:CommandProperty[] = ["width","height","padding","border-radius","padding-top","padding-right","padding-bottom","padding-left","padding-inline","padding-block","gap","row-gap","column-gap",...appearance.commandProperties as CommandProperty[]];
const labels: Record<CommandProperty, string> = {
  text:"Text",
  "text-align":"Text alignment","justify-self":"Horizontal alignment","align-self":"Vertical alignment","align-items":"Align items","justify-content":"Justify content",
  "font-family":"Font family","font-size":"Font size","font-weight":"Font weight","font-style":"Font style","line-height":"Line height","letter-spacing":"Letter spacing",
  color:"Text color","background-color":"Background color","border-color":"Border color","border-width":"Border width","border-style":"Border style",opacity:"Opacity",
  width: "Width",
  height: "Height",
  padding: "Padding",
  "border-radius": "Radius",
  "padding-top":"Top padding","padding-right":"Right padding","padding-bottom":"Bottom padding","padding-left":"Left padding",
  "padding-inline":"Horizontal padding","padding-block":"Vertical padding",gap:"Gap","row-gap":"Row gap","column-gap":"Column gap",
};
const lower: Record<CommandProperty, string> = {
  text:"text",
  "text-align":"text alignment","justify-self":"horizontal alignment","align-self":"vertical alignment","align-items":"align items","justify-content":"justify content",
  "font-family":"font family","font-size":"font size","font-weight":"font weight","font-style":"font style","line-height":"line height","letter-spacing":"letter spacing",
  color:"text color","background-color":"background color","border-color":"border color","border-width":"border width","border-style":"border style",opacity:"opacity",
  width: "width",
  height: "height",
  padding: "padding",
  "border-radius": "radius",
  "padding-top":"top padding","padding-right":"right padding","padding-bottom":"bottom padding","padding-left":"left padding",
  "padding-inline":"horizontal padding","padding-block":"vertical padding",gap:"gap","row-gap":"row gap","column-gap":"column gap",
};
export const sizingName=(p:CommandProperty)=>lower[p];
export const sizingLabel=(p:CommandProperty)=>labels[p];

/** Owns the command outside the keyed inspector. A lost response is recovered
 * by ID; it is never converted into a new write or an optimistic success. */
export function useLivePadding({ api, session, identity, instance, onSaved, previewLink }: {
  previewLink?: () => ReturnType<typeof connectFrame> | null;
  api: StudioRuntime;
  session: SessionId;
  identity: string;
  instance: string | null;
  onSaved: () => void;
}) {
  const [result, show] = useState<LiveCommandResult>();
  const [history, showHistory] = useState<History>({ undo: 0, redo: 0 });
  // Only controls that render the draft subscribe to pointer and input
  // changes. Keep the workspace, route tree and other iframes off this path.
  const [draftStore] = useState(() => {
    const listeners = new Set<() => void>();
    let text = "";
    return {
      read: () => text,
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
      },
      set(next: string) {
        if (text === next) return;
        text = next;
        listeners.forEach(listener => listener());
      }
    };
  });
  const [error, showError] = useState("");
  const [pending, showPending] = useState<Pending>();
  const [uncertain, showUncertain] = useState(false);
  const [draining, showDraining] = useState(false);
  const [operation, showOperation] = useState<"edit" | "undo" | "redo">("edit");
  const mounted = useRef(true), latest = useRef<LiveCommandResult | undefined>(undefined);
  const command = useRef<string | undefined>(undefined), owner = useRef<string | undefined>(undefined);
  const ownerIdentity = useRef<string | undefined>(undefined), identityNow = useRef(identity);
  const instanceNow = useRef(instance), savedCallback = useRef(onSaved);
  const draftNow = useRef(""), nextSequence = useRef(0), acknowledged = useRef(0);
  const acknowledgedValue = useRef<CommandValue>(0);
  const acknowledgedCommand = useRef<string | undefined>(undefined);
  const queued = useRef<{ sequence: number; value: CommandValue } | undefined>(undefined);
  const pumping = useRef<Promise<void> | undefined>(undefined), finishing = useRef<Promise<void> | undefined>(undefined);
  const cancelling = useRef<Promise<void> | undefined>(undefined), recovering = useRef<Promise<void> | undefined>(undefined);
  const cancelRequested = useRef(false), commitSent = useRef(false);
  const uncertainNow = useRef(false), pendingNow = useRef<Pending | undefined>(undefined);
  const epoch = useRef(0);
  const notifiedReceipts = useRef(new Set<string>());
  // This authority is local to the mounted preview. A recovered journal
  // receipt cannot grant permission to select an element in a new view.
  const intentEpoch = useRef(0), ownSaveContinuity = useRef(false);
  const issuedWrite = useRef<{ command: string; intent: "edit" | "undo" | "redo"; epoch: number; session: SessionId } | undefined>(undefined);
  const historyRequest = useRef<{ command: string; epoch: number; session: SessionId; allowed: boolean; restoring: boolean } | undefined>(undefined);
  const selectedInstance = useRef(instance), sessionNow = useRef(session);
  const guestIntent = useRef<SelectionIntent | undefined>(undefined);
  const property = useRef<CommandProperty>("padding");
  const expectedProperty = useRef<CommandProperty | undefined>(undefined);
  const inputValue=(text:string):CommandValue|null=>appearance.input(property.current,text);
  const valid=(text:string)=>inputValue(text)!==null;
  identityNow.current = identity;
  instanceNow.current = instance;
  sessionNow.current = session;
  savedCallback.current = onSaved;

  function invalidateHistoryTarget() {
    ++intentEpoch.current;
    ownSaveContinuity.current = false;
    issuedWrite.current = undefined;
    historyRequest.current = undefined;
  }
  function canRestoreHistory(id: string) {
    const request = historyRequest.current;
    const allowed = !!request && mounted.current && request.allowed &&
      request.command === id && command.current === id &&
      request.epoch === intentEpoch.current && request.session === sessionNow.current &&
      !terminal(latest.current);
    if (allowed) request.restoring = true;
    return allowed;
  }
  function observeSelection(next: string | null, mode: "edit" | "interact", lost: boolean, intent?: SelectionIntent) {
    const previous = selectedInstance.current;
    selectedInstance.current = next;
    if (intent) {
      const changed = selectionIntentChanged(guestIntent.current, intent, next);
      guestIntent.current = intent;
      // HMR may republish an unchanged intent; even a same-element explicit
      // click must revoke continuity, including during history restoration.
      if (changed) invalidateHistoryTarget();
      return;
    }
    // Synthetic empty packets carry no guest intent. Older guests retain
    // conservative identity-based handling and cannot grant history lookup.
    const restoring = historyRequest.current?.restoring &&
      historyRequest.current.command === command.current;
    if (!restoring && ((next !== null && next !== previous) ||
        (previous !== null && next === null && mode === "edit" && !lost)))
      invalidateHistoryTarget();
  }
  function setPending(value?: Pending) {
    pendingNow.current = value;
    if (mounted.current) showPending(value);
  }
  function setUncertain(value: boolean) {
    uncertainNow.current = value;
    if (mounted.current) showUncertain(value);
  }
  function setDraft(text: string) {
    draftNow.current = text;
    if (mounted.current) draftStore.set(text);
  }
  function message(text: string) {
    if (mounted.current) showError(text);
  }
  function accept(value: LiveCommandResult, expected?: string) {
    if (!mounted.current || (expected && command.current !== expected)) return false;
    if ("command" in value && value.command !== command.current) return false;
    // A delayed update/status response cannot reopen a completed command.
    if (expected && terminal(latest.current) && !terminal(value)) return false;
    if (restorationPending(latest.current) && ["preparing", "editing", "saving", "verifying"].includes(value.state)) return false;
    // Status snapshots may arrive after a newer command phase. Preparation
    // carries no value or instance, and cannot replace an acknowledged draft.
    const phase = latest.current?.state;
    if (value.state === "preparing" && phase && !["available", "preparing"].includes(phase)) return false;
    if (value.state === "editing" && ["saving", "verifying", "uncertain"].includes(phase ?? "")) return false;
    if (value.state === "saving" && ["verifying", "uncertain"].includes(phase ?? "")) return false;
    if (value.state === "editing" || value.state === "saving" || value.state === "verifying") {
      if (acknowledgedCommand.current === value.command) {
        if (value.sequence < acknowledged.current) return false;
        if (value.sequence === acknowledged.current && value.value !== acknowledgedValue.current) {
          lost(value.command, "The preview returned conflicting values for the same update.");
          return false;
        }
      } else {
        acknowledgedCommand.current = value.command;
        acknowledged.current = nextSequence.current = value.sequence;
      }
    }
    const reportedProperty = value.property ?? (value.state === "editing" || value.state === "saving" || value.state === "verifying" || saved(value) ? "padding" : undefined);
    if (expected && expectedProperty.current && reportedProperty && expectedProperty.current !== reportedProperty) {
      lost(expected, "The adjustment response named a different property.");
      return false;
    }
    if((reportedProperty&&!properties.includes(reportedProperty))||("value" in value&&value.value!==undefined&&!appearance.validCommandValue(reportedProperty??expectedProperty.current??"padding",value.value))){
      if(expected)lost(expected,"The adjustment response returned an invalid property value.");
      return false;
    }
    if (reportedProperty) expectedProperty.current = reportedProperty;
    // Recovered and history results belong to the recorded property, not the
    // inspector selection that happened to be visible before recovery.
    if (value.property) property.current = value.property;
    else if (value.state === "editing" || value.state === "saving" || value.state === "verifying" || saved(value)) property.current = "padding";
    latest.current = value;
    show(value);
    showHistory(value.history);
    setUncertain(value.state === "uncertain");
    if (value.state === "preparing") showOperation(value.intent);
    if (value.state === "editing" || value.state === "saving" || value.state === "verifying") {
      acknowledged.current = Math.max(acknowledged.current, value.sequence);
      nextSequence.current = Math.max(nextSequence.current, value.sequence);
      acknowledgedValue.current = value.value;
      owner.current = value.instance;
      if (!draftNow.current) setDraft(String(value.value));
    }
    if (value.state === "rejected" || value.state === "uncertain" ||
        (value.state === "saved-unverified" && value.error)) {
      queued.current = undefined;
      message(value.error!.message + " " + value.error!.nextAction);
    } else message("");
    if ((value.state === "verified" || value.state === "saved-unverified") &&
        !notifiedReceipts.current.has(value.receipt.transaction)) {
      notifiedReceipts.current.add(value.receipt.transaction);
      showOperation(value.receipt.intent);
      savedCallback.current();
    }
    if (terminal(value)) {
      const issued = issuedWrite.current;
      if ((value.state === "verified" || value.state === "saved-unverified") &&
          issued?.command === value.command && issued.intent === value.receipt.intent &&
          issued.epoch === intentEpoch.current && issued.session === sessionNow.current)
        ownSaveContinuity.current = true;
      else if (value.state === "rejected") ownSaveContinuity.current = false;
      issuedWrite.current = undefined;
      historyRequest.current = undefined;
    }
    return true;
  }
  async function send(input: LiveCommandRequest) {
    if (!api.command) return null;
    try { return await api.command(session, JSON.stringify(input)); }
    catch { return null; }
  }
  function refusedStart(response: Awaited<ReturnType<typeof send>>) {
    // These explicit refusals occur before a new command is registered. A
    // transport failure still keeps its ID for read-only status recovery.
    if (!response || response.ok || !["BUSY", "STALE_TARGET", "INVALID_INPUT", "ID_REUSED", "PROJECT_INVALID", "SELECT_PROJECT", "OUTSIDE_ROOT"].includes(response.error.code)) return false;
    if (terminal(latest.current)) return true;
    if (restorationPending(latest.current)) return false;
    command.current = undefined;
    issuedWrite.current = undefined;
    historyRequest.current = undefined;
    latest.current = undefined;
    show(undefined);
    cancelRequested.current = commitSent.current = false;
    setUncertain(false);
    message(response.error.message + " " + response.error.nextAction);
    return true;
  }
  function lost(id: string, text: string) {
    if (command.current !== id || terminal(latest.current)) return;
    queued.current = undefined;
    setUncertain(true);
    message(text + " Check status before continuing.");
  }
  async function recover() {
    if (recovering.current) return recovering.current;
    const id = command.current;
    if (!id) return;
    const work = (async () => {
      const response = await send({ action: "status", command: id });
      if (command.current !== id || !mounted.current) return;
      if (!response?.ok) {
        if (!terminal(latest.current)) setUncertain(true);
        message(response && !response.ok
          ? response.error.message + " " + response.error.nextAction
          : "The adjustment status is unavailable. Check status again before continuing.");
        return;
      }
      const accepted = accept(response.value, id);
      if (accepted && response.value.state === "editing" && !pendingNow.current) {
        commitSent.current = false;
        cancelRequested.current = false;
      }
    })();
    recovering.current = work;
    try { await work; } finally { if (recovering.current === work) recovering.current = undefined; }
  }
  async function prepare(target: string, requested: CommandProperty = "padding", instanceOnly = false) {
    if (!properties.includes(requested) || !api.command || pendingNow.current || historyRecovery(latest.current) ||
        (command.current && !terminal(latest.current) && latest.current?.state !== "available")) return;
    const token = ++epoch.current, captured = identityNow.current;
    invalidateHistoryTarget();
    command.current = undefined;
    latest.current = undefined;
    show(undefined);
    cancelRequested.current = commitSent.current = false;
    setUncertain(false);
    setPending("capabilities");
    message("");
    property.current = requested;
    expectedProperty.current = undefined;
    const response = await send({ action: "capabilities", instance: target, property: requested, context: { kind: "base" } });
    if (!mounted.current || epoch.current !== token) return;
    setPending(undefined);
    if (captured !== identityNow.current || target !== instanceNow.current) {
      message("The selection changed. Select the element and start again.");
      return;
    }
    if (!response?.ok || response.value.state !== "available" ||
        ((response.value.property ?? "padding") !== requested || !appearance.validCommandValue(requested,response.value.value))) {
      message(response && !response.ok
        ? response.error.message + " " + response.error.nextAction
        : labels[requested] + " cannot be adjusted safely in this view.");
      return;
    }
    command.current = undefined;
    owner.current = target;
    ownerIdentity.current = captured;
    latest.current = response.value;
    show(response.value);
    showHistory(response.value.history);
    setDraft(String(response.value.value));
    setUncertain(false);
    showOperation("edit");
    if (instanceOnly && response.value.scopes.includes("instance")) await begin("instance");
  }
  async function begin(scope: EditScope, sharedState?: string) {
    const available = latest.current as Available | undefined;
    if (available?.state !== "available" || !available.scopes.includes(scope) || pendingNow.current) return;
    if (ownerIdentity.current !== identityNow.current) {
      message("The selection or view changed. Start the adjustment again.");
      return;
    }
    const id = crypto.randomUUID();
    command.current = id;
    expectedProperty.current = property.current;
    nextSequence.current = acknowledged.current = 0;
    acknowledgedValue.current = available.value;
    acknowledgedCommand.current = id;
    queued.current = undefined;
    cancelRequested.current = commitSent.current = false;
    setPending("begin");
    message("");
    const response = await send({ action: "begin", command: id, capability: available.capability, scope, ...(sharedState ? {sharedState} : {}) });
    if (command.current !== id || !mounted.current) return;
    if (pendingNow.current === "begin") setPending(undefined);
    if (!response?.ok) {
      if (refusedStart(response)) return;
      lost(id, response && !response.ok ? response.error.message : "The preview response was lost.");
      return;
    }
    accept(response.value, id);
    if (ownerIdentity.current !== identityNow.current || cancelRequested.current) await cancel();
  }
  function pump() {
    if (pumping.current) return pumping.current;
    const id = command.current;
    const work = (async () => {
      while (id && command.current === id && queued.current && !cancelRequested.current &&
             !uncertainNow.current && latest.current?.state === "editing") {
        const update = queued.current;
        queued.current = undefined;
        const response = await send({ action: "update", command: id, ...update });
        if (command.current !== id || !mounted.current) return;
        if (!response?.ok) {
          lost(id, response && !response.ok ? response.error.message : "The preview response was lost.");
          return;
        }
        accept(response.value, id);
      }
    })();
    pumping.current = work;
    void work.finally(() => { if (pumping.current === work) pumping.current = undefined; });
    return work;
  }
  const previewFrame = useRef(0);
  const sourceTimer = useRef(0);
  function previewLatest() {
    const update = queued.current, id = command.current;
    if (!id || !update || !mounted.current || finishing.current || cancelRequested.current) return;
    // While an older host update is in flight the existing pump owns ordering.
    // Only the original guest with a validated begin can preview locally.
    const link = previewLink?.();
    if (pumping.current || !link || ownerIdentity.current !== identityNow.current ||
        owner.current !== instanceNow.current || typeof update.value !== "number") {
      void pump();
      return;
    }
    // Numeric gestures are temporary. Coalesce the expensive source plan,
    // never the final host acknowledgement. Apply drains the queue immediately.
    clearTimeout(sourceTimer.current);
    sourceTimer.current = window.setTimeout(() => {
      if (id === command.current && queued.current === update) void pump();
    }, 160);
    void link.inspection.commandPreview({action:"update",command:id,...update})
      .then(reply => {
        if (!reply.ok && command.current === id && queued.current === update) void pump();
      }).catch(() => {
        if (command.current === id && queued.current === update) void pump();
      });
  }
  function change(text: string, scrub = false) {
    if (latest.current?.state !== "editing" || uncertainNow.current ||
        pendingNow.current || finishing.current || cancelRequested.current) return;
    setDraft(text);
    const value = inputValue(text);
    if (value===null) return;
    queued.current = { sequence: ++nextSequence.current, value };
    if (!scrub) {
      previewLatest();
      return;
    }
    // Collapse intermediate scrub positions within the same paint. Commit
    // drains the queue directly, even if animation frames are suspended.
    if (!previewFrame.current) previewFrame.current = requestAnimationFrame(() => {
      previewFrame.current = 0;
      previewLatest();
    });
  }
  function nudge(amount: number) {
    if(appearance.isTyped(property.current))return;
    const from = inputValue(draftNow.current)??acknowledgedValue.current;
    if(typeof from==="number")change(String(Math.max(0, Math.min(10000, from + amount))));
  }
  async function commit() {
    if (finishing.current) return finishing.current;
    const id = command.current;
    if (!id || latest.current?.state !== "editing" || !valid(draftNow.current) ||
        pendingNow.current || uncertainNow.current || cancelRequested.current) return;
    const work = (async () => {
      if (mounted.current) showDraining(true);
      // Recovering an acknowledged older draft retains the desired value.
      if (!queued.current && inputValue(draftNow.current) !== acknowledgedValue.current)
        queued.current = { sequence: ++nextSequence.current, value: inputValue(draftNow.current)! };
      await pump();
      if (command.current !== id || cancelRequested.current || uncertainNow.current ||
          latest.current?.state !== "editing" || inputValue(draftNow.current) !== acknowledgedValue.current) return;
      commitSent.current = true;
      issuedWrite.current = { command: id, intent: "edit", epoch: intentEpoch.current, session };
      setPending("commit");
      const response = await send({ action: "commit", command: id, sequence: acknowledged.current });
      if (command.current !== id || !mounted.current) return;
      if (!response?.ok) lost(id, "The save reply was lost. Its outcome is unknown.");
      else accept(response.value, id);
    })();
    finishing.current = work;
    try { await work; } finally {
      if (finishing.current === work) finishing.current = undefined;
      if (mounted.current) showDraining(false);
      if (pendingNow.current === "commit") setPending(undefined);
    }
  }
  async function cancel() {
    if (cancelling.current) return cancelling.current;
    ++epoch.current;
    if (pendingNow.current === "capabilities") {
      setPending(undefined);
      message("");
      return;
    }
    if (!command.current) {
      latest.current = undefined;
      if (mounted.current) show(undefined);
      setPending(undefined);
      message("");
      return;
    }
    const id = command.current;
    // Cancellation cannot promise that a persistence operation was stopped.
    if (!restorationPending(latest.current) && (commitSent.current ||
        ["saving", "verifying", "uncertain"].includes(latest.current?.state ?? "") ||
        (latest.current?.state === "preparing" && latest.current.intent !== "edit"))) {
      await recover();
      return;
    }
    if (terminal(latest.current)) return;
    cancelRequested.current = true;
    queued.current = undefined;
    const work = (async () => {
      if (pumping.current) await pumping.current;
      setPending("cancel");
      const response = await send({ action: "cancel", command: id });
      if (command.current !== id || !mounted.current) return;
      if (!response?.ok) lost(id, "Cancellation could not be confirmed.");
      else accept(response.value, id);
    })();
    cancelling.current = work;
    try { await work; } finally {
      if (cancelling.current === work) cancelling.current = undefined;
      if (pendingNow.current === "cancel") setPending(undefined);
    }
  }
  async function beforeChange() {
    if (pendingNow.current || uncertainNow.current || restorationPending(latest.current) ||
        ["preparing", "editing", "available", "saving", "verifying", "uncertain"].includes(latest.current?.state ?? "")) {
      await cancel();
      return !pendingNow.current && !uncertainNow.current &&
        (!latest.current || terminal(latest.current));
    }
    return true;
  }
  async function applyReviewed(ref: {draft:string;version:string;digest:string}, name:string) {
    if (!api.hybridApply || !api.command || !properties.includes(name as CommandProperty) ||
        pendingNow.current || finishing.current || uncertainNow.current || restorationPending(latest.current) ||
        historyRecovery(latest.current) || (latest.current && !terminal(latest.current)))
      return "Finish the current adjustment first.";
    const id=ref.draft;
    property.current=expectedProperty.current=name as CommandProperty;
    issuedWrite.current={command:id,intent:"edit",epoch:intentEpoch.current,session};
    command.current=id;
    owner.current=ownerIdentity.current=undefined;
    latest.current=undefined;
    show(undefined);
    setDraft("");
    cancelRequested.current=false;
    commitSent.current=true;
    showOperation("edit");
    setPending("commit");
    message("");
    const response=await api.hybridApply(session,ref).catch(()=>null);
    if(!mounted.current || command.current!==id)return;
    setPending(undefined);
    if(response?.ok && accept(response.value,id))return;
    if(response && !response.ok && response.error.code!=="BRIDGE_UNAVAILABLE" &&
        response.error.code!=="RECOVERY_REQUIRED"){
      command.current=undefined;
      issuedWrite.current=undefined;
      commitSent.current=false;
      const reason=response.error.message+" "+response.error.nextAction;
      message(reason);
      return reason;
    }
    lost(id,"The Apply reply is unavailable.");
    await recover();
  }
  async function moveHistory(action: "undo" | "redo") {
    if (pendingNow.current || finishing.current || uncertainNow.current || restorationPending(latest.current) || historyRecovery(latest.current) ||
        ["preparing", "editing", "available", "saving", "verifying", "uncertain"].includes(latest.current?.state ?? "")) return;
    const id = crypto.randomUUID();
    property.current = (action === "undo" ? history.undoProperty : history.redoProperty) ?? "padding";
    expectedProperty.current = property.current;
    historyRequest.current = { command: id, epoch: intentEpoch.current, session,
      allowed: ownSaveContinuity.current, restoring: false };
    issuedWrite.current = { command: id, intent: action, epoch: intentEpoch.current, session };
    command.current = id;
    owner.current = undefined;
    ownerIdentity.current = undefined;
    latest.current = undefined;
    show(undefined);
    setDraft("");
    cancelRequested.current = false;
    commitSent.current = true;
    showOperation(action);
    setPending(action);
    message("");
    const response = await send({ action, command: id });
    if (command.current !== id || !mounted.current) return;
    setPending(undefined);
    if (!response?.ok) {
      if (!refusedStart(response)) lost(id, "The history reply was lost. Its outcome is unknown.");
    }
    else accept(response.value, id);
  }
  async function verifyAgain() {
    const id = command.current;
    if (!id || !saved(latest.current) || historyRecovery(latest.current) || pendingNow.current) return;
    setPending("verifyAgain");
    const response = await send({ action: "verifyAgain", command: id });
    if (command.current !== id || !mounted.current) return;
    setPending(undefined);
    if (response?.ok) accept(response.value, id);
    else message("The file is saved, but its current appearance could not be verified. Check the preview and try verification again.");
  }
  useEffect(() => {
    mounted.current = true;
    let stopped = false;
    if (api.command) void send({ action: "history" }).then(async (response) => {
      if (stopped || !response?.ok || response.value.state !== "history" || latest.current || pendingNow.current) return;
      showHistory(response.value.history);
      const id = response.value.active ?? response.value.latest;
      if (id) {
        command.current = id;
        expectedProperty.current = undefined;
        await recover();
      }
    });
    return () => {
      stopped = true;
      mounted.current = false;
      clearTimeout(sourceTimer.current);
      cancelAnimationFrame(previewFrame.current);
      previewFrame.current = 0;
      invalidateHistoryTarget();
      ++epoch.current;
      queued.current = undefined;
      cancelRequested.current = true;
      if (command.current && (restorationPending(latest.current) || (!commitSent.current && !terminal(latest.current))))
        void send({ action: "cancel", command: command.current });
    };
  }, [api, session]);
  useEffect(() => {
    if (ownerIdentity.current && ownerIdentity.current !== identity &&
        (latest.current?.state === "editing" || latest.current?.state === "available" ||
          (latest.current?.state === "preparing" && latest.current.intent === "edit"))) {
      const id = command.current;
      void cancel().then(() => {
        if (command.current === id && latest.current?.state === "unchanged")
          message("The view changed, so the adjustment was cancelled. Your desired " + lower[property.current] + " is retained; select the element and start again.");
      });
    }
  }, [identity]);
  useEffect(() => {
    if (!uncertain && result?.state !== "preparing" && result?.state !== "saving" && result?.state !== "verifying" && result?.state !== "uncertain") return;
    let stopped = false;
    const id = command.current;
    void (async () => {
      for (let attempt = 0; attempt < (result?.state === "verifying" ? 17 : 5) && !stopped; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(1800, 600 + attempt * 300)));
        if (stopped || command.current !== id || terminal(latest.current)) return;
        await recover();
        if (!uncertainNow.current && latest.current?.state === "editing") return;
      }
    })();
    return () => { stopped = true; };
  }, [uncertain, result?.state, result && "command" in result ? result.command : undefined]);

  const available = result?.state === "available" ? result : undefined;
  const editing = result?.state === "editing" && !uncertain && !pending && !draining;
  const restoring = restorationPending(result);
  const recoveryRequired = historyRecovery(result);
  const capitalLabel = labels[property.current];
  const lowerLabel = lower[property.current];
  const locked = !!pending || uncertain || draining || restoring || recoveryRequired ||
    ["available", "preparing", "editing", "saving", "verifying", "uncertain"].includes(result?.state ?? "");
  const recoveredElsewhere = editing && owner.current !== instance;
  const historyPrefix = operation === "undo" ? lowerLabel + " undone" : operation === "redo" ? lowerLabel + " redone" : "Saved " + lowerLabel;
  const status = pending === "capabilities" ? "Checking " + lowerLabel + " controls…"
    : pending === "cancel" ? "Restoring " + lowerLabel + "…"
    : uncertain || result?.state === "uncertain" ? "Adjustment outcome unknown. Check status before continuing."
    : restoring ? capitalLabel + " restoration is unconfirmed. Retry restoring before continuing."
    : pending === "begin" ? "Preparing live " + lowerLabel + "…"
    : result?.state === "preparing" ? result.intent === "edit" ? "Preparing live " + lowerLabel + "…" : result.intent === "undo" ? "Preparing " + lowerLabel + " undo…" : "Preparing " + lowerLabel + " redo…"
    : pending === "undo" ? "Applying " + lowerLabel + " undo…"
    : pending === "redo" ? "Applying " + lowerLabel + " redo…"
    : pending === "commit" || result?.state === "saving" ? "Saving " + lowerLabel + "…"
    : draining ? "Finishing the latest preview…"
    : result?.state === "verifying" ? "Checking the saved " + lowerLabel + "…"
    : result?.state === "verified" ? historyPrefix + " · Live value matches"
    : recoveryRequired ? historyPrefix + " · History recovery required"
    : result?.state === "saved-unverified" ? historyPrefix + (result.verification === "different" ? " · Live value differs" : " · Render unverified")
    : result?.state === "unchanged" ? result.reason === "cancel" ? capitalLabel + " adjustment cancelled" : capitalLabel + " unchanged"
    : result?.state === "editing" ? recoveredElsewhere ? "Recovered adjustment. Select its element or cancel before continuing." : "Live preview · changes are not saved"
    : result?.state === "available" ? "Choose where to apply this adjustment"
    : "";
  return {
    supported: !!api.command, result, available, history, draftStore, error, status,
    get draft() { return draftStore.read(); },
    property: property.current, pending, locked, editing: editing && !recoveredElsewhere, owner: owner.current,
    appearance: appearance.isAppearance(property.current),
    text: appearance.isText(property.current),
    typed: appearance.isTyped(property.current),
    get value() {
      const current = inputValue(draftStore.read());
      return typeof current === "number" ? current : typeof acknowledgedValue.current === "number" ? acknowledgedValue.current : 0;
    },
    get valid() { return valid(draftStore.read()); }, visible: !!result || !!pending || !!error || uncertain,
    restoring, recoveryRequired,
    cancellable: restoring || (!recoveryRequired && !commitSent.current && !["saving", "verifying", "uncertain"].includes(result?.state ?? "") &&
      !(result?.state === "preparing" && result.intent !== "edit")),
    recoverable: restoring || recoveryRequired || uncertain || result?.state === "preparing" || result?.state === "saving" || result?.state === "verifying" || result?.state === "uncertain",
    applyReviewed, prepare, begin, change, nudge, commit, cancel, recover, beforeChange,
    invalidateHistoryTarget, canRestoreHistory, observeSelection,
    undo: () => moveHistory("undo"), redo: () => moveHistory("redo"), verifyAgain,
  };
}
export type LivePaddingController = ReturnType<typeof useLivePadding>;
