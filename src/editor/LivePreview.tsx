import { Globals,type GlobalHistory,type GlobalBoard } from "./Globals";
import { PlaybackControls } from "./PlaybackControls";
import { mountedPath } from "../engine/runtime/mounted";
import { NextRoute } from "./NextRoute";
import { flushSync } from "react-dom";
import { Agents } from "./Agents";
import {PanelLeftClose,PanelLeftOpen,FileText, Smartphone,Tablet,Monitor,RefreshCw, RotateCw, Square, PenTool, Pointer, ArrowRight} from "lucide-react";
import { Artboards, type Board, type BoardEditor } from "./Artboards";
import { Top, Brief, Sheet } from "./Workspace";
import { HybridDraft } from "./HybridDraft";
import { Inspector, LivePadding, Outlines } from "./LiveInspector";
import { emptySelection } from "../engine/inspection/live";
import { share, explain } from "../engine/inspection/share";
import { useEffect, useRef, useState } from "react";
import type {
  LiveServer,
  Fault,
  VisualRequest,
  RenderCheck,
  VisualResult,
  Task,
  RegisteredCase,
  InteractionState,
  StudioRuntime,
  Catalog,
} from "../../contracts/Quil-Engine-Contract";
import { connectFrame, type ReloadSlot, localRoute, type View } from "../engine/runtime/frame";
import { useLivePadding, sizingName, type LivePaddingController } from "./useLivePadding";

