import { changes, remap } from "./changes";
import { nodes, mapMemos, type Memo } from "./memos";
export type Span = { start: number; end: number };
export type Mark = Span & ({ code: number } | { memo: string });
export type Attribute = {
  name: string;
  type: "Text" | "Number" | "Date" | "Boolean" | "Category";
  value: string;
};
export type Quotation = Span & {
  collection: string;
  original: string;
  kind: "Illustrative" | "Counterexample";
  note: string;
};
export type Doc = {
  quotations?: Quotation[];
  id?: string;
  folder?: string;
  favourite?: boolean;
  attributes?: Attribute[];

  participant?: string;
  group?: string;
  name: string;
  text: string;
  marks: Mark[];
};
export type Project = {
  assignment?: import("./collaboration").Assignment;
  team?: import("./collaboration").Team;
  history?: { date: string; event: string }[];
  memos?: Memo[];
  queries?: import("./queries").Query[];
  stopwords?: string;
  folders?: string[];
  docs: Doc[];
  codes: string[];
  details?: import("./codebook").Details[];
};
export const empty: Project = { docs: [], codes: [] };
// An assignment is a document, code and exact range. Annotations remain independent.
export function uniqueMarks(marks: Mark[]) {
  if (marks.length < 2) return marks;
  const seen = new Set<string>();
  const result = marks.filter((m) => {
    if (!("code" in m)) return true;
    const id = m.code + ":" + m.start + ":" + m.end;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return result.length === marks.length ? marks : result;
}
export function pieces(d: Doc, extra?: Span) {
  const points = [
    ...new Set([
      0,
      d.text.length,
      ...(extra ? [extra.start, extra.end] : []),
      ...d.marks.flatMap((m) => [m.start, m.end]),
    ]),
  ].sort((a, b) => a - b);
  return points.slice(1).map((end, i) => ({
    start: points[i],
    text: d.text.slice(points[i], end),
    marks: d.marks.filter((m) => m.start <= points[i] && m.end >= end),
  }));
}
export function edit(d: Doc, text: string, memos?: Memo[]) {
  const linkedMemo =
    d.id &&
    memos?.some((m) =>
      nodes(m.body).some(
        (n) => n.type === "evidence" && n.attrs?.target === d.id,
      ),
    );
  const edits =
    d.marks.length || d.quotations?.length || linkedMemo
      ? changes(d.text, text)
      : [];
  const previews: {
    before: string;
    after: string;
    kind: string;
    start: number;
  }[] = [];
  function relocate<T extends Span>(m: T, kind: string) {
    const { start, end, affected } = remap(m, edits, text);
    if (affected)
      previews.push({
        before: d.text.slice(m.start, m.end),
        after: text.slice(start, end),
        kind,
        start: m.start,
      });
    return start === m.start && end === m.end ? m : { ...m, start, end };
  }
  const marks = d.marks
    .map((m) => relocate(m, "code" in m ? "Coding" : "Annotation"))
    .filter((m) => m.end > m.start);
  // Keep the saved words even when the entire source range disappears.
  const quotations = d.quotations?.map((q) => relocate(q, "Quotation"));
  const linked = mapMemos(memos, (n) => {
    if (n.type !== "evidence" || !d.id || n.attrs?.target !== d.id) return n;
    const attrs = relocate(n.attrs as Span, "Memo quotation");
    return attrs === n.attrs ? n : { ...n, attrs };
  });
  return {
    memos: linked,
    doc: { ...d, text, marks, quotations },
    affected: previews.length,
    previews,
    removed: d.marks.length - marks.length,
  };
}
