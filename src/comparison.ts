import { uniqueMarks } from "./model";
import { paragraph } from "./analysis";
import { groups } from "./documents";
import type { Project, Doc, Mark, Span } from "./model";
import { details } from "./codebook";

export type Align = "Independent" | "Document" | "Participant";
export type Column = {
  id: number;
  code: string | null;
  scope: "Direct" | "Subcodes" | "Both";
  source: string;
  query: string;
  width?: number;
};
export function column(id: number, code: string | null): Column {
  return { id, code, scope: "Direct", source: "", query: "" };
}
export function sources(p: Project) {
  const options = new Map<string, string>();
  p.docs.forEach((d, j) => {
    options.set("doc:" + (d.id ?? j), "Document · " + d.name);
    for (const g of groups(d)) options.set("group:" + g, "Group · " + g);
    if (d.participant)
      options.set("person:" + d.participant, "Participant · " + d.participant);
  });
  return options;
}
export function rows(p: Project, align: Align) {
  const groups = new Map<string, { name: string; docs: number[] }>();
  p.docs.forEach((d, j) => {
    const person = align === "Participant" && d.participant;
    const key = person ? "p:" + person : "d:" + j;
    if (!groups.has(key)) groups.set(key, { name: person || d.name, docs: [] });
    groups.get(key)!.docs.push(j);
  });
  return [...groups.values()];
}
export type Hit = Span & {
  j: number;
  codes: number[];
  notes: string[];
  text: string;
  paragraph: number;
};
export function hits(p: Project, c: Column) {
  const root = p.codes.findIndex((n) => n === c.code);
  const matching = new Set<number>();
  p.codes.forEach((_, k) => {
    if (c.code === null) {
      matching.add(k);
      return;
    }
    if (root < 0) return;
    if (k === root && c.scope !== "Subcodes") matching.add(k);
    if (c.scope === "Direct") return;
    let parent = details(p, k).parent;
    while (parent !== null) {
      if (parent === root) {
        matching.add(k);
        break;
      }
      parent = details(p, parent).parent;
    }
  });
  const query = c.query.trim().toLowerCase();
  return p.docs.flatMap((d, j) => {
    if (
      c.source &&
      c.source !== "doc:" + (d.id ?? j) &&
      !groups(d).some((g) => c.source === "group:" + g) &&
      (!d.participant || c.source !== "person:" + d.participant)
    )
      return [];
    const byRange = new Map<string, Hit>();
    const marks = uniqueMarks(d.marks);
    for (const m of marks) {
      if (!("code" in m) || !matching.has(m.code)) continue;
      const key = m.start + "-" + m.end;
      if (byRange.has(key)) continue;
      const text = d.text.slice(m.start, m.end);
      if (!text.toLowerCase().includes(query)) continue;
      const near = marks.filter((x) => x.start < m.end && x.end > m.start);
      byRange.set(key, {
        j,
        start: m.start,
        end: m.end,
        text,
        paragraph: paragraph(d, m.start),
        codes: near.flatMap((x) =>
          "code" in x && x.start === m.start && x.end === m.end ? [x.code] : [],
        ),
        notes: near.flatMap((x) => ("memo" in x ? [x.memo] : [])),
      });
    }
    return [...byRange.values()].sort(
      (a, b) => a.start - b.start || a.end - b.end,
    );
  });
}
export function context(doc: Doc, h: Span, n: number) {
  if (!n) return ["", ""];
  const breaks = [...doc.text.matchAll(/\n(?:[ \t]*\n)*/g)];
  const left = breaks.filter((b) => b.index! < h.start).at(-n - 1);
  const right = breaks.filter((b) => b.index! >= h.end)[n];
  return [
    doc.text.slice(left ? left.index! + left[0].length : 0, h.start),
    doc.text.slice(h.end, right?.index),
  ];
}
export type Edit = { hit: Hit; remove?: number; add?: number; memo?: string };
export function revise(p: Project, { hit, remove, add, memo }: Edit): Project {
  const { j, start, end } = hit;
  const d = p.docs[j];
  if (!d || d.text.slice(start, end) !== hit.text)
    throw Error("Passage changed. Reopen the excerpt.");
  const marks: Mark[] = d.marks.filter(
    (m) =>
      !(
        remove !== undefined &&
        "code" in m &&
        m.code === remove &&
        m.start === start &&
        m.end === end
      ),
  );
  if (add !== undefined && p.codes[add] && !hit.codes.includes(add))
    marks.push({ start, end, code: add });
  if (memo?.trim()) marks.push({ start, end, memo: memo.trim() });
  return { ...p, docs: p.docs.map((x, k) => (k === j ? { ...d, marks } : x)) };
}