export function LivePreview({
  server,
  api,
  catalog,
  connection,
  stale,
  changeVersion,
  onRescan,
  onStop,
}: {
  server: LiveServer;
  api: StudioRuntime;
  catalog: Catalog;
  connection: string;
  stale: boolean;
  changeVersion: number;
  onRescan: () => Promise<Fault | null>;
  onStop: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    frame = useRef<HTMLIFrameElement>(null);
  const globalHistory=useRef<GlobalHistory>({});
  const globalHistorySession=useRef(server.session);
  if(globalHistorySession.current!==server.session){globalHistorySession.current=server.session;globalHistory.current={};}
  const globalBoards=useRef(new Map<string,GlobalBoard>());
  const [workspaceSheet, showSheet] = useState("");
  const [boards, setBoards] = useState(false);
  type Link=ReturnType<typeof connectFrame>;
  const boardMode=useRef(false);
  const activeBoard=useRef<{link:Link;board:Board}|null>(null);
  const [boardSelection,selectBoard]=useState(emptySelection);
  const [boardError,boardFail]=useState("");

  const pickGeneration=useRef(0);
  const inFlightPick = useRef<{ selection?: typeof boardSelection } | null>(null);
  // No implicit fallback to the preview while comparing boards. In-flight
  // replies are also checked against the frame that originally received them.
  const targetLink=()=>boardMode.current?activeBoard.current?.link??null:bridge.current;
  const targetRoute=()=>boardMode.current?activeBoard.current?.board.route:lastRoute.current;
  const observed = useRef("unavailable");
  const failedOwnedSession = useRef<string | undefined>(undefined);
  const continuity = useRef<ReloadSlot>({});
  const [stopping,setStopping]=useState(false);
  const bridge = useRef<ReturnType<typeof connectFrame> | null>(null);
  const paddingCurrent = useRef<LivePaddingController | null>(null);
  const historyRestoreGuard = useRef((command: string) =>
    paddingCurrent.current?.canRestoreHistory(command) ?? false);
  const surface=useRef<HTMLDivElement>(null);
  const [pagesVisible,showPages]=useState(true);
  const [fit,autoFit]=useState(true);
  const [primarySelection, setSelection] = useState(emptySelection),
    [zoom, setZoom] = useState(1),
    [switching, setSwitching] = useState(false);
  const selection=boards?boardSelection:primarySelection;
  const [cases, setCases] = useState<RegisteredCase[]>([]),
    [play, setPlay] = useState("idle"),
    [motion, setMotion] = useState("running");
  // Configure reports are snapshots. An old poll cannot finish a newer action.
  const scenarioEpoch = useRef(0);
  const scenarioBusy = useRef(false);
  async function playback(item?: RegisteredCase) {
    padding.invalidateHistoryTarget();
    if (!(await padding.beforeChange())) return;
    const active = bridge.current;
    if (!active || scenarioBusy.current) return;
    scenarioBusy.current = true;
    const epoch = ++scenarioEpoch.current;
    setSwitching(true);
    try {
      if (item) {
        const permit = await api.authorizeCase?.(server.session, item.id);
        if (
          !permit?.ok ||
          permit.value !== item.version ||
          active !== bridge.current
        ) {
          if (epoch !== scenarioEpoch.current) return;
          fail(
            "Scenario unavailable or changed. Refresh the state list and try again.",
          );
          return;
        }
      }
      const result = await active.inspection.scenario(
        item ? "activate_scenario" : "reset_scenario",
        item,
      );
      if (bridge.current === active) {
        setPlay(result.ok ? (item ? "verified" : "idle") : "check state");
        fail(
          result.ok
            ? ""
            : result.error.message + " Reset or refresh the preview.",
        );
      }
    } catch {
      if (bridge.current === active) {
        setPlay("check state");
        fail("Scenario interrupted. Reset or refresh the preview.");
      }
    } finally {
      if (epoch === scenarioEpoch.current) {
        scenarioBusy.current = false;
        ++scenarioEpoch.current;
        setSwitching(false);
      }
    }
  }
  useEffect(
    () => setMotion("running"),
    [selection.observation?.target.instance],
  );
  const [lastEdit, setLastEdit] = useState<{
    message: string;
    undo?: string;
    owner?:WeakRef<Link>;
    check?: RenderCheck;
    route?: string;
  }>();
  const [saving, setSaving] = useState(false);
  const celebrated = useRef(false);
  const [firstSave, markFirstSave] = useState(false);
  function recordSave() {
    if (celebrated.current) return;
    celebrated.current = true;
    markFirstSave(true);
  }
  useEffect(() => {
    if (!firstSave) return;
    const timer = setTimeout(() => markFirstSave(false), 1200);
    return () => clearTimeout(timer);
  }, [firstSave]);
  useEffect(() => {
    if (!lastEdit?.check || saving) return;
    let cancelled = false,
      timer: number;
    const until = Date.now() + (catalog.framework === "next" ? 22000 : 6000);
    const { check, route } = lastEdit;
    async function verify() {
      const active = targetLink();
      const result = lastEdit?.owner && lastEdit.owner.deref()!==active ? undefined :
        await active?.inspection.verifyRender(check!);
      if (cancelled) return;
      const state =
        active === targetLink() && (!lastEdit?.owner || active===lastEdit.owner.deref()) && route === targetRoute() && result?.ok
          ? result.value
          : "waiting";
      if (state !== "matched" && Date.now() < until) {
        timer = window.setTimeout(verify, 250);
        return;
      }
      const message =
        state === "matched"
          ? check!.interactionPreview?"Saved · CSS state preview matches":"Saved · Live value matches"
          : state === "inactive"
            ? "Saved · Rule inactive in this view"
            : state === "different"
              ? "Saved · Live value differs"
              : "Saved · Render unverified";
      setLastEdit((old) =>
        old === lastEdit ? { message, undo: old?.undo, owner: old?.owner } : old,
      );
    }
    void verify();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lastEdit, saving]);
  async function visual(
    input: VisualRequest | { undo: string },
  ): Task<VisualResult> {
    const stale = {
      ok: false,
      error: {
        module: "mapping",
        code: "STALE_TARGET",
        message: "Select the element again.",
        nextAction: "Select again.",
        retryable: true,
      },
    } as const;
    const active = targetLink();
    const editedBoard = activeBoard.current?.board;
    const editedRoute = targetRoute();
    if (!api.visual || (!active && !("undo" in input)) || saving || padding.locked) return stale;
    const apply = "undo" in input || !!input.commit;
    if (apply) padding.invalidateHistoryTarget();
    if (apply) { setSaving(true); boardFail(""); }
    try {
      let payload;
      if ("undo" in input) payload = input;
      else {
        if (!active) return stale;
        const { instance, ...request } = input;
        const proof = await active.inspection.visual(
          instance,
          request.property,
        );
        if (!proof.ok) return proof;
        if (active !== targetLink()) return stale;
        payload = { ...request, proof: proof.value };
      }
      const result = await api.visual(server.session, JSON.stringify(payload));
      if (result.ok && result.value.status === "saved") {
        recordSave();
        setLastEdit({
          message: result.value.check
            ? "Saved · Checking live value"
            : "Saved · Render unverified",
          check: result.value.check,
          route: editedRoute,
          owner: editedBoard && active ? new WeakRef(
            !editedBoard.scenario && catalog.framework === "next" &&
            activeBoard.current?.board === editedBoard ? activeBoard.current.link : active
          ) : undefined,
          undo: result.value.undo,
        });
      } else if (result.ok && result.value.status === "undone")
        setLastEdit({ message: "Change undone" });
      else if (!result.ok && apply) {
        if(boardMode.current) boardFail(result.error.message);
        setLastEdit((old) => ({undo: old?.undo,owner:old?.owner,message:result.error.message}));
      }
      return result;
    } finally {
      if (apply) setSaving(false);
    }
  }
  const editing = selection.mode === "edit";
  async function point(x: number, y: number) {
    padding.invalidateHistoryTarget();
    const active = targetLink();
    if (!active) return;
    const current = await active.current(server.session);
    if (!current.ok) return;
    const hit = await active.inspection.hitTest(current.value, { x, y });
    if (active === targetLink() && hit.ok)
      await inspect("select", hit.value?.instance ?? null);
  }
  async function inspect(action: "mode" | "select", id: string | null = null) {
    padding.invalidateHistoryTarget();
    if (!(await padding.beforeChange())) return;
    const active = targetLink();
    if (!active) return;
    setSwitching(true);
    const result =
      action === "mode"
        ? await active.inspection.mode(
            server.session,
            editing ? "interact" : "edit",
          )
        : await active.inspection.select(id);
    if (active === targetLink())
      fail(
        result.ok ? "" : result.error.message + " " + result.error.nextAction,
      );
    setSwitching(false);
  }
  useEffect(() => {
    if (stopping || !server.instrumented || !api.inspection) return;
    const exchange = api.inspection;
    let stopped = false;
    async function listen() {
      let payload = "poll";
      while (!stopped) {
        const res = await exchange(server.session, payload);
        payload = "poll"; // Never resend a reply after a lost response.
        if (stopped) return;
        if (!res.ok) {
          await new Promise((r) => setTimeout(r, 800));
          continue;
        }
        if (!res.value) continue;
        const active = targetLink();
        const reply = await share(active, server.session, res.value, api, historyRestoreGuard.current);
        if (stopped) return;
        const serialized = JSON.stringify(
          active === targetLink()
            ? reply
            : res.value.tool === "command_verify"
              ? { request: reply.request, value: "waiting" }
              : ["get_selection", "command_capture", "command_history_target"].includes(res.value.tool)
                ? { request: reply.request, error: "BRIDGE_UNAVAILABLE" }
                : { request: reply.request, error: "STALE_TARGET" },
        );
        if (api.replyPoll && [
          "get_layout_context", "get_layout_constraints", "get_layout_issues",
          "get_editable_properties", "assess_layout_change", "get_layout_impact", "verify_layout",
        ].includes(res.value.tool)) payload = "poll:" + serialized;
        else await exchange(server.session, serialized);
      }
    }
    void listen().catch(() => {
      if (!stopped) fail("Inspection connection lost. Reopen the preview.");
    });
    return () => {
      stopped = true;
    };
  }, [api, server, stopping]);
  const home=mountedPath(server,"/");
  const pages=catalog.pages.map(p=>({...p,pattern:p.pattern && mountedPath(server,p.pattern)}));
  const [route, setRoute] = useState(home),
    [input, setInput] = useState(home),
    [width, setWidth] = useState(1280);
  const viewportWidth = Math.min(3840, Math.max(240, width));
  const [view, setView] = useState<View>(),
    [version, reload] = useState(0);
  const [blank, setBlank] = useState(false);
  const [error, fail] = useState(""),
    [health, setHealth] = useState(""),
    [expired, expire] = useState(false);
  const [busy, setBusy] = useState(false);
  const [scanFailure, setScanFailure] = useState<{
    fault: Fault;
    version: number;
    attempts: number;
  } | null>(null);
  const indexError = scanFailure
    ? scanFailure.fault.message + " " + scanFailure.fault.nextAction
    : "";
  const scanning = useRef(false),
    lastRoute = useRef(home);
  async function navigate(path: string, boardWidth?: number) {
    if (
      !localRoute(path) ||
      new URL(path, server.origin).origin !== server.origin
    ) {
      fail("Use a local path starting with /.");
      return;
    }
    if (/(^|\/)(:[\w]+|\*|\[[^/]+\])/.test(path)) {
      setInput(path);
      fail("Replace the route parameter with an actual value and choose Go.");
      return;
    }
    padding.invalidateHistoryTarget();
    if (!(await padding.beforeChange())) return;
    observed.current = "unavailable";
    bridge.current?.dispose();
    bridge.current = null;
    if (boardWidth !== undefined) {
      exitBoards();
      setWidth(boardWidth);
      setSelection(emptySelection);
    }
    continuity.current = {};
    setRoute(path);
    setInput(path);
    lastRoute.current = path;
    reload((n) => n + 1);
    setView(undefined);
    expire(false);
    fail("");
  }
  function loaded() {
    // A new document has no registered scenarios until its own configure reply.
    ++scenarioEpoch.current;
    if (scenarioBusy.current) setSwitching(false);
    scenarioBusy.current = false;
    setPlay("idle");
    setCases([]);
    observed.current = "unavailable";
    bridge.current?.dispose();
    setView(undefined);
    expire(false);
    const target = frame.current?.contentWindow;
    if (!target || !server.instrumented) return;
    bridge.current = connectFrame(
      server,
      target,
      (next) => {
        observed.current = next.state;
        setView(previous => previous && previous.routeInstance === next.routeInstance &&
          previous.state === next.state && previous.route === next.route && previous.moving === next.moving &&
          previous.scenarios.length === next.scenarios.length &&
          previous.scenarios.every((s,i) => s === next.scenarios[i]) ? previous : next);
        expire(false);
        if (lastRoute.current !== next.route) {
          paddingCurrent.current?.invalidateHistoryTarget();
          lastRoute.current = next.route;
          setInput(next.route);
        }
      },
      (next) => {
        if(!boardMode.current)paddingCurrent.current?.observeSelection(next.observation?.target.instance ?? null, next.mode, next.lost, next.intent);
        setSelection(next);
      },
      continuity.current,
    );
  }
  useEffect(() => {
    if (stopping) return;
    const el = dialog.current!;
    el.showModal();
    let stopped = false,
      timer: number;
    async function tick() {
      const startedAt = scenarioEpoch.current;
      const res = await api.status(server.session);
      if (stopped) return;
      if (!res.ok && res.error.code !== "BUSY") setHealth(res.error.message);
      if (res.ok) {
        // An owned host's failed phase is terminal for this session. Unlike
        // a missing bridge/network signal it authorizes retiring the frame.
        failedOwnedSession.current = server.owned && res.value.phase === "failed" ? server.session : undefined;
        setHealth(
          res.value.phase === "failed"
            ? "Development server stopped. Stop this preview and reopen the application."
            : "",
        );
      }
      if (
        res.ok &&
        server.instrumented &&
        startedAt === scenarioEpoch.current && !scenarioBusy.current && bridge.current?.inspection.available
      ) {
        const active = bridge.current;
        const epoch = scenarioEpoch.current;
        const items = res.value.cases ?? [];
        const result = await active.inspection.configure(items);
        if (stopped) return;
        if (active === bridge.current && epoch === scenarioEpoch.current) {
          const nextCases = result.ok ? items : [];
          setCases(old => JSON.stringify(old) === JSON.stringify(nextCases) ? old : nextCases);
          setPlay(
            res.value.cases === null
              ? "registry unavailable"
              : result.ok
                ? result.value
                : "unavailable",
          );
        }
      }
      if (res.ok && server.instrumented)
        await api.report?.(
          server.session,
          bridge.current?.expired() ? "unavailable" : observed.current,
        );
      if (stopped) return;
      if (res.ok && res.value.probe && server.instrumented) {
        const { request, receipt } = res.value.probe;
        const active = bridge.current;
        const proof = await active?.awaitRender(server.session, receipt, 1500);
        if (stopped) return;
        await api.evidence?.(
          server.session,
          request +
            (proof?.ok && active === bridge.current
              ? ".confirmed"
              : ".unverified"),
        );
      }
      if (!stopped) timer = window.setTimeout(tick, 1000);
    }
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      observed.current = "unavailable";
      bridge.current?.dispose();
      el.close();
    };
  }, [api, server, stopping]);
  useEffect(() => {
    if(stopping)return;
    setBlank(false);
    const slow = setTimeout(() => setBlank(true), 8000);
    const start = Date.now();
    const timer = setInterval(() => {
      if (
        server.instrumented &&
        (bridge.current?.expired() ?? Date.now() - start > 5000)
      )
        expire(true);
    }, 400);
    return () => {
      clearInterval(timer);
      clearTimeout(slow);
    };
  }, [server, version, stopping]);
  async function rescan(automatic = false) {
    if (scanning.current) return;
    // A catalog notification from our previous save is not a new user
    // intent. Never cancel an active gesture just to perform background
    // maintenance; the host refreshes and verifies revisions for commands.
    if (automatic ? paddingCurrent.current?.locked : !(await padding.beforeChange())) return;
    scanning.current = true;
    try {
      const fault = await onRescan();
      setScanFailure(previous => fault ? {
        fault,
        version: changeVersion,
        attempts: automatic && previous?.version === changeVersion
          ? previous.attempts + 1 : 1,
      } : null);
    } finally {
      scanning.current = false;
    }
  }
  async function stop() {
    padding.invalidateHistoryTarget();
    if (failedOwnedSession.current !== server.session && !(await padding.beforeChange())) {
      // A failed in-memory draft cannot acknowledge restoration after its
      // owned server has died. The host still reconciles commands and stops
      // the process; don't bypass restoration for a healthy/unknown runtime.
      if (!server.owned) return;
      const status = await api.status(server.session);
      if (!status.ok || status.value.phase !== "failed") return;
      failedOwnedSession.current = server.session;
    }
    setBusy(true);
    // Retire the frame and both polling effects before the supervisor
    // revokes this session. A refused stop remounts a fresh bridge.
    flushSync(()=>setStopping(true));
    let result = await api.stop(server.session);
    // BUSY means the operation was refused before dispatch. Never replay a
    // stop whose outcome is unknown, including a lost network response.
    for (const delay of [60, 140, 300, 600]) {
      if (result.ok || result.error.code !== "BUSY" || !result.error.retryable)
        break;
      await new Promise((resolve) => setTimeout(resolve, delay));
      result = await api.stop(server.session);
    }
    if (result.ok) onStop();
    else {
      setStopping(false);
      fail(result.error.message + " " + result.error.nextAction);
      setBusy(false);
    }
  }
  const reason =
    connection ||
    health ||
    indexError ||
    error ||
    (blank && view?.state === "loading"
      ? "No visible application content yet. Check the entry point or refresh."
      : "") ||
    (expired
      ? "No preview response. Check framing permissions and refresh."
      : view?.state === "failed"
        ? "Application error. Check the build, then refresh."
        : "");
  const status =
    connection || health || expired || indexError || view?.state === "failed"
      ? "Unavailable"
      : !server.instrumented
        ? "Interact only · unverified"
        : view?.state === "live"
          ? "Live"
          : view?.state === "rebuilding"
            ? "Updating"
            : "Waiting for content";
  const padding = useLivePadding({
    api,
    session: server.session,
    instance: selection.observation?.target.instance ?? null,
    identity: JSON.stringify([
      server.session, selection.observation?.target.instance ?? null,
      ...(boards ? ["board",activeBoard.current?.board.route,activeBoard.current?.board.width,
        activeBoard.current?.board.scenario?.version,boardSelection.intent?.document] :
        [view?.routeInstance ?? null, lastRoute.current, viewportWidth, zoom]), editing, status,
    ]),
    onSaved: () => setLastEdit(undefined),
    previewLink: targetLink,
  });
  paddingCurrent.current = padding;
  useEffect(() => {
    const result = padding.result;
    if ((result?.state === "verified" || result?.state === "saved-unverified") &&
        result.receipt.intent === "edit" && !result.error) recordSave();
  }, [padding.result]);
  const acknowledgement = firstSave && !saving && !padding.locked && !padding.error &&
    status === "Live" && !stale ? (
    <span className="qmilestone" role="status">✓ First edit saved to code</span>
  ) : null;
  useEffect(() => {
    if (!stale || connection || padding.locked) return;
    // A save can invalidate an in-flight scan. Retry only the read, never
    // the edit. Keep the error visible until a fresh catalog is accepted.
    if (scanFailure?.version === changeVersion) {
      const { code, retryable } = scanFailure.fault;
      // The registry marks BUSY non-retryable for general operations.
      // This path is an idempotent catalog read only, never a launch or save.
      if (code !== "BUSY" && !(retryable && code === "STALE_REVISION")) return;
    }
    const attempts = scanFailure?.version === changeVersion ? scanFailure.attempts : 0;
    if (attempts >= 6) return;
    const timer = setTimeout(() => void rescan(true), Math.min(250 * 2 ** attempts, 3000));
    return () => clearTimeout(timer);
  }, [stale, connection, scanFailure, changeVersion, catalog, padding.locked]);
  async function resizeViewport(next: number) {
    padding.invalidateHistoryTarget();
    if (!(await padding.beforeChange())) return;
    bridge.current?.invalidate();
    setWidth(next);
  }
  function release(link:Link|null, replacing = false){
    if(!link || activeBoard.current?.link!==link)return;
    ++pickGeneration.current;
    activeBoard.current=null;
    inFlightPick.current=null;
    padding.invalidateHistoryTarget();
    if (!replacing) selectBoard(emptySelection);
    // Never leave a CSS state pin behind in a previously inspected board.
    void link.inspection.mode(server.session,"interact");
  }
  function exitBoards(){
    release(activeBoard.current?.link??null);
    boardMode.current=false;
    setBoards(false);
    boardFail("");
  }
  const locked=busy||saving||switching||padding.locked;
  useEffect(()=>{
    const el=surface.current;
    if(!el||!fit||boards||locked)return;
    const observer=new ResizeObserver(([entry])=>{
      if(!paddingCurrent.current?.locked && entry.contentRect.width>0)
        setZoom(Math.min(1,Math.max(.1,Math.floor(entry.contentRect.width/viewportWidth*100)/100)))
    });
    observer.observe(el);
    return ()=>observer.disconnect();
  },[fit,boards,locked,viewportWidth]);
  function updateScale(value:string){
    padding.invalidateHistoryTarget();
    void padding.beforeChange().then(ok=>{
      if(!ok)return;
      autoFit(value==="fit");
      if(value!=="fit")setZoom(+value);
    });
  }
  const scales=<><option value="fit">Fit · {Math.round(zoom*100)}%</option>{[0.25,0.5,0.75,1,1.25,1.5,2].map(z=><option key={z} value={z}>{z*100}%</option>)}</>;
  const panel=editing ? (
          <Inspector globals={api.components && server.owned && server.instrumented && !padding.visible ? ()=>showSheet("Selection globals"):undefined} key={boards?boardSelection.intent?.document:"primary"}
            hybrid={api.hybrid && selection.observation && !selection.observation.context.scenario && status==="Live" ?
              <HybridDraft key={server.session+selection.observation.target.instance}
                apply={api.hybridApply && server.owned && server.instrumented && catalog.framework==="react-vite"
                  ? padding.applyReviewed : undefined}
                send={api.hybrid} session={server.session} instance={selection.observation.target.instance}
                site={selection.observation.target.site} project={server.project}
                disabled={saving||padding.locked||!!selection.observation.interactionPreview}/> : undefined}
            visual={visual}
            saving={saving || padding.locked}
            padding={padding}
            interaction={(instance,state:InteractionState|"clear")=>{
              padding.invalidateHistoryTarget();
              const active=targetLink();
              if(!active)return Promise.resolve({ok:false,error:{module:"inspection",code:"STALE_TARGET",
                message:"Select the current element again.",nextAction:"Select again.",retryable:true}});
              return active.inspection.interaction(instance,state);
            }}
            map={(id, p, review) =>
              explain(targetLink(), api, server.session, id, p, review)
            }
            value={status === "Live" ? selection.observation : null}
            lost={selection.lost || status !== "Live"}
            select={(id) => void inspect("select", id)}
          />
        ) : padding.visible ? (
          <aside className="inspect-panel" aria-label="Live adjustment">
            <LivePadding padding={padding} />
          </aside>
        ) : null;
  const historyBlocked = locked || stale || status !== "Live";
  const undoButton = useRef<HTMLButtonElement>(null);
  const focusedReceipt = useRef<string | undefined>(undefined);
  useEffect(() => {
    const result = padding.result;
    if (!boards || historyBlocked || !activeBoard.current || result?.state !== "verified" ||
        result.receipt.intent !== "edit" || result.receipt.transaction === focusedReceipt.current) return;
    focusedReceipt.current = result.receipt.transaction;
    // Restore keyboard access when the field was removed, without taking
    // focus from a new control or a review dialog.
    if (document.activeElement === document.body || document.activeElement?.classList.contains("boards"))
      undoButton.current?.focus({preventScroll:true});
  }, [boards, historyBlocked, padding.result]);
  const boardId=(board:Board)=>JSON.stringify([board.route,board.width,board.scenario?.id??null,board.scenario?.version??null]);
  const globalBoard=(link:Link, board:Board):GlobalBoard=>({link,key:boardId(board),label:board.route+" · "+board.width+"px"+(board.scenario?" · "+board.scenario.label:"")});
  function selectedGlobalBoard():GlobalBoard|null {
    if(boardMode.current) {const active=activeBoard.current;return active?globalBoard(active.link,active.board):null;}
    return bridge.current?globalBoard(bridge.current,{route:lastRoute.current,width:viewportWidth}):null;
  }
  function availableGlobalBoards(){
    if(!boardMode.current){const selected=selectedGlobalBoard();return selected?[selected]:[];}
    return [...globalBoards.current.values()].filter(b=>!b.link.expired()).sort((a,b)=>a.key.localeCompare(b.key));
  }
  const boardEditor:BoardEditor={
    globalBoard(link,board,ready){
      const key=boardId(board);
      if(ready&&!board.scenario)globalBoards.current.set(key,globalBoard(link,board));
      else if(globalBoards.current.get(key)?.link===link)globalBoards.current.delete(key);
    },
    next: catalog.framework === "next",
    globals:api.components&&server.owned&&server.instrumented&&!padding.visible?()=>showSheet("Globals"):undefined,
    canDraft:!!api.hybrid&&!!selection.observation&&!selection.observation.context.scenario, acknowledgement, activeRoute:activeBoard.current?.board.route,
    selectAncestor:id=>void inspect("select",id),
    current:activeBoard.current?.link??null,selection:boardSelection,padding,
    locked:historyBlocked,release,
    reconnect(previous, link) {
      if (!boardMode.current || activeBoard.current?.link !== previous) return;
      ++pickGeneration.current;
      inFlightPick.current=null;
      // Keep the board only. A new document must prove a fresh element binding
      // through command_history_target before any history write can run.
      const board = activeBoard.current.board;
      activeBoard.current = {link, board};
      // Only transfer the read-only proof to the same mounted default board.
      // The frame must still match the exact source, site, route and viewport.
      if (!board.scenario && catalog.framework === "next")
        setLastEdit(old => old?.owner?.deref() === previous && old.check &&
          old.route === board.route ? {...old, owner: new WeakRef(link)} : old);
      selectBoard(emptySelection);
    },
    panel:boards && (activeBoard.current||padding.locked)?panel:null,
    actions:<>
      {!activeBoard.current&&!locked&&(padding.history.undo>0||padding.history.redo>0)&&<span role="status">Select the edited element again to use history.</span>}
      {activeBoard.current && (stale || status !== "Live") && <small role="status">Refreshing preview. History resumes after the source check.</small>}
      {boardError && <small role="alert">{boardError}</small>}
      {lastEdit?.owner&&<span role="status">{lastEdit.message}</span>}
      {lastEdit?.owner&&lastEdit.undo&&
        <button disabled={locked} onClick={()=>void visual({undo:lastEdit.undo!})}>Undo size change</button>}
      {padding.history.undo>0&&<button ref={undoButton} disabled={historyBlocked||!activeBoard.current} onClick={()=>void padding.undo()}>Undo adjustment</button>}
      {padding.history.redo>0&&<button disabled={historyBlocked||!activeBoard.current} onClick={()=>void padding.redo()}>Redo adjustment</button>}
    </>,
    observe(link,next){
      if(!boardMode.current||activeBoard.current?.link!==link)return;
      paddingCurrent.current?.observeSelection(next.observation?.target.instance??null,next.mode,next.lost,next.intent);
      // The guest publishes its selection before replying to pick. Commit
      // both together rather than rebuilding a still-locked inspector.
      if (inFlightPick.current) inFlightPick.current.selection = next;
      else selectBoard(next);
    },
    async pick(link,board,x,y){
      if(inFlightPick.current||!boardMode.current||locked||stale||status!=="Live"||paddingCurrent.current?.locked)return;
      if(activeBoard.current?.link!==link)release(activeBoard.current?.link??null, true);
      const token=++pickGeneration.current;
      inFlightPick.current = {};
      boardFail("");
      padding.invalidateHistoryTarget();
      activeBoard.current={link,board};
      const valid=()=>token===pickGeneration.current && link===targetLink()&&!link.expired();
      try{
        if(board.scenario){
          const evidence=await link.inspection.scenario("verify_scenario",board.scenario);
          if(!valid()||!evidence.ok)throw Error();
        }
        const result=await link.inspection.pick(x,y);
        if(!result.ok||!valid())throw Error();
      }catch{
        if(token===pickGeneration.current){
          release(link);
          boardFail("Could not select this element. Check the live view and try again.");
        }
      }finally{
        if (token===pickGeneration.current) {
          const next = inFlightPick.current?.selection;
          inFlightPick.current = null;
          // Intent epochs have already reached the history guard. They are
          // not display state. Ignore a repeated click only if the entire
          // rendered selection (including frame, geometry and style) agrees.
          const previous = boardSelection;
          if (next && previous.intent?.document === next.intent?.document &&
              JSON.stringify({...previous,intent:next.intent}) === JSON.stringify(next)) return;
          flushSync(() => selectBoard(next ?? emptySelection));
        }
      }
    }
  };
  if(stopping)return <dialog key="shutdown" ref={dialog} open className="runtime" aria-label="Application preview"><p role="status">Stopping preview…</p></dialog>;
  return (
    <dialog
      ref={dialog}
      className="runtime"
      aria-label="Application preview"
      onCancel={(e) => {
        e.preventDefault();
        if (padding.locked) {
          void padding.cancel();
          return;
        }
        if (editing && selection.observation)
          void inspect("select", selection.observation.parent);
      }}
    >
      {boards && (
        <Artboards
          server={server}
          api={api}
          catalog={catalog}
          current={lastRoute.current}
          paths={view?.scenarios ?? []}
          cases={cases}
          editor={boardEditor}
          close={exitBoards}
          blocked={!locked && (status !== "Live" || stale)}
          open={(path, w) => void navigate(path, w)}
        />
      )}
      <div className="quil qpreviewtop">
        <Top globals={server.owned && server.instrumented && api.components && !padding.visible?()=>showSheet("Globals"):undefined} code={boards?undefined:{api,session:server.session}} name={catalog.label} preview connected offline={status==="Unavailable"} status={boards?null:acknowledgement}
          locked={!server.instrumented || locked || status !== "Live" || stale}
          projects={()=>showSheet("Projects")} settings={()=>showSheet("Preview settings")} agent={()=>showSheet("Agent")}
          change={preview=>{if(!preview){padding.invalidateHistoryTarget();boardMode.current=true;setBoards(true)}}}/>
        {(workspaceSheet==="Globals"||workspaceSheet==="Selection globals")?<Globals observed={workspaceSheet==="Selection globals"} historyLocked={locked||status!=="Live"} key={server.session} api={api} session={server.session} target={targetLink} currentBoard={selectedGlobalBoard} availableBoards={availableGlobalBoards} canExtract={catalog.framework==="react-vite"} nextProject={catalog.framework==="next"} history={globalHistory.current} editable={editing&&!locked&&!stale} close={()=>showSheet("")}/>:workspaceSheet==="Agent" && api.agentWorkspace ? <Agents
          api={api.agentWorkspace} session={server.session} path={lastRoute.current}
          context={[catalog.label,lastRoute.current,selection.observation?.tag??"Page",
            selection.observation?.target.site,selection.observation?.context.scenario,
            selection.observation?.states.join(", "),viewportWidth+"px"].filter(Boolean).join(" · ")}
          close={()=>showSheet("")}/> : workspaceSheet==="Agent"?<Brief key={lastRoute.current} context={[catalog.label,lastRoute.current,primarySelection.observation?.tag??"Page"].join(" · ")} close={()=>showSheet("")}/>:workspaceSheet&&
          <Sheet title={workspaceSheet} close={()=>showSheet("")}>
            {workspaceSheet==="Projects"?<>
              <strong>{catalog.label}</strong><small>End this preview to return to the project picker. Saved changes stay in your project.</small>
              <button disabled={locked} onClick={()=>{showSheet("");void stop()}}>{server.owned?"Stop and change project":"Disconnect and change project"}</button>
            </>:<>
              <label>Preview scale<select disabled={locked} value={fit?"fit":zoom} onChange={e=>updateScale(e.target.value)}>{scales}</select></label>
              <small>Use Edit to select in this viewport. Design opens the available artboards for comparison.</small>
            </>}
          </Sheet>}
      </div>
      <header>
        <span role="status" data-ready={status==="Live"}>{status}</span>
        {lastEdit && (
          <span role="status">
            {lastEdit.message}{" "}
            {lastEdit.undo && (
              <button
                disabled={saving || padding.locked}
                onClick={() => void visual({ undo: lastEdit.undo! })}
              >
                Undo size change
              </button>
            )}
          </span>
        )}
        {(padding.history.undo > 0 || padding.history.redo > 0) && (
          <span className="live-padding-history">
            <button disabled={saving || padding.locked || padding.history.undo === 0} onClick={() => void padding.undo()}>Undo {sizingName(padding.history.undoProperty ?? "padding")} adjustment</button>
            <button disabled={saving || padding.locked || padding.history.redo === 0} onClick={() => void padding.redo()}>Redo {sizingName(padding.history.redoProperty ?? "padding")} adjustment</button>
          </span>
        )}
        {server.instrumented && (
          <button
            disabled={
              switching ||
              status !== "Live" ||
              !bridge.current?.inspection.available
            }
            aria-pressed={editing}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void inspect("mode")}
          >
            {editing?<Pointer/>:<PenTool/>}{editing ? "Interact" : "Edit"}
          </button>
        )}
        <label>
          Zoom{" "}
          <select
            aria-label="Canvas zoom"
            disabled={locked} value={fit?"fit":zoom}
            onChange={e=>updateScale(e.target.value)}
          >{scales}
          </select>
        </label>
        <button onClick={() => navigate(lastRoute.current)}><RefreshCw/>Refresh</button>
        <button disabled={busy} onClick={stop}>
          <Square/>{server.owned ? "Stop preview" : "Disconnect"}
        </button>
      </header>
      <section data-pages={pagesVisible} className={primarySelection.mode==="edit" || (!boards && padding.visible) ? "inspecting" : ""}>
        <div className="routes">
          <div className="qbetween"><b>Pages</b><button disabled={locked} aria-label="Hide pages" onClick={()=>showPages(false)}><PanelLeftClose/></button></div>
          {!pages.some(p=>p.pattern===home)&&<button aria-pressed={lastRoute.current===home} onClick={()=>navigate(home)}><FileText/>{home}</button>}
          {pages.map((p) => catalog.framework==="next" && p.pattern && /\/[:*]/.test(p.pattern) ?
            <NextRoute key={p.id+p.pattern} pattern={p.pattern} open={navigate}/> : (
            <button
              key={p.id}
              aria-pressed={p.pattern===lastRoute.current} disabled={!p.pattern}
              onClick={() => navigate(p.pattern!)}
            >
              <FileText/>{p.pattern ?? "Unresolved route"}
            </button>
          ))}
          <button onClick={() => { padding.invalidateHistoryTarget(); void rescan(); }}><RotateCw/>Rescan project</button>
          <p>
            {stale
              ? "Catalog may be stale"
              : catalog.components.length + " component candidates"}
          </p>
          <p>
            {catalog.states.length} state hints · {catalog.animations.length}{" "}
            motion hints
          </p>
          {view?.moving && <p>Motion observed</p>}
          {server.instrumented && status === "Live" && (
            <>
              {["page", "component"].map((scope) => {
                const items = cases.filter(
                  (r) => r.scope === scope && r.route === view?.route,
                );
                return items.length ? (
                  <div key={scope}>
                    <b>
                      {scope === "page" ? "Page states" : "Component states"}
                    </b>
                    {items.map((r) => (
                      <button
                        key={r.id}
                        disabled={r.stale || switching || play !== "idle"}
                        onClick={() => void playback(r)}
                      >
                        {r.label}
                        {r.stale ? " · stale" : ""}
                      </button>
                    ))}
                  </div>
                ) : null;
              })}
              {play !== "idle" && (
                <>
                  <p>Scenario · {play}</p>
                  <button disabled={switching} onClick={() => void playback()}>
                    Reset scenario
                  </button>
                </>
              )}
              {play==="verified" && bridge.current && <PlaybackControls key="scenario" link={bridge.current} api={api} session={server.session} instance="scenario" prepare={()=>padding.beforeChange()}/>}
              {editing && selection.observation && targetLink() && <PlaybackControls key={selection.observation.target.instance} link={targetLink()!} api={api} session={server.session} instance={selection.observation.target.instance} prepare={()=>padding.beforeChange()}/>}
              {editing && selection.observation && (
                <button
                  onClick={async () => {
                    padding.invalidateHistoryTarget();
                    if (!(await padding.beforeChange())) return;
                    const target = selection.observation?.target.instance;
                    if (!target) return;
                    const result =
                      await bridge.current?.inspection.motion(target);
                    if (result?.ok) setMotion(result.value);
                    else fail("No supported animation on this element.");
                  }}
                >
                  {motion === "paused" ? "Resume motion" : "Pause motion"}
                </button>
              )}
            </>
          )}
          {!!view?.scenarios.length && <b>App scenarios</b>}
          {view?.scenarios.map((s, i) => (
            <button key={i} aria-pressed={s===lastRoute.current} onClick={() => navigate(s)}><FileText/>
              {s}
            </button>
          ))}
          <p>
            {server.owned
              ? "Started by Quil"
              : server.instrumented
                ? "External server · Quil plugin connected"
                : "External server. Rendering cannot be confirmed."}
          </p>
        </div>
        <div className="surface">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              navigate(input);
            }}
          >
            {!pagesVisible&&<button type="button" aria-label="Show pages" disabled={locked} onClick={()=>showPages(true)}><PanelLeftOpen/></button>}
            <input
              aria-label="Local route"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button>Go<ArrowRight/></button>
            {[390, 768, 1280].map((w) => (
              <button
                type="button"
                aria-pressed={width === w}
                key={w}
                onClick={() => void resizeViewport(w)}
              >
                {w===390?<Smartphone/>:w===768?<Tablet/>:<Monitor/>}{w}
              </button>
            ))}
            <input
              type="number"
              aria-label="Viewport width"
              min={240}
              max={3840}
              value={width}
              onChange={(e) => {
                void resizeViewport(e.target.valueAsNumber || 0);
              }}
              onBlur={() => setWidth((n) => Math.min(3840, Math.max(240, n)))}
            />
          </form>
          {reason && <div role="alert">{reason}</div>}
          <div className="viewport" ref={surface}>
            <div
              className="inspect-stage"
              style={{ width: viewportWidth * zoom }}
            >
              <iframe
                title="Imported application"
                key={version}
                ref={frame}
                style={{
                  width: viewportWidth,
                  transform: "scale(" + zoom + ")",
                }}
                sandbox="allow-scripts allow-same-origin allow-forms"
                referrerPolicy="no-referrer"
                src={server.origin + route}
                onLoad={loaded}
              />
              {!boards && ((editing && status === "Live") || padding.locked) && (
                <Outlines value={editing && status === "Live" ? selection : emptySelection} zoom={zoom} onPoint={point} padding={padding} />
              )}
            </div>
          </div>
        </div>
        {!boards && panel}
      </section>
    </dialog>
  );
}
