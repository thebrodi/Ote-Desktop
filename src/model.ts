import { mapMemos, type Memo } from "./memos";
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
// Treat the changed middle as one replacement. Never guess where a deleted passage moved.
export function edit(d: Doc, text: string, memos?: Memo[]) {
  let a = 0,
    b = d.text.length,
    c = text.length;
  while (a < b && a < c && d.text[a] === text[a]) a++;
  while (b > a && c > a && d.text[b - 1] === text[c - 1]) {
    b--;
    c--;
  }
  const shift = c - b;
  let affected = 0;
  function relocate<T extends Span>(m: T) {
    if (m.end <= a) return m;
    if (m.start >= b)
      return { ...m, start: m.start + shift, end: m.end + shift };
    affected++;
    return {
      ...m,
      start: Math.min(a, m.start),
      end: Math.max(c, m.end + shift),
    };
  }
  const marks = d.marks.map(relocate).filter((m) => m.end > m.start);
  // Keep the saved words even when the entire source range disappears.
  const quotations = d.quotations?.map(relocate);
  const linked = mapMemos(memos, (n) => {
    if (n.type !== "evidence" || !d.id || n.attrs?.target !== d.id) return n;
    const attrs = relocate(n.attrs as Span);
    return attrs === n.attrs ? n : { ...n, attrs };
  });
  return {
    memos: linked,
    doc: { ...d, text, marks, quotations },
    affected,
    removed: d.marks.length - marks.length,
  };
}
