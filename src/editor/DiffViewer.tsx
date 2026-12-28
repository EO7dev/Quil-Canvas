import { useState } from "react";
import type { CodePatch, CodeRow } from "../../contracts/Quil-Engine-Contract";

function tokens(text: string) {
  return text
    .split(
      /("[^"\n]*"|'[^'\n]*'|\b(?:const|let|function|return|import|from|export|class|interface|type|true|false|null|new|default)\b|\b\d+(?:\.\d+)?(?:px|rem|em|%)?\b)/g,
    )
    .map((v, i) =>
      i % 2 ? (
        <span
          key={i}
          className={
            /^['"]/.test(v) ? "qcString" : /^\d/.test(v) ? "qcNumber" : "qcKey"
          }
        >
          {v}
        </span>
      ) : (
        v
      ),
    );
}
function Cell({ r, side }: { r: CodeRow; side: "old" | "next" }) {
  const old = side === "old",
    text = r[side],
    sign = old ? -1 : 1;
  if (text === undefined) return <div className="qcVoid" />;
  return (
    <div className={r.changed ? (old ? "qcDel" : "qcAdd") : "qcCtx"}>
      <span className="qcLine">{old ? r.a : r.b}</span>
      <b>{r.changed ? (old ? "−" : "+") : " "}</b>
      <code>
        {r.words
          ? r.words.map(([kind, v], i) =>
              kind === -sign ? null : kind === sign ? (
                <mark key={i}>{v.replace(/[\r\n]+$/, "")}</mark>
              ) : (
                tokens(v.replace(/[\r\n]+$/, ""))
              ),
            )
          : tokens(text.replace(/\r?\n$/, ""))}
        {r.changed &&
          (!text.endsWith("\n") ? (
            <small> No final newline</small>
          ) : text.endsWith("\r\n") ? (
            <small> CRLF</small>
          ) : null)}
      </code>
    </div>
  );
}
export function DiffViewer({
  patch,
  split,
}: {
  patch: CodePatch;
  split: boolean;
}) {
  const [offset, scroll] = useState(0);
  const rows = patch.rows.flatMap(
    (r): { r: CodeRow; side?: "old" | "next" }[] =>
      split || r.skip
        ? [{ r }]
        : r.changed && r.old !== undefined && r.next !== undefined
          ? [
              { r, side: "old" },
              { r, side: "next" },
            ]
          : [{ r, side: r.next === undefined ? "old" : "next" }],
  );
  const start = Math.min(
    Math.max(0, Math.floor(offset / 24) - 15),
    Math.max(0, rows.length - 100),
  );
  return (
    <div
      className="qcView"
      tabIndex={0}
      aria-label="Source differences"
      onScroll={(e) => scroll(e.currentTarget.scrollTop)}
    >
      <div
        style={{
          height: rows.length * 24,
          paddingTop: start * 24,
          boxSizing: "border-box",
        }}
      >
        {rows.slice(start, start + 130).map(({ r, side }, i) =>
          r.skip ? (
            <div className="qcSkip" key={start + i}>
              {r.skip} unchanged lines
            </div>
          ) : (
            <div key={start + i} className={split ? "qcSplit" : "qcInline"}>
              {side ? (
                <Cell r={r} side={side} />
              ) : (
                <>
                  <Cell r={r} side="old" />
                  <Cell r={r} side="next" />
                </>
              )}
            </div>
          ),
        )}
      </div>
    </div>
  );
}
