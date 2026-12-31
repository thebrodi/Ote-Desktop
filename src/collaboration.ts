import { details, type Details } from "./codebook";
import type { Project, Mark, Doc } from "./model";
import type { Memo } from "./memos";
import { memoText } from "./qdpx";

export type Coder = { id: string; name: string };
type Selection = { id: string; marks: Mark[] };
export type Assignment = {
  mode: "Independent" | "Collaborative";
  allowNew: boolean;
  originalCodes: string[];
  inherited: Selection[];
  memoIds: string[];
  coder?: Coder;
};
export type Contribution = {
  coder: Coder;
  mode: Assignment["mode"];
  docs: Selection[];
  codes: string[];
  details: Details[];
  memos: Memo[];
};
export type Team = { owner: Coder; returns: Contribution[] };
export function person(name: string): Coder {
  if (!name.trim() || name.trim().length > 80)
    throw Error("Enter a name or initials (up to 80 characters).");
  return { id: crypto.randomUUID(), name: name.trim() };
}
function clean(m: Mark): Mark {
  const { start, end } = m;
  return "code" in m
    ? { start, end, code: m.code }
    : { start, end, memo: m.memo };
}
export function codingCopy(
  p: Project,
  ids: Set<string>,
  {
    coding,
    allowNew,
    notes,
  }: { coding: boolean; allowNew: boolean; notes: boolean },
): Project {
  if (p.assignment) throw Error("Share from the original project.");
  if (notes && ids.size !== p.docs.length)
    throw Error(
      "Memos may quote other interviews. Share all documents or exclude memos.",
    );
  const memos = notes ? (p.memos ?? []) : [];
  const docs = p.docs
    .filter((d) => d.id && ids.has(d.id))
    .map(({ id, name, text, marks }) => ({
      id: id!,
      name,
      text,
      marks: marks.filter((m) => ("code" in m ? coding : notes)).map(clean),
    }));
  if (!docs.length || ids.size !== docs.length)
    throw Error("Select at least one document with a unique ID.");
  // Construct a fresh allowlist. Never serialize the source snapshot, undo data or other coders.
  return {
    docs,
    codes: [...p.codes],
    details: p.codes.map((_, k) => {
      const { color, parent, definition, inclusion, exclusion } = details(p, k);
      return { color, parent, definition, inclusion, exclusion, example: "" };
    }),
    memos,
    assignment: {
      // Preserve the on-disk labels used by earlier coding copies.
      mode: coding ? "Collaborative" : "Independent",
      allowNew,
      originalCodes: [...p.codes],
      inherited: docs.map(({ id, marks }) => ({ id, marks: marks.map(clean) })),
      memoIds: memos.map((m) => m.id),
    },
  };
}
export function inheritedKeys(p: Project) {
  return new Set(
    p.assignment?.inherited.flatMap((d) =>
      d.marks.map((m) => markKey(d.id, m)),
    ),
  );
}
export function markKey(id: string, m: Mark) {
  return JSON.stringify([id, clean(m)]);
}
function signature(m: Mark) {
  return JSON.stringify(clean(m));
}
function additions(doc: Doc, base: Selection): Mark[] {
  const inherited = new Map<string, number>();
  for (const m of base.marks) {
    const key = signature(m);
    inherited.set(key, (inherited.get(key) ?? 0) + 1);
  }
  const result = doc.marks.filter((m) => {
    const key = signature(m),
      n = inherited.get(key);
    if (!n) return true;
    if (n === 1) inherited.delete(key);
    else inherited.set(key, n - 1);
    return false;
  });
  if (inherited.size)
    throw Error(
      "Existing shared passages are read-only. Add your own coding instead.",
    );
  return result;
}
function validCoder(c: Coder) {
  return (
    typeof c?.name === "string" &&
    c.name.trim() &&
    c.name.length <= 80 &&
    typeof c.id === "string" &&
    !!c.id
  );
}
function selections(items: Selection[], docs: Map<string, Doc>, n: number) {
  if (
    !Array.isArray(items) ||
    !items.length ||
    new Set(items.map((x) => x.id)).size !== items.length
  )
    throw Error("Invalid coding document list.");
  for (const item of items) {
    const d = docs.get(item.id);
    if (
      !d ||
      !Array.isArray(item.marks) ||
      item.marks.some(
        (m) =>
          !Number.isInteger(m.start) ||
          !Number.isInteger(m.end) ||
          m.start < 0 ||
          m.start >= m.end ||
          m.end > d.text.length ||
          ("code" in m
            ? !Number.isInteger(m.code) || m.code < 0 || m.code >= n
            : typeof m.memo !== "string"),
      )
    )
      throw Error("Missing document or invalid coding range.");
  }
}
const modeOk = (mode: string) =>
  mode === "Independent" || mode === "Collaborative";
