import { uniqueMarks } from "./model";
import type { Attribute, Doc, Project } from "./model";
export const types = ["Text", "Number", "Date", "Boolean", "Category"] as const;
export const groups = (doc: Doc) =>
  (doc.group || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
export function identify(p: Project): Project {
  return {
    ...p,
    docs: p.docs.map((d, i) => {
      const marks = uniqueMarks(d.marks);
      return d.id && marks === d.marks
        ? d
        : { ...d, marks, id: d.id || "legacy-" + i };
    }),
  };
}
export function normalize(path: string) {
  return path
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean)
    .join("/");
}
export function folders(p: Project) {
  const all = new Set<string>();
  for (const path of [
    ...(p.folders ?? []),
    ...p.docs.map((d) => d.folder || ""),
  ]) {
    let prefix = "";
    for (const s of normalize(path).split("/").filter(Boolean)) {
      prefix = prefix ? prefix + "/" + s : s;
      all.add(prefix);
    }
  }
  return [...all].sort((a, b) => a.localeCompare(b));
}
export function moveFolder(p: Project, from: string, to: string) {
  if (to === from || to.startsWith(from + "/") || folders(p).includes(to))
    throw Error("Choose a different folder path.");
  const rename = (s: string) =>
    s === from || s.startsWith(from + "/") ? to + s.slice(from.length) : s;
  return {
    ...p,
    folders: folders(p).map(rename),
    docs: p.docs.map((d) => ({ ...d, folder: rename(d.folder || "") })),
  };
}
export function validAttribute(a: Attribute) {
  const v = a.value.trim();
  if (!v) return true;
  if (a.type === "Number") return Number.isFinite(Number(v));
  if (a.type === "Boolean") return /^(true|false|yes|no|0|1)$/i.test(v);
  if (a.type === "Date")
    return (
      /^\d{4}-\d\d-\d\d$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v
    );
  return true;
}
export function matches(d: Doc, field: string, op: string, value: string) {
  const a = d.attributes?.find((x) => x.name === field);
  if (!a || !a.value.trim() || !validAttribute(a)) return false;
  value = value.trim();
  if (!value) return true;
  const convert = (v: string) =>
    a.type === "Number"
      ? Number(v)
      : a.type === "Boolean"
        ? /^(yes|true|1)$/i.test(v)
        : v.toLowerCase();
  if (!validAttribute({ ...a, value })) return false;
  const x = convert(a.value.trim()),
    y = convert(value);
  if (op === "contains") return String(x).includes(String(y));
  if (op === "≥") return x >= y;
  if (op === "≤") return x <= y;
  return x === y;
}
export type Role =
  | Attribute["type"]
  | "Participant ID"
  | "Document name"
  | "Group"
  | "Answer"
  | "Ignore";
export type Sheet = {
  title: string;
  rows: string[][];
  roles: Role[];
  update: boolean;
  structural: boolean;
  folder: string;
};
export type Entry = {
  doc: Doc;
  labels?: string[];
  target?: number;
  warning?: string;
  error?: string;
};
export function mapSheet(p: Project, s: Sheet) {
  const [head, ...rows] = s.rows;
  const entries: Entry[] = [];
  const errors: string[] = [];
  const col = (role: Role) => s.roles.indexOf(role);
  for (const role of ["Participant ID", "Group", "Document name"] as Role[])
    if (col(role) !== s.roles.lastIndexOf(role))
      errors.push("Choose just one " + role + " column.");
  if (s.update && col("Participant ID") < 0 && col("Document name") < 0)
    errors.push(
      "Map a participant ID or document name to match existing documents.",
    );
  if (!s.update && col("Answer") < 0)
    errors.push("Choose at least one answer column.");
  if (errors.length) return { entries, errors };
  const used = new Set<number>();
  rows.forEach((row, i) => {
    const cell = (role: Role) => row[col(role)]?.trim() || "";
    const name = cell("Document name"),
      participant = cell("Participant ID"),
      group = cell("Group");
    const attributes: Attribute[] = [];
    const doc: Doc = {
      name: name || participant || s.title + " " + (i + 1),
      participant,
      group,
      folder: s.folder,
      attributes,
      text: "",
      marks: [],
    };
    const labels: string[] = [];
    const issue = (message: string) =>
      errors.push(s.title + " · Row " + (i + 2) + " · " + message);
    let invalid = false;
    head.forEach((h, k) => {
      const v = row[k] ?? "",
        role = s.roles[k];
      if (!v.trim()) return;
      if (role === "Answer" && !s.update) {
        doc.text += (doc.text ? "\n\n" : "") + h + "\n";
        if (s.structural) {
          doc.marks.push({
            start: doc.text.length,
            end: doc.text.length + v.length,
            code: labels.length,
          });
          labels.push(h);
        }
        doc.text += v;
      } else if (types.some((t) => t === role)) {
        const a = { name: h, type: role as Attribute["type"], value: v.trim() };
        if (!validAttribute(a)) {
          issue("Invalid " + role + " in " + h);
          invalid = true;
        }
        attributes.push(a);
      }
    });
    if (invalid) return;
    if (!s.update) {
      if (!doc.text) return issue("No answers");
      entries.push({ doc, labels });
      return;
    }
    const byName = col("Document name") !== -1;
    const key = byName ? name : participant;
    if (!key) return issue("Missing identifier");
    const targets = p.docs
      .map((d, k) => ({ d, k }))
      .filter(({ d }) => (byName ? d.name : d.participant) === key);
    if (!targets.length || (byName && targets.length > 1))
      return issue("No unique match for " + key);
    targets.forEach(({ d, k }) => {
      if (used.has(k)) return issue("Repeated match for " + key);
      used.add(k);
      entries.push({
        target: k,
        doc: {
          ...d,
          participant: participant || d.participant,
          group: group || d.group,
          attributes: [
            ...(d.attributes || []).filter(
              (a) => !attributes.some((b) => a.name === b.name),
            ),
            ...attributes,
          ],
        },
      });
    });
  });
  return { entries, errors };
}
export function mergeImport(p: Project, entries: Entry[]) {
  const codes = [...p.codes],
    docs = p.docs.slice();
  const updated = new Set<number>();
  for (const { doc, labels, target } of entries) {
    if (target !== undefined) {
      if (updated.has(target))
        throw Error(
          "Two sheets update " +
            doc.name +
            ". Select only one update per document.",
        );
      updated.add(target);
      docs[target] = doc;
      continue;
    }
    const marks = doc.marks.map((m) => {
      if (!labels || !("code" in m)) return m;
      const name = labels[m.code];
      if (!codes.includes(name)) codes.push(name);
      return { ...m, code: codes.indexOf(name) };
    });
    docs.push({ ...doc, id: crypto.randomUUID(), marks });
  }
  return { ...p, codes, docs };
}
