import { renameCode } from "./memos";
import { relabel } from "./queries";
import type { Project, Mark } from "./model";
export const palette = {
  Aubergine: "#905391",
  Indigo: "#6654bd",
  Blue: "#4976c2",
  Cyan: "#279aba",
  Teal: "#178978",
  Emerald: "#289a60",
  Green: "#589433",
  Olive: "#81973d",
  Mustard: "#ae901e",
  Amber: "#e5a11b",
  Orange: "#ce792c",
  Terracotta: "#b65d40",
  Red: "#c53d44",
  Rose: "#d44c67",
  Magenta: "#b4479d",
  Slate: "#667789",
};
export type Color = keyof typeof palette;
export type Details = {
  sets?: string[];
  color: Color;
  shortcut?: number;
  lastUsed?: number;
  parent: number | null;
  definition: string;
  inclusion: string;
  exclusion: string;
  example: string;
};
const defaults: Color[] = [
  "Aubergine",
  "Teal",
  "Blue",
  "Orange",
  "Rose",
  "Olive",
  "Indigo",
  "Cyan",
  "Emerald",
  "Red",
  "Mustard",
  "Slate",
  "Magenta",
  "Amber",
  "Green",
  "Terracotta",
];
export function details(p: Project, k: number): Details {
  return (
    p.details?.[k] ?? {
      color: defaults[k % defaults.length],
      parent: null,
      definition: "",
      inclusion: "",
      exclusion: "",
      example: "",
    }
  );
}
export function canMove(p: Project, id: number, parent: number | null) {
  const seen = new Set([id]);
  while (parent !== null) {
    if (seen.has(parent) || !Number.isInteger(parent) || !p.codes[parent])
      return false;
    seen.add(parent);
    parent = details(p, parent).parent;
  }
  return true;
}
export function change(
  p: Project,
  id: number,
  name: string,
  info: Details,
): Project {
  if (!canMove(p, id, info.parent))
    throw Error("A code cannot be its own ancestor.");
  if (!name.trim() || p.codes.some((n, k) => k !== id && n === name.trim()))
    throw Error("Choose a unique code name.");
  if (
    info.shortcut &&
    p.codes.some((_, k) => k !== id && details(p, k).shortcut === info.shortcut)
  )
    throw Error("That shortcut is already in use.");
  const codes = p.codes.slice();
  codes[id] = name.trim();
  return {
    ...p,
    codes,
    memos: renameCode(p.memos, p.codes[id], codes[id]),
    queries: relabel(p.queries, p.codes[id], codes[id]),
    details: codes.map((_, k) => (k === id ? info : details(p, k))),
  };
}
export function assignments(p: Project, id: number) {
  return p.docs.flatMap((doc, j) =>
    doc.marks.flatMap((m, i) =>
      "code" in m && m.code === id ? [{ doc, m, key: j + "-" + i }] : [],
    ),
  );
}
// The stored index is independent of the order displayed in the tree.
export function removeCode(
  p: Project,
  id: number,
  target: number | null = null,
): Project {
  if (target !== null && !canMove(p, id, target))
    throw Error("Merge into a code outside this branch.");
  const remap = (n: number) => (n > id ? n - 1 : n);
  const parent = target ?? details(p, id).parent;
  const codes = p.codes.filter((_, k) => k !== id);
  const info = p.codes
    .map((_, k) => {
      const current = details(p, k);
      const next = current.parent === id ? parent : current.parent;
      return { ...current, parent: next === null ? null : remap(next) };
    })
    .filter((_, k) => k !== id);
  const docs = p.docs.map((doc) => {
    const marks: Mark[] = [];
    const seen = new Set<string>();
    for (const m of doc.marks) {
      if (!("code" in m)) {
        marks.push(m);
        continue;
      }
      const next = m.code === id ? target : m.code;
      if (next === null) continue;
      const key = [next, m.start, m.end].join(":");
      if (seen.has(key)) continue;
      seen.add(key);
      marks.push({ ...m, code: remap(next) });
    }
    return { ...doc, marks };
  });
  return {
    ...p,
    codes,
    details: info,
    docs,
    memos: renameCode(
      p.memos,
      p.codes[id],
      target === null ? "" : p.codes[target],
    ),
    queries: relabel(
      p.queries,
      p.codes[id],
      target === null ? "" : p.codes[target],
    ),
  };
}
export function fork(
  p: Project,
  id: number,
  name: string,
  move?: Set<string>,
): Project {
  const k = p.codes.length;
  const copy = change(p, k, name, {
    ...details(p, id),
    color: details(p, k).color,
    shortcut: undefined,
    lastUsed: undefined,
  });
  return {
    ...copy,
    docs: p.docs.map((doc, j) => ({
      ...doc,
      marks: doc.marks.flatMap((m, i) => {
        if (!("code" in m) || m.code !== id) return [m];
        const next = { ...m, code: k };
        return move ? (move.has(j + "-" + i) ? [next] : [m]) : [m, next];
      }),
    })),
  };
}