export function checkTeam(p: Project) {
  if (!p.assignment && !p.team) return;
  const docs = new Map(p.docs.map((d) => [d.id!, d]));
  if (
    docs.size !== p.docs.length ||
    p.docs.some((d) => typeof d.id !== "string" || !d.id)
  )
    throw Error("Coding requires unique document IDs.");
  const a = p.assignment;
  if (a) {
    if (
      p.team ||
      !modeOk(a.mode) ||
      typeof a.allowNew !== "boolean" ||
      !Array.isArray(a.originalCodes) ||
      !Array.isArray(a.memoIds) ||
      a.memoIds.some((id) => typeof id !== "string") ||
      (a.coder && !validCoder(a.coder))
    )
      throw Error("Invalid coding copy.");
    if (
      a.originalCodes.some((name, k) => p.codes[k] !== name) ||
      (!a.allowNew && p.codes.length !== a.originalCodes.length)
    )
      throw Error("The shared codebook is fixed for this copy.");
    selections(a.inherited, docs, a.originalCodes.length);
    if (a.inherited.length !== docs.size)
      throw Error("The shared document list is fixed.");
    for (const item of a.inherited) additions(docs.get(item.id)!, item);
  }
  if (p.team) {
    const { owner, returns } = p.team;
    if (!validCoder(owner) || !Array.isArray(returns) || !returns.length)
      throw Error("Invalid coder list.");
    const ids = new Set([owner.id]);
    for (const r of returns) {
      if (
        !validCoder(r.coder) ||
        ids.has(r.coder.id) ||
        !modeOk(r.mode) ||
        !Array.isArray(r.codes) ||
        r.codes.some((c) => typeof c !== "string") ||
        !Array.isArray(r.memos) ||
        !Array.isArray(r.details) ||
        r.details.length !== r.codes.length ||
        r.details.some((d) => typeof d?.definition !== "string")
      )
        throw Error("Invalid coder contribution.");
      ids.add(r.coder.id);
      selections(r.docs, docs, r.codes.length);
    }
  }
}
export function protectedSource(p: Project, d: Doc) {
  return (
    !!p.assignment ||
    !!p.team?.returns.some((r) => r.docs.some((x) => x.id === d.id))
  );
}
export function guardCoding(p: Project, next: Project) {
  if (!p.assignment && !p.team && !next.team) return;
  if (p.assignment) {
    if (
      !next.assignment ||
      (p.assignment.coder &&
        next.assignment.coder?.id !== p.assignment.coder.id)
    )
      throw Error("Keep the coder identity on this copy.");
    if (p.assignment.memoIds.length) {
      const inherited = new Set(p.assignment.memoIds);
      const original = (v: Project) =>
        JSON.stringify(v.memos?.filter((m) => inherited.has(m.id)));
      if (original(p) !== original(next))
        throw Error(
          "Existing shared memos are read-only. Create your own memo.",
        );
    }
  }
  if (p.docs !== next.docs && (p.assignment || next.team)) {
    const locked = p.assignment
      ? null
      : new Set(next.team?.returns.flatMap((r) => r.docs.map((d) => d.id)));
    const byId = new Map(next.docs.map((d) => [d.id, d]));
    for (const d of p.docs)
      if ((!locked || locked.has(d.id!)) && byId.get(d.id)?.text !== d.text)
        throw Error(
          "Keep shared transcripts unchanged so coding stays aligned.",
        );
  }
  checkTeam(next);
}
export function previewReturn(p: Project, incoming: Project): Contribution {
  if (p.assignment) throw Error("Import into your original project.");
  const a = incoming.assignment;
  if (!a?.coder) throw Error("Choose a coding copy saved by a coder.");
  checkTeam(incoming);
  if (p.team?.returns.some((r) => r.coder.id === a.coder!.id))
    throw Error(
      "This coder’s copy was already imported. Undo the import before replacing it.",
    );
  const originals = new Map(p.docs.map((d) => [d.id, d]));
  const bases = new Map(a.inherited.map((item) => [item.id, item]));
  const docs = incoming.docs.map((d) => {
    const original = originals.get(d.id);
    if (
      !original ||
      original.text !== d.text ||
      (d.id?.startsWith("legacy-") && original.name !== d.name)
    )
      throw Error(
        "Source missing or changed: " +
          d.name +
          ". Use the original project with unchanged transcripts.",
      );
    return { id: d.id!, marks: additions(d, bases.get(d.id!)!).map(clean) };
  });
  const excluded = new Set(a.memoIds);
  return {
    coder: a.coder,
    mode: a.mode,
    codes: incoming.codes,
    details: incoming.codes.map((_, k) => details(incoming, k)),
    docs,
    memos: (incoming.memos ?? []).filter((m) => !excluded.has(m.id)),
  };
}
export function importReturn(
  p: Project,
  r: Contribution,
  name: string,
): Project {
  const team = p.team ?? { owner: person(name), returns: [] };
  if (team.returns.some((x) => x.coder.id === r.coder.id))
    throw Error("This copy was already imported.");
  const next = { ...p, team: { ...team, returns: [...team.returns, r] } };
  checkTeam(next);
  return next;
}
export function people(p: Project) {
  if (!p.team) return [];
  const all = [p.team.owner, ...p.team.returns.map((r) => r.coder)];
  return all.map((c, i) => ({
    ...c,
    label:
      c.name +
      (i === 0
        ? " (you)"
        : all.filter((x) => x.name === c.name).length > 1
          ? " · " + all.slice(0, i + 1).filter((x) => x.name === c.name).length
          : ""),
  }));
}
export type Entry = { start: number; end: number; name: string };
export type Pair = {
  j: number;
  start: number;
  end: number;
  sides: [Entry[], Entry[]];
  status: "Same coding" | "Different coding" | "Only one coder";
};
export function compareCoders(p: Project, left: number, right: number) {
  const sides = [left, right].map((i) => {
    const r = p.team!.returns[i - 1];
    const data = r ?? p;
    return {
      codes: data.codes,
      docs: new Map(data.docs.map((d) => [d.id, d.marks])),
    };
  });
  const rows: Pair[] = [];
  let common = 0;
  p.docs.forEach((d, j) => {
    if (!sides.every((s) => s.docs.has(d.id!))) return;
    common++;
    const items = sides.flatMap((s, side) =>
      s.docs
        .get(d.id!)!
        .flatMap((m) =>
          "code" in m
            ? [{ start: m.start, end: m.end, name: s.codes[m.code], side }]
            : [],
        ),
    );
    items.sort(
      (a, b) =>
        a.start - b.start || a.end - b.end || a.name.localeCompare(b.name),
    );
    // Connected overlapping selections form one row. Adjacent spans stay separate.
    let row: Pair | undefined;
    for (const { side, ...m } of items) {
      if (!row || row.end <= m.start) {
        row = {
          j,
          start: m.start,
          end: m.end,
          sides: [[], []],
          status: "Only one coder",
        };
        rows.push(row);
      }
      row.end = Math.max(row.end, m.end);
      row.sides[side].push(m);
    }
  });
  for (const row of rows) {
    const [a, b] = row.sides;
    if (a.length && b.length)
      row.status =
        JSON.stringify(a) === JSON.stringify(b)
          ? "Same coding"
          : "Different coding";
  }
  return { rows, common };
}
export function notesFor(p: Project, index: number) {
  const r = p.team!.returns[index - 1];
  const layer = r ? { ...p, codes: r.codes, memos: r.memos } : p;
  const docs = new Map(p.docs.map((d) => [d.id, d]));
  return [
    ...(layer.memos ?? []).map((m) => ({
      title: m.title,
      text: memoText(layer, m.body),
    })),
    ...(r ?? p).docs.flatMap((d) =>
      d.marks.flatMap((m) =>
        "memo" in m
          ? [
              {
                title: docs.get(d.id)!.name,
                text:
                  docs.get(d.id)!.text.slice(m.start, m.end) + " — " + m.memo,
              },
            ]
          : [],
      ),
    ),
  ];
}
