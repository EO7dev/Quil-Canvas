import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { Sheet } from "./Workspace";
import { sourceRequest } from "../engine/inspection/component-tools";
import type { connectFrame } from "../engine/runtime/frame";
import type {
  StudioRuntime,
  SessionId,
} from "../../contracts/Quil-Engine-Contract";
import "./globals.css";

const schema = z.object({
  id: z.string(),
  name: z.string(),
  value: z.string(),
  file: z.string(),
  line: z.number(),
  token: z.boolean(),
  section: z.string(),
  scope: z.string(),
  refs: z.array(z.string()),
  fallbackRefs:z.array(z.string()).optional(),
  reason:z.string().optional(),
  variants: z.number(),
  format: z.string(),
  extractable:z.boolean().optional(),
  inference:z.string().optional(),
  owner: z.string().optional(),
  revision: z.string().length(64).optional(),
  impact: z
    .object({
      sites: z.array(z.string()),
      limited: z.boolean(),
      count: z.number(),
      fallbacks:z.int().nonnegative().optional(),
      cyclic:z.boolean().optional(),
    })
    .optional(),
});
type Row = z.infer<typeof schema> & { count?: number; selected?: boolean };
type Link = ReturnType<typeof connectFrame>;
export type GlobalBoard={key:string;label:string;link:Link};
type BoardProof=GlobalBoard&{changed:number;total:number;lower:number;assessed:number;signature:string;beforeSignature:string;effects:number[];opaqueSheets:number};
type GlobalEdit = {name:string;scope:string;value:string;next:string;owner:string;revision:string;nextRevision:string;extraction?:boolean;insert?:boolean};
type Review = {
  ticket: string;
  link: Link;
  changed: number;
  total: number;
  signature: string;
  lower: number;
  assessed: number;
  edits: GlobalEdit[];
  boards: GlobalBoard[];
  proofs: BoardProof[];
  extraction?:boolean;
};
export type GlobalHistory = { undo?: string; redo?: string; pending?: string; proof?: Review; proofLabel?:string; evidence?:Map<string,Review>;pendingProof?:Review;pendingIntent?:"commit"|"undo"|"redo";cleanup?:GlobalBoard[] };
const sample = z.object({
  name: z.string().max(48),
  value: z.string().max(160),
  count: z.int().positive(),
  selected: z.boolean(),
});
const sections = [
  "All",
  "Colours",
  "Typography",
  "Spacing",
  "Sizing",
  "Borders",
  "Effects",
  "Motion",
  "Themes",
  "Other",
];
function readableName(name:string) {
  const words=name.replace(/^--/, "").replace(/-/g," ");
  return words ? words.charAt(0).toUpperCase()+words.slice(1) : name;
}
const evidenceLabels:Record<string,string>={Source:"All source styles",Declared:"Shared styles (tokens)",Observed:"Rendered values",Repeated:"Repeated source values"};
function comparableValue(value:string){
  // Normalize only exact opaque hex/rgb equivalents. Equality is a search
  // suggestion, not evidence that a declaration controls a selected element.
  const h=/^#([a-f0-9]{3}|[a-f0-9]{6})$/i.exec(value);
  if(h){const hex=h[1].length===3?[...h[1]].map(x=>x+x).join(""):h[1];return "rgb("+[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)).join(", ")+")";}
  return value.trim();
}
function observedSection(k: string) {
  if (/color|fill|stroke/.test(k)) return "Colours";
  if (/font|line|letter/.test(k)) return "Typography";
  if (/gap|margin|padding/.test(k)) return "Spacing";
  if (/width|height/.test(k)) return "Sizing";
  if (/radius/.test(k)) return "Borders";
  return k.includes("duration") ? "Motion" : "Effects";
}
async function guest(link: Link | null, input: Record<string, unknown>) {
  if (!link || link.expired()) throw Error("Open a live artboard first.");
  const r = await link.inspection.globals(input);
  if (!r.ok) throw Error(r.error.code);
  return r.value;
}
export function Globals({
  api,
  session,
  target,
  currentBoard,
  availableBoards,
  canExtract,
  nextProject,
  close,
  history,
  editable,
  observed,
  historyLocked,
}: {
  api: StudioRuntime;
  session: SessionId;
  target: () => Link | null;
  currentBoard:()=>GlobalBoard|null;
  availableBoards:()=>GlobalBoard[];
  canExtract:boolean;
  nextProject:boolean;
  close: () => void;
  history: GlobalHistory;
  editable: boolean;
  observed: boolean;
  historyLocked: boolean;
}) {
  const [rows, setRows] = useState<Row[]>([]),
    [samples, setSamples] = useState<Row[]>([]),
    [coverage, setCoverage] = useState(""),
    [issue, setIssue] = useState("");
  const [section, filter] = useState(observed ? "All" : "Colours"),
    [mode, view] = useState(observed ? "Observed" : "Source"),
    [query, search] = useState(""),
    [limit, more] = useState(50);
  const [notice, say] = useState(""),
    [busy, wait] = useState(true),
    [focus, select] = useState<Row>(),
    [draft, edit] = useState<Record<string, string>>({}),
    [review, setReview] = useState<Review>(),
    [compare,setCompare]=useState(false),
    [cleanup,setCleanup]=useState(false),
    [extractName,setExtractName]=useState(""),
    [extractIds,setExtractIds]=useState<string[]>([]),
    [extractFile,setExtractFile]=useState("");
  const lastRow = useRef<string>("");
  const listRef = useRef<HTMLDivElement>(null);
  const revision = useRef(""),
    lease = useRef<Review | undefined>(undefined),
    alive = useRef(false),
    operation = useRef(0);
  const source = (input: Parameters<typeof sourceRequest>[2]) =>
    sourceRequest(api, session, input);
  async function load() {
    const id = ++operation.current;
    const list: Row[] = [];
    let version: string | undefined;
    setSamples([]);
    setCoverage("No live sample");
    select(undefined);
    edit({});
    setRows([]);
    setIssue("");
    do {
      const result = await source({
        op: "globals",
        start: list.length,
        limit: list.length ? 1000 : 100,
        version,
      });
      if (id !== operation.current) return;
      if (result.state !== "indexed") throw Error("Unsupported connector");
      version = result.version;
      revision.current = version;
      if(!list.length&&result.globalHistory&&!history.pending){history.undo=result.globalHistory.undo;history.redo=result.globalHistory.redo;if(result.globalHistory.stale)say("Source changed since the last global edit. Earlier history is unavailable until the original revision is restored.");}
      list.push(...result.rows.map((r) => schema.parse(r)));
      if (list.length === result.rows.length) setRows([...list]);
      if (result.issues.length)
        setIssue(
          "Partial inventory · " +
            result.issues[0].reason +
            " · " +
            result.issues[0].file,
        );
      if (list.length >= result.total || !result.rows.length) break;
    } while (list.length < 25000);
    setRows(list);
    if (!list.some((r) => r.section === "Colours") && section === "Colours")
      filter("All");
    const link = target();
    try {
      const x = z
        .object({
          rows: z.array(sample).max(1200),
          width: z.number(),
          limited: z.boolean(),
        })
        .parse(await guest(link, { op: "observe" }));
      if (link !== target() || id !== operation.current) return;
      setCoverage(
        x.width + "px · " + (x.limited ? "bounded sample + selection" : "mounted sample"),
      );
      setSamples(
        x.rows
          .map((r, i) => ({
            ...r,
            id: "sample" + i,
            file: "",
            line: 0,
            scope: "Computed",
            token: false,
            format: "",
            section: observedSection(r.name),
            variants: 0,
            refs: [],
          }))
          .sort(
            (a, b) =>
              Number(b.selected) - Number(a.selected) || b.count - a.count,
          ),
      );
    } catch {
      setCoverage("Live sample unavailable");
    }
  }
  async function run(fn: () => Promise<void>) {
    wait(true);
    say("");
    try {
      await fn();
    } catch (e) {
      const reason =
        (e as { code?: string })?.code ??
        (e instanceof Error ? e.message : "Unavailable");
      say(
        reason === "STALE_REVISION"
          ? "Source changed. Refresh and review again."
          : reason === "UNVERIFIED"
            ? "No immediate change could be confirmed on this board. Wait for the page to finish loading, then preview again or choose a board that uses this style."
            : reason === "PROJECT_LIMIT"
              ? "This artboard exceeds the safe preview size. Open a smaller page or browse source styles only."
            : reason === "AMBIGUOUS_SOURCE"
              ? "No unique matching rule on this board."
              : reason,
      );
    } finally {
      wait(false);
    }
  }
  async function cancel() {
    const item = lease.current;
    if (!item) return;
    let failed = false;
    const discards=await Promise.allSettled(item.boards.map(b=>guest(b.link,{op:"discard",ticket:item.ticket})));
    if(discards.some(x=>x.status==="rejected"))failed=true;
    try { await source({op:"cancel",token:item.ticket}); } catch (error) {
      if ((error as {code?:string}).code!=="STALE_TARGET") failed=true;
    }
    if(failed) {
      history.cleanup=item.boards;lease.current=undefined;
      if(alive.current){setReview(undefined);setCleanup(true);say("Preview cleanup could not be confirmed. Refresh the live board before editing.");}
      throw Error("Preview cleanup could not be confirmed. Refresh the live board before editing.");
    }
    if(lease.current===item)lease.current=undefined;
    if(alive.current)setReview(undefined);
  }
  useEffect(() => {
    alive.current = true;
    if(history.cleanup?.some(b=>resolveBoard(b)===b.link)){setCleanup(true);say("Preview cleanup was not confirmed. Reload the affected live boards before editing.");}else{delete history.cleanup;}
    void run(load);
    return () => {
      alive.current = false;
      operation.current++;
      void cancel().catch(()=>{});
    };
  }, []);
  useEffect(()=>{setExtractName("");setExtractIds([]);setExtractFile("");},[focus?.id]);
  const candidates=useMemo(()=>mode==="Repeated"&&focus?rows.filter(r=>r.extractable&&r.name===focus.name&&r.value===focus.value).slice(0,32):[],[mode,focus,rows]);
  const extractionAvailable=canExtract&&candidates.length>=2;
  const extractionFiles=[...new Set(candidates.filter(r=>extractIds.includes(r.id)).map(r=>r.file))];
  const extractionDestination=extractionFiles.includes(extractFile)?extractFile:extractionFiles[0];
  const group = rows.filter(
    (r) => r.token && r.name === focus?.name && r.format,
  );
  const changes = group.filter(
    (r) => draft[r.id] !== undefined && draft[r.id] !== r.value,
  );
  function comparedBoards(){
    const current=currentBoard();
    if(!current)return [];
    return compare?[current,...availableBoards().filter(b=>b.key!==current.key)].slice(0,3):[current];
  }
  function resolveBoard(board:GlobalBoard){
    const current=currentBoard();
    if(current?.key===board.key)return current.link;
    return availableBoards().find(b=>b.key===board.key)?.link??null;
  }
  const reviewCurrent=(item:Review)=>item.boards.every(b=>resolveBoard(b)===b.link&&!b.link.expired());
  // HMR may invalidate CSSOM ownership without unmounting the sheet.
  useEffect(() => {
    if (!review || busy) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function validate(item: Review) {
      try {
        if (!editable || !reviewCurrent(item)) throw Error("Changed context");
        await Promise.all(item.boards.map(b=>guest(b.link,{op:"valid",ticket:item.ticket})));
        if (!stopped) timer = setTimeout(() => void validate(item), 800);
      } catch {
        if (!stopped && lease.current === item)
          void run(async () => {
            await cancel();
            say("Source changed or preview expired. Refresh and review again.");
          });
      }
    }
    timer = setTimeout(() => void validate(review), 500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [review, busy, editable]);
  async function preview(extraction=false) {
    const boards=comparedBoards();
    const link=boards[0]?.link;
    if(cleanup)throw Error("Reload the affected live boards before editing.");
    if (!link) throw Error("Choose a live artboard first.");
    const plan=await source(extraction?{op:"plan",globals:true,version:revision.current,extract:{name:extractName,ids:extractIds,destination:extractionDestination}}:{
      op:"plan",globals:true,version:revision.current,edits:changes.map(r=>({scope:"token",action:"set",id:r.id,value:draft[r.id]})),
    });
    if(plan.state!=="planned")throw Error("Plan unavailable");
    const ticket=plan.token,verifiedEdits:GlobalEdit[]=[];
    if(extraction){
      if(!plan.extraction||plan.extraction.length!==extractIds.length+1){await source({op:"cancel",token:ticket});throw Error("Extraction is unavailable on this connector.");}
      verifiedEdits.push(...plan.extraction);
    }else for(const row of changes){
      const hash=plan.globalRevisions?.find(x=>x.file===row.file);
      if(!hash||!row.owner||hash.before!==row.revision){await source({op:"cancel",token:ticket});throw Error("This connector cannot prove the matching source revision. Refresh or update it.");}
      verifiedEdits.push({name:row.name,scope:row.scope,value:row.value,next:draft[row.id],owner:row.owner,revision:hash.before,nextRevision:hash.after});
    }
    lease.current = {
      ticket,
      link,
      changed: 0,
      total: 0,
      signature: "",
      lower: 0,
      assessed: 0,
      edits: verifiedEdits,
      boards,proofs:[],extraction,
    };
    try {
      const item=lease.current;
      if(!alive.current||!item||!reviewCurrent(item))throw Error("Board changed");
      const impactSchema=z.object({changed:z.int().nonnegative(),total:z.int().positive(),signature:z.string().length(64),beforeSignature:z.string().length(64),lower:z.int().nonnegative(),assessed:z.int().nonnegative(),effects:z.array(z.int().nonnegative()).length(verifiedEdits.length),opaqueSheets:z.int().nonnegative().max(512).default(0)});
      // Wait for all replies before discarding any successful lease.
      const results=await Promise.allSettled(boards.map(async b=>({...b,...impactSchema.parse(await guest(b.link,{op:"preview",ticket,edits:verifiedEdits,allowUnchanged:boards.length>1,extraction}))})));
      const rejected=results.find(x=>x.status==="rejected");
      if(rejected?.status==="rejected")throw rejected.reason;
      const proofs=results.flatMap(x=>x.status==="fulfilled"?[x.value]:[]);
      if(!alive.current||!reviewCurrent(item))throw Error("Board changed");
      if(extraction?proofs.some(p=>p.changed!==0):(verifiedEdits.some((_,i)=>!proofs.some(p=>p.effects[i]>0))||!proofs.some(p=>p.changed>0)))throw Error(extraction?"The extraction changed the rendered sample. Nothing was saved.":"UNVERIFIED");
      const sum=(key:"changed"|"total"|"lower"|"assessed")=>proofs.reduce((n,b)=>n+b[key],0);
      setReview(lease.current={...item,proofs,changed:sum("changed"),total:sum("total"),lower:sum("lower"),assessed:sum("assessed"),signature:proofs[0].signature});
    } catch (e) {
      await cancel();
      throw e;
    }
  }
  function reverseProof(proof:Review):Review{
    return {...proof,edits:proof.edits.map(e=>({...e,value:e.next,next:e.value,revision:e.nextRevision,nextRevision:e.revision})),proofs:proof.proofs.map(p=>({...p,signature:p.beforeSignature,beforeSignature:p.signature}))};
  }
  async function save(op: "commit" | "undo" | "redo" | "status") {
    const token =
      op === "commit"
        ? review?.ticket
        : op === "status"
          ? history.pending
          : history[op];
    if (!token) return;
    if (op === "commit") {
      if (!review || lease.current !== review)
        throw Error("Source changed. Review again.");
      try {
        if (!editable || !reviewCurrent(review))throw Error("Board changed");
        const finished=await Promise.allSettled(review.boards.map(b=>guest(b.link,{op:"finish",ticket:token})));
        if(finished.some(x=>x.status==="rejected"))throw Error("One board changed. Review again.");
      } catch (e) {
        await cancel();
        throw e;
      }
      lease.current = undefined;
      setReview(undefined);
    }
    if(op!=="status"){history.pendingProof=op==="commit"?review:history.evidence?.get(token);history.pendingIntent=op;}
    history.pending = token;
    let result;
    try {
      result = await source(
        op === "status" ? { op, token,globals:true } : { op, token, confirm: true,globals:true },
      );
    } catch (e) {
      if (
        op !== "status" &&
        ["STALE_REVISION", "INVALID_INPUT", "STALE_TARGET"].includes(
          (e as { code?: string }).code ?? "",
        )
      )
        {history.pending = undefined;delete history.pendingProof;delete history.pendingIntent;}
      throw e;
    }
    if(result.state==="unchanged"){delete history.pending;delete history.pendingIntent;delete history.pendingProof;say("No change from that save. Review the refreshed source before trying again.");await load();return;}
    if (result.state !== "saved")
      throw Error("Check transaction status before continuing.");
    Object.assign(history, {
      undo: result.undo,
      redo: result.redo,
      pending: undefined,
    });
    const intent=history.pendingIntent??op;
    const proof=history.pendingProof;
    delete history.pendingProof;delete history.pendingIntent;
    const label=intent==="undo"?"Undone":intent==="redo"?"Redone":"Saved";
    let message=label+" · render unverified";
    history.proof=proof;history.proofLabel=label;
    if(proof){
      history.evidence??=new Map();
      const reverseToken=intent==="undo"?result.redo:result.undo;
      if(reverseToken)history.evidence.set(reverseToken,reverseProof(proof));
      while(history.evidence.size>40)history.evidence.delete(history.evidence.keys().next().value!);
      // A durable write may precede the compiler's new generation by
      // several seconds on Tailwind and Next. Recheck the receipt's render
      // without issuing another mutation. A deadline keeps it bounded.
      say("Source written. Checking the live result…");
      // Next rebuilds can replace the entire compiler and iframe. Once
      // the first sample matches, confirm the second without a long backoff.
      const deadline=performance.now()+(nextProject ? 30000 : 12000);
      // Hot reload can briefly expose the expected CSS before replacing it.
      // Require two independently settled samples from the current boards.
      let previous: Link[] | undefined;
      for(let attempt=0;performance.now()<deadline;attempt++){
        await new Promise(done=>setTimeout(done,Math.min(previous ? 160 : 1200,120+attempt*200,Math.max(0,deadline-performance.now()))));
        if(!alive.current||performance.now()>=deadline)break;
        try{
          const links = proof.proofs.map(b => {
            const link = resolveBoard(b);
            if (!link) throw Error("UNVERIFIED");
            return link;
          });
          const checks=await Promise.all(proof.proofs.map(async (b, i)=>{
            const link=links[i];
            if(intent==="commit"&&link===b.link)try{await guest(link,{op:"verify",ticket:token});return "mounted";}catch{}
            const observed=z.object({signature:z.string().length(64)}).parse(await guest(link,{op:"resample",edits:proof.edits}));
            if(observed.signature!==b.signature)throw Error("UNVERIFIED");return "resampled";
          }));
          if (!alive.current || performance.now() >= deadline ||
              proof.proofs.some((b,i) => resolveBoard(b) !== links[i])) {
            previous = undefined;
            continue;
          }
          if (!previous || links.some((link,i) => previous?.[i] !== link)) {
            previous = links;
            continue;
          }
          message=label+(checks.every(x=>x==="mounted")?" · mounted sample matches preview":" · resampled styles match reviewed result");break;
        }catch{ previous = undefined; }
      }
    }
    say(message);
    try {await load();}catch {say(message+" · inventory needs refresh");}
  }
  async function checkRender() {
    const proof=history.proof;
    if(!proof) throw Error("No saved preview to compare.");
    const checks=await Promise.all(proof.proofs.map(async b=>{
      const result=z.object({signature:z.string().length(64)}).parse(await guest(resolveBoard(b),{op:"resample",edits:proof.edits}));
      return result.signature===b.signature;
    }));
    if(!checks.every(Boolean))throw Error("Saved · render differs from the reviewed preview. Check the board or undo the edit.");
    say((history.proofLabel??"Saved")+" · resampled styles match reviewed result");
  }
  const indexed = useMemo(() => {
    const values = mode === "Observed" ? samples : rows;
    const found = new Map<string, Row>();
    for (const r of values) {
      if (
        section === "Themes"
          ? !r.token
          : section !== "All" && r.section !== section
      )
        continue;
      if (
        section === "Themes" &&
        r.variants < 2 &&
        !/dark|light|theme|prefers-color-scheme/i.test(r.scope)
      )
        continue;
      if (mode === "Declared" && !r.token) continue;
      if (mode === "Repeated") {
        if (r.token || r.refs.length) continue;
        const k = JSON.stringify([r.name, r.value]);
        const prev = found.get(k);
        if (prev) prev.count = (prev.count ?? 1) + 1;
        else found.set(k, { ...r, count: 1 });
      } else found.set(r.id, r);
    }
    return [...found.values()]
      .filter((r) => mode !== "Repeated" || (r.count ?? 0) >= 2)
      .sort((a, b) => Number(b.token) - Number(a.token))
      .map((row) => ({
        row,
        text: [row.name, row.value, row.scope, row.file, ...row.refs]
          .join(" ")
          .toLowerCase(),
      }));
  }, [samples, rows, mode, section]);
  const shown = useMemo(() => {
    const term = query.trim().toLowerCase();
    return indexed
      .filter((entry) => entry.text.includes(term))
      .map((entry) => entry.row);
  }, [indexed, query]);
  useEffect(() => {
    more(50);
    listRef.current?.scrollTo(0, 0);
  }, [query, mode, section]);
  useEffect(() => {
    if (focus || !lastRow.current) return;
    const item = Array.from(
      listRef.current?.querySelectorAll("button") ?? [],
    ).find((b) => b.dataset.row === lastRow.current);
    item?.focus();
    lastRow.current = "";
  }, [focus]);
  return (
    <Sheet
      title="Globals"
      close={() => {
        if (busy && (review || history.pending)) return;
        if (review) void run(cancel);
        else if (!history.pending) close();
        else if (!busy) close();
      }}
    >
      <div className="qglobals" aria-busy={busy}>
        <div className="qbetween">
          <small>{coverage}</small>
          {!review && (
            <div>
              {history.pending ? (
                <button
                  disabled={busy}
                  onClick={() => void run(() => save("status"))}
                >
                  Check save
                </button>
              ) : (
                <>
                  {history.undo && (
                    <button
                      disabled={busy || historyLocked || cleanup}
                      onClick={() => void run(() => save("undo"))}
                    >
                      Undo global
                    </button>
                  )}
                  {history.redo && (
                    <button
                      disabled={busy || historyLocked || cleanup}
                      onClick={() => void run(() => save("redo"))}
                    >
                      Redo global
                    </button>
                  )}
                  {history.proof&&<button disabled={busy||historyLocked} onClick={()=>void run(checkRender)}>Check render</button>}
                  <button disabled={busy} onClick={() => void run(load)}>
                    Refresh globals
                  </button>
                </>
              )}
            </div>
          )}
        </div>
        {cleanup&&<small role="alert">Reload affected live boards before editing; cleanup was not confirmed.</small>}
        {issue && <small>{issue}</small>}
        <span role="status">{notice || (busy ? "Working…" : "")}</span>
        {focus ? (
          <>
            {!review && (
              <button
                disabled={busy}
                onClick={() => {
                  select(undefined);
                  edit({});
                  say("");
                }}
              >
                ‹ Back to {section}
              </button>
            )}
            <small>{mode==="Observed"?"Rendered here":focus.token?"Shared style · source definition":focus.inference==="unknown"?"Runtime value · needs live evidence":focus.inference?"Source candidate · not confirmed rendered":"Source style"}</small>
            <strong className="qglobal-title">{readableName(focus.name)}</strong>
            <code>{focus.name}</code>
            <code>{focus.value}</code>
            {focus.section === "Typography" && (
              <div
                className="qspecimen"
                style={{
                  fontSize:
                    focus.name === "font-size" &&
                    /^([0-9.]+)(px|rem|em)$/.test(focus.value)
                      ? "clamp(10px," + focus.value + ",54px)"
                      : 24,
                  fontWeight:
                    focus.name === "font-weight" && /^\d+$/.test(focus.value)
                      ? Number(focus.value)
                      : 500,
                }}
              >
                Ag 0123 <small>Scale sample in Studio type</small>
              </div>
            )}
            <small>
              {focus.scope} {focus.file && " · Defined in " + focus.file + ":" + focus.line}
            </small>
            {focus.refs.map((ref, i) => (
              <button
                key={i}
                onClick={() => {
                  select(undefined);
                  edit({});
                  view("Declared");
                  filter("All");
                  search(ref);
                }}
              >
                Find {ref}
              </button>
            ))}
            {focus.impact && (
              <details>
                <summary>
                  {focus.impact.count}
                  {focus.impact.limited ? "+" : ""} possible references ·{" "}
                  {focus.variants} definitions
                </summary>
                {focus.impact.fallbacks? <small>{focus.impact.fallbacks} fallback references may be inactive.</small>:null}
                {focus.impact.cyclic&&<small>Possible circular alias. Editing is unavailable.</small>}
                {focus.impact.sites.map((s, i) => (
                  <small key={i}>{s}</small>
                ))}
              </details>
            )}
            {mode==="Observed"&&(()=>{const matches=rows.filter(r=>r.section===focus.section&&comparableValue(r.value)===comparableValue(focus.value)).slice(0,12);return matches.length?<details open><summary>Matching source values · not confirmed linked</summary>{matches.map(r=><button key={r.id} onClick={()=>{view("Source");select(r);edit({});say("");}}>{readableName(r.name)} · {r.name} · {r.file}:{r.line}</button>)}</details>:<small>No exact matching source value in this inventory.</small>;})()}
            {mode === "Repeated" &&
              !extractionAvailable&&rows
                .filter((r) => r.name === focus.name && r.value === focus.value)
                .slice(0, 50)
                .map((r) => (
                  <small key={r.id}>
                    {r.file}:{r.line} · {r.scope}
                  </small>
                ))}
            {(focus.format || extractionAvailable || review?.extraction) && (editable || review) && !history.pending ? (
              <>
                {review ? (
                  <>
                    <b>
                      {review.extraction?"Preview · no visible changes in sampled elements":`Preview · ${review.changed} of ${review.total} nodes changed`}
                    </b>
                    {review.proofs.map(b=><small key={b.key}>{b.label} · {b.changed} elements changed</small>)}
                    {review.proofs.some(b=>b.opaqueSheets>0)&&<small role="note">Some external stylesheets could not be inspected. The source rule is verified; only the visible sample was checked.</small>}
                    {review.extraction?review.edits.map((r,i)=><code key={i}>{r.scope} · {r.name} · {r.value||"new"} → {r.next}</code>):changes.map((r) => (
                      <code key={r.id}>
                        {r.file}:{r.line} {r.scope} · {r.value} → {draft[r.id]}
                      </code>
                    ))}
                    <small>
                      {review.boards.length===1?"Only this board was checked.":"Only these artboards were checked."} Other pages, screen sizes and theme variants may change.
                      {review.assessed
                        ? " Text contrast fell on " +
                          review.lower +
                          " of " +
                          review.assessed +
                          " measurable changed nodes."
                        : " Text contrast not assessed."}
                    </small>
                    <button
                      disabled={busy || !editable}
                      className="qprimary"
                      onClick={() => void run(() => save("commit"))}
                    >
                      Apply globals
                    </button>
                    <button disabled={busy} onClick={() => void run(cancel)}>
                      Discard preview
                    </button>
                  </>
                ) : extractionAvailable ? (
                  <>
                    <strong>Create a shared style</strong>
                    <small>Choose the source styles to link. Identical appearance does not mean they should share a style.</small>
                    <label>Token name (CSS variable)<input aria-label="New shared style name" placeholder="--brand-text" value={extractName} onChange={e=>setExtractName(e.target.value)}/></label>
                    {candidates.map(r=><label className="qglobal-compare" key={r.id}><input type="checkbox" aria-label={`Link ${r.scope} at line ${r.line} in ${r.file}`} checked={extractIds.includes(r.id)} onChange={e=>setExtractIds(v=>e.target.checked?[...v,r.id]:v.filter(id=>id!==r.id))}/>{r.scope} · {r.file}:{r.line}</label>)}
                    {extractionFiles.length>1&&<label>Define shared style in<select aria-label="Shared style file" value={extractionDestination} onChange={e=>setExtractFile(e.target.value)}>{extractionFiles.map(file=><option key={file}>{file}</option>)}</select></label>}
                    <small>{extractIds.length} selected · preview must preserve every sampled rendered value.</small>
                    <button className="qprimary" disabled={busy||cleanup||extractIds.length<2||!/^--[a-z][a-z0-9-]{1,63}$/.test(extractName)} onClick={()=>void run(()=>preview(true))}>Review shared style</button>
                  </>
                ) : (
                  <>
                    {group.map((r) => (
                      <label key={r.id}>
                        {r.scope} · {r.file}:{r.line}
                        {r.section==="Colours"&&<span className="qglobal-swatch" style={{backgroundColor:draft[r.id]??r.value}} aria-label="Color preview"/>}
                        {r.format==="hex"&&r.value.length===7&&<input type="color" aria-label={"Choose color for "+r.scope} value={/^#[a-f0-9]{6}$/i.test(draft[r.id]??r.value)?draft[r.id]??r.value:r.value} onChange={e=>edit({...draft,[r.id]:e.target.value})}/>}
                        <input
                          aria-label={r.scope + " " + r.name}
                          value={draft[r.id] ?? r.value}
                          onChange={(e) =>
                            edit({ ...draft, [r.id]: e.target.value })
                          }
                        />
                      </label>
                    ))}
                    <small>
                      Keep the same color notation or unit. Review only the definitions you changed.
                    </small>
                    {availableBoards().length>1&&<label className="qglobal-compare"><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/> Compare up to three live artboards</label>}
                    {compare&&comparedBoards().map(b=><small key={b.key}>{b.label}</small>)}
                    <button
                      className="qprimary"
                      disabled={busy || cleanup || !changes.length}
                      onClick={() => void run(()=>preview())}
                    >
                      Preview changes
                    </button>
                  </>
                )}
              </>
            ) : (
              <small>
                {focus.format && !editable
                  ? "Switch to Edit to preview changes."
                  : focus.reason??"Read only · editing requires a supported shared value with a matching live rule."}
              </small>
            )}
          </>
        ) : (
          <>
            <input
              type="search"
              aria-label="Search globals"
              placeholder="Search names, values or files"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <div className="qbetween">
              <select
                aria-label="Category"
                value={section}
                onChange={(e) => filter(e.target.value)}
              >
                {sections.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select
                aria-label="Evidence"
                value={mode}
                onChange={(e) => view(e.target.value)}
              >
                {["Source", "Declared", "Observed", "Repeated"].map((s) => (
                  <option key={s} value={s}>{evidenceLabels[s]}</option>
                ))}
              </select>
              <small>{shown.length} results</small>
            </div>
            <div className="qlist" ref={listRef}>
              {shown.slice(0, limit).map((r) => (
                <button
                  key={r.id}
                  data-row={r.id}
                  onClick={() => {
                    lastRow.current = r.id;
                    select(r);
                    say("");
                  }}
                >
                  {r.section === "Colours" &&
                  /^(#|rgb|hsl|oklch)/i.test(r.value) ? (
                    <i style={{ backgroundColor: r.value }} />
                  ) : (
                    <b>
                      {r.section === "Typography" ? "Ag" : r.token ? "◇" : "·"}
                    </b>
                  )}
                  <span>
                    {readableName(r.name)}
                    <small>{r.name}{" · "}
                      {r.selected ? "Selected · " : ""}
                      {r.count
                        ? r.count + (mode === "Observed" ? " rendered" : " sites")
                        : r.scope}{r.inference?" · "+(r.inference==="unknown"?"unresolved":"candidate"):""}
                    </small>
                  </span>
                  <code>{r.value}</code>
                </button>
              ))}
              {!shown.length && !busy && (
                <small>
                  {rows.length
                    ? "No matching styles. Try another filter."
                    : "No supported declarations available."}
                </small>
              )}
              {shown.length > limit && (
                <button onClick={() => more(limit + 50)}>Show more</button>
              )}
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
