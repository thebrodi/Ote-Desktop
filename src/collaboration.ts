import { details, type Details } from "./codebook";
import type { Project, Mark, Doc } from "./model";
import { mapMemos, type Memo } from "./memos";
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
  // These labels are local placeholders, never a match across coders.
  masked?: number[];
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
// A linked quotation keeps the original words, even after a source edit.
// Only send excerpts that still match the exact, selected source.
function sharedMemos(memos: Memo[] | undefined, docs: Doc[]) {
  const sources = new Map(docs.map((d) => [d.id, d.text]));
  return (
    mapMemos(memos, (node) => {
      const a = node.attrs;
      if (node.type === "evidence") {
        const text = a && sources.get(a.target);
        if (
          a &&
          text !== undefined &&
          Number.isInteger(a.start) &&
          Number.isInteger(a.end) &&
          a.start >= 0 &&
          a.start < a.end &&
          a.end <= text.length &&
          text.slice(a.start, a.end) === a.original
        )
          return node;
        return {
          type: "paragraph",
          content: [{ type: "text", text: "[Quotation omitted]" }],
        };
      }
      if (
        node.type === "reference" &&
        a?.kind === "document" &&
        !sources.has(a.target)
      )
        return { type: "text", text: "[Document omitted]" };
      return node;
    }) ?? []
  );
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
  const memos = notes ? sharedMemos(p.memos, docs) : [];
  // Construct a fresh allowlist. Never serialize the source snapshot, undo data or other coders.
  return {
    ...(p.codingRound && { codingRound: p.codingRound }),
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
function selections(
  items: Pick<Doc, "id" | "marks">[],
  docs: Map<string, Doc>,
  n: number,
) {
  if (
    !Array.isArray(items) ||
    !items.length ||
    new Set(items.map((x) => x.id)).size !== items.length
  )
    throw Error("Invalid coding document list.");
  for (const item of items) {
    const d = item.id && docs.get(item.id);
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
  if (
    p.codingRound !== undefined &&
    (typeof p.codingRound !== "string" || !p.codingRound)
  )
    throw Error("Invalid coding round.");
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
    selections(p.docs, docs, p.codes.length);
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
        (r.masked !== undefined &&
          (!Array.isArray(r.masked) ||
            r.masked.some(
              (k) => !Number.isInteger(k) || k < 0 || k >= r.codes.length,
            ))) ||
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
export function protectedSource(p: Project, _d: Doc) {
  return !!p.assignment;
}
export function guardCoding(p: Project, next: Project, restoring = false) {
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
  // Undo/redo brings back the transcript and its returned ranges as one
  // validated snapshot. Normal edits must detach the old ranges first.
  if (p.docs !== next.docs && (p.assignment || (next.team && !restoring))) {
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
export function affectedReturns(p: Project, doc: Doc) {
  if (!p.team) return [];
  const names = people(p);
  return p.team.returns.flatMap((r, i) =>
    r.docs.some((d) => d.id === doc.id) ? [names[i + 1].label] : [],
  );
}

// When a source is missing, old free text may quote it anywhere in the
// return. Rebuild just the ranges, compact their indices and only reuse
// labels in the owner's reviewed codebook.
function rangesOnly(
  r: Contribution,
  labels: Map<string, string>,
): Contribution {
  const codes: string[] = [],
    masked: number[] = [];
  const previous = new Set(r.masked);
  const used = new Set(labels.values());
  const indices = new Map<number, number>();
  let seq = 1;
  function index(k: number) {
    const known = indices.get(k);
    if (known !== undefined) return known;
    const i = codes.length;
    let label = previous.has(k) ? undefined : labels.get(r.codes[k]);
    if (label === undefined) {
      do {
        label = "Unnamed code " + seq++;
      } while (used.has(label));
      masked.push(i);
    }
    codes.push(label);
    indices.set(k, i);
    return i;
  }
  const docs = r.docs.map(({ id, marks }) => ({
    id,
    marks: marks.flatMap((m) =>
      "code" in m ? [{ start: m.start, end: m.end, code: index(m.code) }] : [],
    ),
  }));
  return {
    coder: { id: r.coder.id, name: r.coder.name },
    mode: r.mode,
    docs,
    codes,
    details: codes.map((_, k) => details({ docs: [], codes }, k)),
    memos: [],
    ...(masked.length ? { masked } : {}),
  };
}
function withReturns(p: Project, returns: Contribution[]): Project {
  return {
    ...p,
    team: returns.length ? { owner: p.team!.owner, returns } : undefined,
  };
}
export function removeReturn(p: Project, id: string) {
  if (!p.team) throw Error("Select an imported return.");
  const remaining = p.team.returns.filter((r) => r.coder.id !== id);
  if (remaining.length === p.team.returns.length)
    throw Error("Select an imported return.");
  return withReturns(p, remaining);
}
export function detachSource(
  p: Project,
  doc: Doc,
  withdrawalLabels?: Map<string, string>,
): Project {
  if (p.assignment) throw Error("This shared transcript is read-only.");
  if (!p.team) return p;
  const sources = p.docs.filter((d) => d.id !== doc.id);
  const returns = p.team.returns.flatMap((r) => {
    const docs = r.docs.filter((d) => d.id !== doc.id);
    if (!docs.length) return [];
    // Every copy received the whole codebook, even a one-document copy.
    if (withdrawalLabels) return [rangesOnly({ ...r, docs }, withdrawalLabels)];
    if (docs.length === r.docs.length) return [r];
    return [{ ...r, docs, memos: sharedMemos(r.memos, sources) }];
  });
  return withReturns(p, returns);
}
export type ReturnPreview = Contribution & {
  skipped: { name: string; reason: string }[];
  quotations: number;
  differences: { name: string; field: string; owner: string; coder: string }[];
  limited: boolean;
  replacing?: number;
  displaced: string[];
};
// The preview also contains skipped filenames and old definitions.
// Never serialize it as part of the project.
function contribution(r: Contribution): Contribution {
  const { coder, mode, codes, details, docs, memos, masked } = r;
  return {
    coder,
    mode,
    codes,
    details,
    docs,
    memos,
    ...(masked && { masked }),
  };
}
// Native storage may reorder object keys. Compare the actual JSON values.
export function sameReturn(a: Contribution, b: Contribution) {
  if (a === b) return true;
  const canonical = (r: Contribution) =>
    JSON.stringify(contribution(r), (_, v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, v[k]]),
          )
        : v,
    );
  return canonical(a) === canonical(b);
}
export function previewReturn(p: Project, incoming: Project): ReturnPreview {
  if (p.assignment) throw Error("Import into your original project.");
  const a = incoming.assignment;
  if (!a?.coder) throw Error("Choose a coding copy saved by a coder.");
  checkTeam(incoming);
  const originals = new Map(p.docs.map((d) => [d.id, d]));
  const bases = new Map(a.inherited.map((item) => [item.id, item]));
  const skipped: ReturnPreview["skipped"] = [];
  const docs: Selection[] = [];
  let quotations = 0;
  for (const d of incoming.docs) {
    quotations += d.quotations?.length ?? 0;
    const original = originals.get(d.id);
    if (
      !original ||
      original.text !== d.text ||
      (d.id!.startsWith("legacy-") && original.name !== d.name)
    ) {
      skipped.push({ name: d.name, reason: !original ? "missing" : "changed" });
      continue;
    }
    docs.push({ id: d.id!, marks: additions(d, bases.get(d.id!)!).map(clean) });
  }
  if (!docs.length)
    throw Error(
      "All sources are missing or changed. Skipped " +
        skipped.map((d) => d.name).join(", ") +
        ".",
    );
  const ownerCodes = new Map(p.codes.map((name, k) => [name, k]));
  const differences: ReturnPreview["differences"] = [];
  incoming.codes.forEach((name, k) => {
    const i = ownerCodes.get(name);
    if (i === undefined) return;
    const owner = details(p, i),
      coder = details(incoming, k);
    for (const field of ["definition", "inclusion", "exclusion"] as const) {
      if (owner[field] !== coder[field])
        differences.push({
          name,
          field,
          owner: owner[field],
          coder: coder[field],
        });
    }
  });
  const excluded = new Set(a.memoIds);
  const limited = !!skipped.length || p.codingRound !== incoming.codingRound;
  const raw: Contribution = {
    coder: { id: a.coder.id, name: a.coder.name },
    mode: a.mode,
    codes: incoming.codes,
    details: incoming.codes.map((_, k) => details(incoming, k)),
    docs,
    memos: limited
      ? []
      : sharedMemos(
          incoming.memos?.filter((m) => !excluded.has(m.id)),
          incoming.docs,
        ),
  };
  const r = limited
    ? rangesOnly(raw, new Map(p.codes.map((c) => [c, c])))
    : raw;
  const replacing =
    p.team?.returns.findIndex((x) => x.coder.id === r.coder.id) ?? -1;
  if (replacing >= 0 && sameReturn(p.team!.returns[replacing], r))
    throw Error(
      "This coding was already imported." +
        (skipped.length
          ? " Skipped " + skipped.map((d) => d.name).join(", ") + "."
          : ""),
    );
  const included = new Set(docs.map((d) => d.id));
  const prior = p.team?.returns[replacing];
  return {
    ...r,
    skipped,
    quotations,
    differences,
    limited,
    replacing: replacing >= 0 ? replacing : undefined,
    displaced:
      prior?.docs
        .filter((d) => !included.has(d.id))
        .map((d) => originals.get(d.id)!.name) ?? [],
  };
}
export function importReturn(
  p: Project,
  r: Contribution,
  name: string,
  replace = false,
): Project {
  if (p.assignment) throw Error("Import into your original project.");
  const team = p.team ?? { owner: person(name), returns: [] };
  const returns = team.returns.slice();
  const i = returns.findIndex((x) => x.coder.id === r.coder.id);
  if (i >= 0) {
    if (!replace || sameReturn(returns[i], r))
      throw Error("This copy was already imported.");
    returns[i] = contribution(r);
  } else {
    if (replace) throw Error("The earlier return is missing. Import again.");
    returns.push(contribution(r));
  }
  const next = { ...p, team: { ...team, returns } };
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
export type Entry = {
  start: number;
  end: number;
  name: string;
  masked?: boolean;
};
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
      masked: new Set(r?.masked),
      docs: new Map(data.docs.map((d) => [d.id, d.marks])),
    };
  });
  const rows: Pair[] = [];
  let common = 0;
  p.docs.forEach((d, j) => {
    if (!sides.every((s) => s.docs.has(d.id!))) return;
    common++;
    const items = sides.flatMap((s, side) =>
      s.docs.get(d.id!)!.flatMap((m) =>
        "code" in m
          ? [
              {
                start: m.start,
                end: m.end,
                name: s.codes[m.code],
                side,
                ...(s.masked.has(m.code) && { masked: true }),
              },
            ]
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
        !a.some((m) => m.masked) && JSON.stringify(a) === JSON.stringify(b)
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
