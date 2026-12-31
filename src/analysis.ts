import { uniqueMarks } from "./model";
import { groups } from "./documents";
import type { Doc, Project, Span } from "./model";

export type Location = Span & { j: number };
export type Evidence = Location & { other?: Location };
export type Rule =
  | "Overlap"
  | "Same paragraph"
  | "Same document"
  | "Within distance"
  | "Containment";
export type Measure =
  "Passages" | "Share of assignments" | "Presence" | "Text coverage";
export type Source = { doc: Doc; j: number };
export function corpus(p: Project, filter: string): Source[] {
  return p.docs.flatMap((doc, j) =>
    !filter ||
    filter === "doc:" + (doc.id ?? j) ||
    (doc.participant && filter === "person:" + doc.participant) ||
    groups(doc).some((g) => filter === "group:" + g)
      ? [{ doc, j }]
      : [],
  );
}
// Stored offsets are UTF-16. Report character counts and gaps in Unicode code points.
export function charLength(text: string) {
  let length = 0;
  for (const _ of text) length++;
  return length;
}
export function covered(text: string, ranges: Span[]) {
  let end = 0,
    total = 0;
  for (const r of [...ranges].sort((a, b) => a.start - b.start)) {
    if (r.end <= end) continue;
    total += charLength(text.slice(Math.max(r.start, end), r.end));
    end = r.end;
  }
  return total;
}
// Index immutable documents without keeping a transcript alive after close.
const paragraphs = new WeakMap<Doc, number[]>();
export function paragraph(source: string | Doc, start: number) {
  let breaks = typeof source === "string" ? undefined : paragraphs.get(source);
  if (!breaks) {
    const text = typeof source === "string" ? source : source.text;
    breaks = Array.from(text.matchAll(/\n(?:[ \t]*\n)*/g), (m) => m.index!);
    if (typeof source !== "string") paragraphs.set(source, breaks);
  }
  let l = 0,
    r = breaks.length;
  while (l < r) {
    const mid = (l + r) >>> 1;
    if (breaks[mid] < start) l = mid + 1;
    else r = mid;
  }
  return l + 1;
}
// Locations are per analysis snapshot. Keep paragraph bounds out of exported hits.
const bounds = new WeakMap<Location, [number, number]>();
export function analyse(p: Project, docs: Source[]) {
  const columns = docs.map(({ doc, j }) => {
    let assignments = 0;
    const codes = p.codes.map(() => [] as Location[]);
    for (const m of uniqueMarks(doc.marks)) {
      if (!("code" in m)) continue;
      assignments++;
      const hit = { j, start: m.start, end: m.end };
      bounds.set(hit, [paragraph(doc, m.start), paragraph(doc, m.end - 1)]);
      codes[m.code].push(hit);
    }
    const length = charLength(doc.text);
    const cells = codes.map((hits) => {
      hits.sort((a, b) => a.start - b.start || a.end - b.end);
      const count = hits.length,
        chars = covered(doc.text, hits);
      const values: Record<Measure, number> = {
        Passages: count,
        "Share of assignments": assignments ? (100 * count) / assignments : 0,
        Presence: count ? 1 : 0,
        "Text coverage": length ? (100 * chars) / length : 0,
      };
      return { hits, chars, values };
    });
    return { doc, j, cells, length, assignments };
  });
  const length = columns.reduce((s, d) => s + d.length, 0);
  const rows = p.codes.map((name, k) => {
    const cells = columns.map((d) => d.cells[k]);
    const hits = cells.flatMap((c) => c.hits);
    const docs = cells.filter((c) => c.hits.length).length;
    const chars = cells.reduce((s, c) => s + c.chars, 0);
    return {
      k,
      name,
      hits,
      docs,
      chars,
      coverage: length ? (100 * chars) / length : 0,
    };
  });
  return { rows, columns, length };
}
export type Analysis = ReturnType<typeof analyse>;
export function related(
  text: string,
  x: Span,
  y: Span,
  rule: Rule,
  distance: number,
  doc?: Doc,
) {
  const start = Math.max(x.start, y.start),
    end = Math.min(x.end, y.end);
  const overlap = start < end;
  return rule === "Overlap"
    ? overlap
    : rule === "Same document"
      ? true
      : rule === "Containment"
        ? x.start <= y.start && x.end >= y.end
        : rule === "Within distance"
          ? overlap || charLength(text.slice(end, start)) <= distance
          : overlap ||
            paragraph(doc ?? text, end - 1) === paragraph(doc ?? text, start);
}
export function pairs(
  data: Analysis,
  a: number,
  b: number,
  rule: Rule,
  distance: number,
  collect = false,
  offset = 0,
) {
  let count = 0;
  const hits: Evidence[] = [];
  for (const { doc, cells } of data.columns) {
    const left = cells[a].hits,
      right = cells[b].hits;
    if (!left.length || !right.length) continue;
    if (rule === "Same document") {
      const total = left.length * right.length;
      if (collect) {
        for (
          let n = Math.max(0, offset - count);
          n < total && hits.length < 100;
          n++
        ) {
          hits.push({
            ...left[Math.floor(n / right.length)],
            other: right[n % right.length],
          });
        }
      }
      count += total;
      continue;
    }
    for (const x of left)
      for (const y of right) {
        if (rule === "Overlap" && y.start >= x.end) break;
        if (rule === "Containment" && y.start > x.end) break;
        if (rule === "Within distance" && y.start > x.end + distance * 2) break;
        if (rule === "Within distance" && x.start > y.end + distance * 2)
          continue;
        const match =
          rule === "Same paragraph"
            ? bounds.get(x)![0] <= bounds.get(y)![1] &&
              bounds.get(y)![0] <= bounds.get(x)![1]
            : related(doc.text, x, y, rule, distance);
        if (!match) continue;
        count++;
        if (collect && count > offset && hits.length < 100)
          hits.push({ ...x, other: y });
      }
  }
  return { count, hits };
}
export function matrix(data: Analysis, rule: Rule, distance: number) {
  const counts = data.rows.map(() => data.rows.map(() => 0));
  data.rows.forEach(({ k: a }) =>
    data.rows.forEach(({ k: b }) => {
      if (a === b) return;
      counts[a][b] =
        a > b && rule !== "Containment"
          ? counts[b][a]
          : pairs(data, a, b, rule, distance).count;
    }),
  );
  return counts;
}

