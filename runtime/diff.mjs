import { diffLines, diffWordsWithSpace } from "diff";

// Keep context small and preserve terminators (including CRLF and missing EOF newline).
export function compareText(before, after) {
  // Bound tokenization before constructing the edit graph, including newline floods.
  for (const text of [before, after]) {
    let count = 0;
    for (let i = 0; i < text.length; i++)
      if (text.charCodeAt(i) === 10 && ++count > 150000)
        return { limited: true, rows: [] };
  }
  const changes = diffLines(before, after, {
    timeout: 350,
    maxEditLength: 4000,
  });
  if (!changes) return { limited: true, rows: [] };
  let left = 1,
    right = 1,
    added = 0,
    removed = 0,
    bytes = 0,
    limited = false;
  const rows = [];
  function emit(row) {
    bytes += (row.old?.length ?? 0) + (row.next?.length ?? 0);
    if (rows.length >= 3000 || bytes > 400000) {
      limited = true;
      return;
    }
    rows.push(row);
  }
  const lines = (s) => s.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i];
    if (!c.added && !c.removed) {
      const context = lines(c.value);
      const start = i ? Math.min(3, context.length) : 0;
      const end =
        i === changes.length - 1
          ? context.length
          : Math.max(start, context.length - 3);
      for (let n = 0; n < context.length; n++) {
        if (n === start && end > start) {
          const skip = end - start;
          emit({ skip });
          left += skip;
          right += skip;
          n = end - 1;
        } else
          emit({ a: left++, b: right++, old: context[n], next: context[n] });
      }
      continue;
    }
    const del = c.removed ? lines(c.value) : [];
    const ins = c.added
      ? lines(c.value)
      : changes[i + 1]?.added
        ? lines(changes[++i].value)
        : [];
    added += ins.length;
    removed += del.length;
    for (let j = 0; j < Math.max(del.length, ins.length); j++) {
      const old = del[j],
        next = ins[j];
      const row = {
        changed: true,
        old,
        next,
        a: old !== undefined ? left++ : undefined,
        b: next !== undefined ? right++ : undefined,
      };
      if (
        !limited &&
        old &&
        next &&
        old.length + next.length < 1200 &&
        rows.length < 300
      ) {
        const words = diffWordsWithSpace(old, next, {
          maxEditLength: 80,
          timeout: 8,
        });
        if (words && words.length <= 80)
          row.words = words.map((w) => [
            w.added ? 1 : w.removed ? -1 : 0,
            w.value,
          ]);
      }
      emit(row);
    }
  }
  return { added, removed, limited, rows };
}
