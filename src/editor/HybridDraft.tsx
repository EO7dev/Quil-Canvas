import { useEffect, useRef, useState } from "react";
import { appearance } from "../engine/commands/appearance.mjs";
import { SIZE_PROPERTIES } from "../engine/commands/spacing.mjs";
import type {
  HybridReview,
  StudioRuntime,
  SessionId,
} from "../../contracts/Quil-Engine-Contract";

type Item =
  | { property: string; value: string | number }
  | { property: string; protect: true };
type Review = Extract<HybridReview, { draft: string }>;
type Props = {
  apply?: (ref:{draft:string;version:string;digest:string},property:string)=>Promise<string|undefined>;
  send: NonNullable<StudioRuntime["hybrid"]>;
  session: SessionId;
  instance: string;
  site: string | null;
  project: string;
  disabled: boolean;
};

export function HybridDraft({
  send,
  apply,
  session,
  instance,
  site,
  project,
  disabled,
}: Props) {
  // Session storage contains explicit suggestions only. No host handles, source,
  // agent messages or scope approvals survive a remount.
  const storageKey = site ? "quil.draft.v1." + project + "." + site : null;
  const [remembered, setRemembered] = useState(() => {
    try {
      return !!storageKey && !!sessionStorage.getItem(storageKey);
    } catch {
      return false;
    }
  });
  const [property, setProperty] = useState("width"),
    [raw, setRaw] = useState("");
  const [history, setHistory] = useState<Item[][]>([[]]);
  const [kind, setKind] = useState("empty");
  const [scope, setScope] = useState("instance");
  const [review, setReview] = useState<Review>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const alive = useRef(true),
    current = useRef<string | undefined>(undefined);
  const items = history[history.length - 1];
  const value = appearance.input(property, raw) ?? NaN;
  function discard() {
    const draft = current.current;
    current.current = undefined;
    if (draft) void send(session, JSON.stringify({ action: "discard", draft }));
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      discard();
    };
  }, [session, instance]);
  function clear() {
    discard();
    setReview(undefined);
    setMessage("");
  }
  function remember() {
    if (!storageKey) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(items));
      setRemembered(true);
      setMessage("Suggestions saved for this tab only.");
    } catch {
      setMessage("Tab storage unavailable.");
    }
  }
  function restore() {
    if (!storageKey) return;
    try {
      const text = sessionStorage.getItem(storageKey);
      if (!text || text.length > 2048) throw Error();
      const list = JSON.parse(text);
      if (
        !Array.isArray(list) ||
        !list.length ||
        list.length > 6 ||
        new Set(list.map((i) => i.property)).size !== list.length ||
        !list.every(
          (i) =>
            [...SIZE_PROPERTIES, ...appearance.properties].includes(
              i.property,
            ) &&
            ((Object.keys(i).sort().join() === "property,protect" &&
              i.protect === true) ||
              (Object.keys(i).sort().join() === "property,value" &&
                appearance.validCommandValue(i.property, i.value))),
        )
      )
        throw Error();
      clear();
      setScope("instance");
      setHistory([[], list]);
      setMessage(
        "Review this selection and scope. Protected values will be captured again.",
      );
    } catch {
      setMessage("Saved suggestions are invalid or unavailable.");
    }
  }
  function forget() {
    clear();
    setHistory([[]]);
    setRaw("");
    try {
      if (storageKey) sessionStorage.removeItem(storageKey);
      setRemembered(false);
    } catch {
      setMessage("Unable to clear tab storage.");
    }
  }
  async function request(action: string) {
    setBusy(true);
    setMessage("");
    const input =
      action === "prepare"
        ? { action, instance, scope, intents: items }
        : {
            action,
            draft: review?.draft,
            version: review?.version,
            ...(action === "approve" ? { digest: review?.digest } : {}),
            ...(action === "preview" ? { property } : {}),
            ...(action === "plan" ? { kind, consent: true } : {}),
            ...(action === "share" ? { consent: true } : {}),
          };
    try {
      const reply = await send(session, JSON.stringify(input));
      if (!alive.current) {
        if (reply.ok && "draft" in reply.value) {
          current.current = reply.value.draft;
          discard();
        }
        return;
      }
      if (!reply.ok) {
        if (reply.error.code !== "BUSY") clear();
        setMessage(reply.error.message + " " + reply.error.nextAction);
      } else if ("draft" in reply.value) {
        current.current = reply.value.draft;
        setReview(reply.value);
      } else {
        current.current = undefined;
        setReview(undefined);
        setMessage("Sample ended. Check the draft again before sharing.");
      }
    } finally {
      setBusy(false);
    }
  }
  const [expired, setExpired] = useState(false);
  const sending=useRef(false);
  useEffect(()=>{
    setExpired(false);
    if(review?.phase!=="validated")return;
    const timer=setTimeout(()=>setExpired(true),Math.max(0,review.expires-Date.now()));
    return ()=>clearTimeout(timer);
  },[review]);
  const changed=review?.intents.filter(i=>i.route!=="protected")??[];
  const eligible=apply && review?.scope==="instance" && changed.length===1 &&
    review.spans?.length===1 && review.intents.every(i=>["width","height","padding","border-radius"].includes(i.property));
  async function save() {
    if(!apply||!eligible||!review?.digest||review.phase!=="validated"||disabled||busy||sending.current||
       expired||review.draft!==current.current)return;
    sending.current=true;
    setBusy(true);
    setMessage("");
    try {
      const reason=await apply({draft:review.draft,version:review.version,digest:review.digest},changed[0].property);
      if(!alive.current)return;
      discard();
      setReview(undefined);
      if(reason)setMessage(reason);
      else {
        setHistory([[]]);
        setRaw("");
      }
    } finally {
      sending.current=false;
      if(alive.current)setBusy(false);
    }
  }
  const editable = !busy && !disabled;
  return (
    <details className="hybrid-draft">
      <summary>Hybrid draft</summary>
      <p>Base style · Previews are temporary. Source changes require explicit approval.</p>
      <fieldset disabled={!editable}>
        <label>
          Draft scope{" "}
          <select
            value={scope}
            onChange={(e) => {
              clear();
              setScope(e.target.value);
            }}
          >
            <option value="instance">This instance</option>
            <option value="page">This page</option>
            <option value="global">Across the product</option>
          </select>
        </label>
        <label>
          Draft property{" "}
          <select
            value={property}
            onChange={(e) => {
              setProperty(e.target.value);
              setRaw("");
            }}
          >
            {[...SIZE_PROPERTIES, ...appearance.properties].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Draft value{" "}
          <input
            value={raw}
            placeholder={
              appearance.isAppearance(property) ? "CSS value" : "Whole pixels"
            }
            maxLength={64}
            onChange={(e) => setRaw(e.target.value)}
          />
        </label>
        <small>{appearance.hint(property)}</small>
        <button
          type="button"
          disabled={
            !appearance.validCommandValue(property, value) ||
            items.some((i) => i.property === property && "protect" in i) ||
            (items.length >= 6 && !items.some((i) => i.property === property))
          }
          onClick={() => {
            clear();
            setHistory([
              ...history.slice(-31),
              [
                ...items.filter((i) => i.property !== property),
                { property, value },
              ],
            ]);
          }}
        >
          Add to draft
        </button>
        <button
          type="button"
          disabled={
            items.some((i) => i.property === property) || items.length >= 6
          }
          onClick={() => {
            clear();
            setHistory([
              ...history.slice(-31),
              [...items, { property, protect: true }],
            ]);
          }}
        >
          Protect current value
        </button>
        {items.map((i) => (
          <p key={i.property}>
            {i.property} → {"protect" in i ? "keep current value" : i.value}
          </p>
        ))}
        <button
          type="button"
          disabled={history.length < 2}
          onClick={() => {
            clear();
            setHistory(history.slice(0, -1));
          }}
        >
          Undo draft change
        </button>
        {storageKey && (
          <button type="button" disabled={!items.length} onClick={remember}>
            Keep suggestions in this tab
          </button>
        )}
        {remembered && (
          <button type="button" onClick={restore}>
            Restore suggestions
          </button>
        )}
        <button
          type="button"
          disabled={!items.length}
          onClick={() => void request("prepare")}
        >
          Check draft
        </button>
        {review && (
          <>
            <p>
              {review.file} · {review.tag} · {review.phase}
            </p>
            {review.intents.map((i) => (
              <p key={i.property}>
                {i.property} · {i.initial} → {i.value} · {i.route}
              </p>
            ))}
            <small>
              Each change was simulated separately. Combined layout and other
              views are unchecked.
            </small>
            {["native", "prepared", "external-review"].includes(review.phase) &&
              items.some((i) => i.property === property && "value" in i) && (
                <button type="button" onClick={() => void request("preview")}>
                  Sample {property}
                </button>
              )}
            {review.phase === "native" && !eligible && (
              <p>
                Use the existing native controls to save individual changes.
              </p>
            )}
            {review.phase === "external-review" && (
              <p>
                Requires separate source review. No agent request was sent by
                this check.
              </p>
            )}
            {review.phase === "prepared" && (
              <>
                <p>
                  Share this file path, revision, tag, scope, values and
                  proposed source spans with the paired coding agent. Its
                  provider may receive this data.
                </p>
                <button
                  type="button"
                  disabled={!review.paired}
                  onClick={() => void request("share")}
                >
                  Share draft with agent
                </button>
                {!review.paired && <p>Connect the agent and check again.</p>}
              </>
            )}
            {["queued", "delivered", "review-only"].includes(review.phase) && (
              <button type="button" onClick={() => void request("review")}>
                Refresh proposal
              </button>
            )}
            {review.paired &&
              ["prepared", "native", "external-review"].includes(
                review.phase,
              ) && (
                <details>
                  <summary>Plan a separate change</summary>
                  <label>
                    Plan for{" "}
                    <select
                      value={kind}
                      onChange={(e) => setKind(e.target.value)}
                    >
                      {[
                        "loading",
                        "empty",
                        "error",
                        "success",
                        "interaction",
                        "component",
                        "style",
                      ].map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  <p>
                    Share the selected file path, revision, tag, scope and
                    values with the agent for an offline plan. Its provider may
                    receive these details.
                  </p>
                  <button type="button" onClick={() => void request("plan")}>
                    Request plan
                  </button>
                </details>
              )}
            {review.steps && (
              <>
                <p>
                  Agent suggestions for {review.kind}. Review separately.
                  Nothing has run.
                </p>
                <ol>
                  {review.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </>
            )}
            {review.spans && (
              <>
                {review.digest ? (
                  <p>
                    One instance at {review.viewport?.width} ×{" "}
                    {review.viewport?.height}. Other views are unchecked.
                  </p>
                ) : (
                  <p>
                    Review only. Branch behavior or combined layout remains
                    unverified.
                  </p>
                )}
                {review.spans.map((s) => (
                  <code
                    key={s.start}
                    style={{ display: "block", overflowWrap: "anywhere" }}
                  >
                    {s.start} · {JSON.stringify(s.expected)} →{" "}
                    {JSON.stringify(s.replacement)}
                  </code>
                ))}
                {review.phase === "validated" ? (
                  <>
                    <p role="status">
                      {expired ? "Validation expired. Check the draft again." :
                        eligible ? "Diff validated. Apply saves one file and adds one undo entry." :
                        "Validated for review only. This preview or change does not support Apply."}
                    </p>
                    {eligible && <button type="button" disabled={expired}
                      onClick={()=>void save()}>Apply reviewed change</button>}
                  </>
                ) : (
                  review.digest && (
                    <button
                      type="button"
                      onClick={() => void request("approve")}
                    >
                      Validate reviewed diff
                    </button>
                  )
                )}
              </>
            )}
          </>
        )}
      </fieldset>
      <button type="button" disabled={busy} onClick={forget}>
        Discard draft
      </button>
      <p role="status">{busy ? sending.current ? "Applying reviewed change…" : "Checking…" : message}</p>
    </details>
  );
}