export type SearchOptions = {
  term: string;
  whole: boolean;
  sensitive: boolean;
  regex: boolean;
};
export function search(
  docs: { text: string; j: number }[],
  options: SearchOptions,
) {
  const { term, whole, sensitive, regex } = options;
  const hits: Location[] = [];
  if (!term) return hits;
  const escaped = regex ? term : term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = whole
    ? "(?<![\\p{L}\\p{M}\\p{N}_])(?:" + escaped + ")(?![\\p{L}\\p{M}\\p{N}_])"
    : escaped;
  const re = new RegExp(pattern, sensitive ? "gu" : "giu");
  for (const { text, j } of docs)
    for (const match of text.matchAll(re)) {
      if (!match[0].length) continue;
      const start = match.index!;
      hits.push({ j, start, end: start + match[0].length });
      if (hits.length > 50000)
        throw Error(
          "More than 50,000 matches. Narrow the search or filter the documents.",
        );
    }
  return hits;
}
export function words(docs: Source[], stop: string) {
  const frequencies = new Map<string, Location[]>();
  const ignored = new Set(
    stop
      .normalize()
      .toLowerCase()
      .split(/[\s,;]+/),
  );
  const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
  for (const { doc, j } of docs) {
    for (const { segment, index, isWordLike } of segmenter.segment(doc.text)) {
      if (!isWordLike) continue;
      const word = segment.normalize().toLowerCase();
      if (ignored.has(word)) continue;
      if (!frequencies.has(word)) frequencies.set(word, []);
      frequencies
        .get(word)!
        .push({ j, start: index, end: index + segment.length });
    }
  }
  return [...frequencies]
    .map(([word, hits]) => ({
      word,
      hits,
      docs: new Set(hits.map((x) => x.j)).size,
    }))
    .sort(
      (a, b) => b.hits.length - a.hits.length || a.word.localeCompare(b.word),
    );
}
export function assign(p: Project, name: string, hits: Location[]) {
  const codes = [...p.codes];
  const label = name.trim();
  if (!label || !hits.length)
    throw Error("Choose a code and at least one match.");
  if (!codes.includes(label)) codes.push(label);
  const code = codes.indexOf(label);
  let added = 0;
  const byDoc = new Map<number, Location[]>();
  for (const hit of hits) {
    if (!byDoc.has(hit.j)) byDoc.set(hit.j, []);
    byDoc.get(hit.j)!.push(hit);
  }
  const docs = p.docs.map((d, j) => {
    if (!byDoc.has(j)) return d;
    const seen = new Set(
      d.marks.flatMap((m) =>
        "code" in m && m.code === code ? [m.start + ":" + m.end] : [],
      ),
    );
    const marks = [...d.marks];
    for (const { start, end } of byDoc.get(j)!) {
      const key = start + ":" + end;
      if (seen.has(key)) continue;
      if (start < 0 || start >= end || end > d.text.length)
        throw Error("Search results changed. Search again.");
      seen.add(key);
      marks.push({ start, end, code });
      added++;
    }
    return { ...d, marks };
  });
  return { next: { ...p, codes, docs }, added };
}
