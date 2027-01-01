import { uniqueMarks } from "./model";
import { maxBytes, unpack } from "./archive";
import { zipSync, strToU8 } from "fflate";
import type { Project, Doc, Span, Attribute } from "./model";
import { details, palette, type Color } from "./codebook";
import { groups, validAttribute } from "./documents";
import { nodes, label, type Ref, type Memo } from "./memos";
import type { JSONContent } from "@tiptap/core";

const ns = "urn:QDA-XML:project:1.0";
const id = () => crypto.randomUUID();
export type Report = {
  project: Project;
  issues: string[];
  origin: string;
  review: boolean;
};
export { maxBytes };
function unique(raw: string, names: string[], issues: string[]) {
  let name = raw;
  for (let i = 2; names.includes(name); i++) name = raw + " (" + i + ")";
  if (name !== raw)
    issues.push("Renamed duplicate “" + raw + "” to “" + name + "”.");
  return name;
}
// Keep only requested boundaries. A full UTF-16 map is expensive for long interviews.
export function offsets(raw: string, wanted: Set<number>, outgoing = false) {
  const positions = new Map<number, number>();
  let cp = 0,
    pos = 0;
  for (const c of raw) {
    const key = outgoing ? pos : cp;
    if (wanted.has(key)) positions.set(key, outgoing ? cp : pos);
    cp++;
    pos += c.length;
  }
  positions.set(outgoing ? pos : cp, outgoing ? cp : pos);
  return positions;
}
export function memoText(p: Project, n: JSONContent): string {
  if (n.type === "text") return n.text ?? "";
  if (n.type === "hardBreak") return "\n";
  if (n.type === "reference")
    return "@" + (label(p, n.attrs as Ref) ?? "[removed]");
  if (n.type === "evidence") return n.attrs!.original;
  return (n.content ?? [])
    .map((c) => memoText(p, c))
    .join(
      n.type === "paragraph" || n.type === "heading"
        ? ""
        : n.type === "tableRow"
          ? "\t"
          : "\n",
    );
}
export function exportWarnings(p: Project) {
  const issues: string[] = [];
  if (p.team)
    issues.push(
      "Imported coder returns are omitted, including their coding, annotations and memos.",
    );
  for (const m of p.memos ?? []) {
    issues.push(
      m.title +
        " — exported as plain text. Formatting, folders, tags and inline link positions are omitted.",
    );
    for (const n of nodes(m.body))
      if (n.type === "evidence" && n.attrs) {
        const a = n.attrs;
        if (
          p.docs.find((d) => d.id === a.target)?.text.slice(a.start, a.end) !==
          a.original
        )
          issues.push(
            m.title +
              " — a changed or removed quotation stays in the memo as text only.",
          );
      }
  }
  for (const d of p.docs) {
    if (d.quotations?.length)
      issues.push(
        d.name +
          " — " +
          d.quotations.length +
          " collection quotations omitted.",
      );
    if (d.folder || d.favourite)
      issues.push(d.name + " — folder and favourite status omitted.");
    for (const a of d.attributes ?? [])
      if (variableType(a) === "Text" && a.type !== "Text")
        issues.push(d.name + " — " + a.name + " exported as text.");
  }
  p.codes.forEach((c, k) => {
    const a = details(p, k);
    if (a.inclusion || a.exclusion || a.example || a.shortcut)
      issues.push(c + " — examples, coding rules and shortcuts omitted.");
  });
  if (p.history?.length) issues.push("Local activity history is omitted.");
  if (p.queries?.length || p.stopwords)
    issues.push(
      "Saved queries and stopwords are Ote settings and are omitted.",
    );
  return issues;
}
function variableType(a: Attribute) {
  if (!a.value || !validAttribute(a)) return "Text";
  if (a.type === "Number")
    return /^[-+]?\d+(\.\d+)?$/.test(a.value) ? "Float" : "Text";
  return a.type === "Category" ? "Text" : a.type;
}
export function encodeProject(p: Project, exclusive = false) {
  const xml = document.implementation.createDocument(ns, "Project");
  const root = xml.documentElement;
  const files: Record<string, Uint8Array> = {};
  function add(
    parent: Element,
    tag: string,
    attrs: Record<string, string> = {},
    text?: string,
  ) {
    const el = xml.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (text !== undefined) el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  function ref(el: Element, tag: string, targetGUID: string) {
    add(el, tag, { targetGUID });
  }
  function file(guid: string, value: string) {
    const name = guid + ".txt";
    files["sources/" + name] = strToU8(value);
    return "internal://" + name;
  }
  root.setAttribute("name", "Ote project");
  root.setAttribute("origin", exclusive ? "Ote 0.1 (exclusive)" : "Ote 0.1");
  const memos = (p.memos ?? []).map((m) => ({
    m,
    guid: id(),
    items: nodes(m.body),
  }));
  function refs(el: Element, kind: string, target: string) {
    for (const { guid, items } of memos)
      if (
        items.some(
          (n) =>
            n.type === "reference" &&
            n.attrs?.kind === kind &&
            n.attrs.target === target,
        )
      )
        ref(el, "NoteRef", guid);
  }
  const codes = p.codes.map((name, k) => {
    const el = xml.createElementNS(ns, "Code");
    const info = details(p, k);
    el.setAttribute("guid", id());
    el.setAttribute("name", name);
    el.setAttribute("isCodable", "true");
    el.setAttribute("color", palette[info.color]);
    if (info.definition) add(el, "Description", {}, info.definition);
    refs(el, "code", name);
    return el;
  });
  if (codes.length) {
    const top = add(add(root, "CodeBook"), "Codes");
    codes.forEach((el, k) => {
      const parent = details(p, k).parent;
      (parent === null ? top : codes[parent]).appendChild(el);
    });
  }
  const documents = p.docs.map((d) => ({ d, guid: id() }));
  const variables = new Map<string, string>();
  const key = (a: Attribute) => JSON.stringify([a.name, variableType(a)]);
  let vars: Element | undefined;
  for (const { d } of documents)
    for (const a of d.attributes ?? []) {
      if (variables.has(key(a))) continue;
      const guid = id();
      variables.set(key(a), guid);
      add((vars ??= add(root, "Variables")), "Variable", {
        guid,
        name: a.name,
        typeOfVariable: variableType(a),
      });
    }
  let cases: Element | undefined;
  const people = new Map<string, Element>();
  for (const { d, guid } of documents)
    if (d.participant) {
      let person = people.get(d.participant);
      if (!person) {
        person = add((cases ??= add(root, "Cases")), "Case", {
          guid: id(),
          name: d.participant,
        });
        people.set(d.participant, person);
      }
      ref(person, "SourceRef", guid);
    }
  const sources = documents.length ? add(root, "Sources") : null;
  for (const { d, guid } of documents) {
    const el = add(sources!, "TextSource", {
      guid,
      name: d.name,
      plainTextPath: file(guid, d.text),
    });
    const linked = memos.flatMap(({ items, guid }) =>
      items.flatMap((n) => {
        const a = n.attrs;
        return n.type === "evidence" &&
          a &&
          a.target === d.id &&
          a.original === d.text.slice(a.start, a.end)
          ? [{ start: Number(a.start), end: Number(a.end), guid }]
          : [];
      }),
    );
    const index = offsets(
      d.text,
      new Set([...d.marks, ...linked].flatMap((m) => [m.start, m.end])),
      true,
    );
    const selections = new Map<string, Element>();
    function selection({ start, end }: Span) {
      const key = start + "-" + end;
      if (!selections.has(key)) {
        const a = index.get(start),
          b = index.get(end);
        if (a === undefined || b === undefined || a >= b)
          throw Error(d.name + " has an invalid character boundary.");
        selections.set(
          key,
          add(el, "PlainTextSelection", {
            guid: id(),
            startPosition: String(a),
            endPosition: String(exclusive ? b : b - 1),
          }),
        );
      }
      return selections.get(key)!;
    }
    for (const m of d.marks)
      if ("memo" in m) {
        // Keep separate annotations at identical offsets as separate selections.
        const sel = selection(m);
        add(sel, "Description", {}, m.memo);
        selections.delete(m.start + "-" + m.end);
      }
    for (const m of d.marks)
      if ("code" in m)
        ref(
          add(selection(m), "Coding", { guid: id() }),
          "CodeRef",
          codes[m.code].getAttribute("guid")!,
        );
    for (const link of linked) ref(selection(link), "NoteRef", link.guid);
    refs(el, "document", d.id!);
    for (const a of d.attributes ?? []) {
      const v = add(el, "VariableValue"),
        type = variableType(a);
      ref(v, "VariableRef", variables.get(key(a))!);
      add(
        v,
        type + "Value",
        {},
        type === "Boolean"
          ? String(/^(true|yes|1)$/i.test(a.value.trim()))
          : a.value,
      );
    }
  }
  if (memos.length) {
    const notes = add(root, "Notes");
    for (const { m, guid } of memos) {
      const note = add(notes, "Note", {
        guid,
        name: m.title,
        plainTextPath: file(guid, memoText(p, m.body)),
      });
      refs(note, "memo", m.id);
    }
  }
  let sets: Element | undefined;
  const names = new Set([
    ...documents.flatMap(({ d }) => groups(d)),
    ...p.codes.flatMap((_, k) => details(p, k).sets ?? []),
  ]);
  for (const name of names) {
    const set = add((sets ??= add(root, "Sets")), "Set", { name, guid: id() });
    codes.forEach((el, k) => {
      if (details(p, k).sets?.includes(name))
        ref(set, "MemberCode", el.getAttribute("guid")!);
    });
    for (const { d, guid } of documents)
      if (groups(d).includes(name)) ref(set, "MemberSource", guid);
  }
  for (const { m, guid } of memos) if (m.project) ref(root, "NoteRef", guid);
  const body = new XMLSerializer().serializeToString(xml);
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(body))
    throw Error("Unsupported control character in project metadata.");
  files["project.qde"] = strToU8(
    '<?xml version="1.0" encoding="UTF-8"?>\n' + body,
  );
  if (
    Object.values(files).reduce((total, f) => total + f.length, 0) > maxBytes ||
    Object.keys(files).length > 10000
  )
    throw Error("Project exceeds the 64 MB or 10,000 file exchange limit.");
  const result = zipSync(files);
  if (result.length > maxBytes)
    throw Error("Compressed project exceeds the 64 MB exchange limit.");
  return result;
}
const children = (el: Element, tag: string) =>
  Array.from(el.children).filter(
    (c) => c.localName === tag && c.namespaceURI === ns,
  );
const attr = (el: Element, key: string) => el.getAttribute(key) ?? "";
const guid = (el: Element) =>
  attr(el, "guid").replace(/[{}]/g, "").toLowerCase();
const target = (el: Element) =>
  attr(el, "targetGUID").replace(/[{}]/g, "").toLowerCase();
const description = (el: Element) =>
  children(el, "Description")[0]?.textContent ?? "";
const section = (el: Element, name: string) =>
  children(el, name).flatMap((c) => Array.from(c.children));
function nearest(raw: string): Color {
  const rgb = (hex: string) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const values = rgb(
    raw.length === 4 ? raw.replace(/[a-f\d]/gi, (c) => c + c) : raw,
  );
  const distance = (c: Color) =>
    rgb(palette[c]).reduce((sum, n, i) => sum + (n - values[i]) ** 2, 0);
  return (Object.keys(palette) as Color[]).sort(
    (a, b) => distance(a) - distance(b),
  )[0];
}
function archive(bytes: Uint8Array) {
  if (bytes.length > maxBytes) throw Error("Choose a QDPX file under 64 MB.");
  const files = unpack(
    bytes,
    (name) => name.endsWith(".qde") || name.startsWith("sources/"),
  );
  const paths = new Map(Object.keys(files).map((k) => [k.toLowerCase(), k]));
  const xmls = [...paths.keys()].filter(
    (k) => k.endsWith(".qde") && !k.includes("/"),
  );
  if (xmls.length !== 1)
    throw Error("Expected one .qde project file at the top of the archive.");
  const decode = (k: string) =>
    new TextDecoder("utf-8", { fatal: true }).decode(files[paths.get(k)!]);
  const xml = decode(xmls[0]);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw Error("Unsupported XML declaration.");
  const root = new DOMParser().parseFromString(
    xml,
    "application/xml",
  ).documentElement;
  if (root.localName !== "Project" || root.namespaceURI !== ns)
    throw Error("Expected a REFI-QDA Project 1.0 document.");
  function read(el: Element) {
    const inline = children(el, "PlainTextContent")[0];
    if (inline) return inline.textContent ?? "";
    const path = attr(el, "plainTextPath");
    if (!/^internal:\/\//i.test(path)) return;
    const relative = path.slice(11).replace(/^sources\//i, "");
    const k = "sources/" + relative.toLowerCase();
    if (paths.has(k)) return decode(k);
    const decoded = decodeURIComponent(k);
    if (paths.has(decoded)) return decode(decoded);
  }
  return { root, read };
}
// Only infer the convention for versions checked against actual project files.
// Keep the preview and manual override for archives edited by another tool.
const exclusiveOrigins = new Set([
  "Ote 0.1 (exclusive)",
  "ATLAS.ti for Windows 9.1.3.0",
  "NVivo for Windows 20.1",
  "MAXQDA 2020 (Release 20.2.1)",
]);
export function exclusiveEnd(origin: string) {
  return exclusiveOrigins.has(origin.trim());
}
export function decodeProject(
  bytes: Uint8Array,
  mode: "auto" | "inclusive" | "exclusive" = "auto",
): Report {
  const { root, read } = archive(bytes);
  const origin = attr(root, "origin");
  const exclusive =
    mode === "exclusive" || (mode === "auto" && exclusiveEnd(origin));
  const issues: string[] = [];
  const p: Project = { docs: [], codes: [], details: [], memos: [] };
  const codeIds = new Map<string, number>(),
    docs = new Map<string, Doc>(),
    notes = new Map<string, Memo>();
  let review = false;
  const name = (el: Element) =>
    attr(el, "name").trim() || el.localName + " " + guid(el).slice(0, 8);
  const seen = new Set<string>();
  for (const el of Array.from(root.querySelectorAll("[guid]"))) {
    if (!guid(el) || seen.has(guid(el)))
      throw Error("Duplicate or empty identifier on " + name(el) + ".");
    seen.add(guid(el));
  }
  if (description(root))
    issues.push(
      "Project description omitted. Ote stores project notes as memos.",
    );
  for (const el of section(root, "Notes")) {
    const text = read(el);
    if (text === undefined || !guid(el)) {
      issues.push(
        name(el) + " — skipped note without internal plain text or identifier.",
      );
      continue;
    }
    const m: Memo = {
      id: guid(el),
      title: unique(
        name(el),
        p.memos!.map((m) => m.title),
        issues,
      ),
      tags: "",
      folder: "",
      project: false,
      body: {
        type: "doc",
        content: text.split(/\r\n?|\n/).map((line) => ({
          type: "paragraph",
          content: line ? [{ type: "text", text: line }] : [],
        })),
      },
    };
    notes.set(m.id, m);
    p.memos!.push(m);
    if (attr(el, "richTextPath"))
      issues.push(m.title + " — imported plain text only.");
    if (children(el, "PlainTextSelection").length)
      issues.push(m.title + " — coding inside notes is unsupported.");
  }
  const pendingRefs: { m: Memo; n: JSONContent }[] = [];
  function links(el: Element, make?: (m: Memo) => JSONContent) {
    for (const ref of children(el, "NoteRef")) {
      const m = notes.get(target(ref));
      if (!m) {
        issues.push(name(el) + " — unresolved note " + target(ref));
        continue;
      }
      if (!make) {
        m.project = true;
        continue;
      }
      const n = make(m);
      // Ote writes readable quotation text alongside the link. Restore a matching
      // paragraph in place instead of adding another copy on every round trip.
      if (origin.startsWith("Ote ") && n.type === "evidence" && n.attrs) {
        const lines = n.attrs.original.split("\n");
        const content = m.body.content!;
        const at = content.findIndex((_, i) =>
          lines.every(
            (line: string, k: number) =>
              content[i + k]?.type === "paragraph" &&
              memoText(p, content[i + k]) === line,
          ),
        );
        if (at >= 0) {
          content.splice(at, lines.length, n);
          continue;
        }
      }
      if (n.type === "reference") pendingRefs.push({ m, n });
      else m.body.content!.push(n);
    }
  }
  links(root);
  for (const el of section(root, "Notes"))
    links(el, () => ({
      type: "reference",
      attrs: { kind: "memo", target: guid(el) },
    }));
  const todo = section(root, "CodeBook")
    .flatMap((c) => children(c, "Code"))
    .reverse()
    .map((el) => ({ el, parent: null as number | null }));
  while (todo.length) {
    const { el, parent } = todo.pop()!;
    if (!guid(el)) throw Error("Missing code identifier for " + name(el));
    const k = p.codes.length;
    const title = unique(name(el), p.codes, issues);
    p.codes.push(title);
    codeIds.set(guid(el), k);
    const info = { ...details(p, k), parent, definition: description(el) };
    const color = attr(el, "color").toLowerCase();
    if (color) {
      info.color = nearest(color);
      if (color !== palette[info.color])
        issues.push(title + " — mapped " + color + " to " + info.color + ".");
    }
    if (attr(el, "isCodable") === "false")
      issues.push(title + " — imported as a codable parent.");
    p.details!.push(info);
    links(el, () => ({
      type: "reference",
      attrs: { kind: "code", target: title },
    }));
    for (const child of children(el, "Code").reverse())
      todo.push({ el: child, parent: k });
  }
  const variables = new Map(
    section(root, "Variables").map((v) => [guid(v), name(v)]),
  );
  function attributes(el: Element, d: Doc) {
    for (const v of children(el, "VariableValue")) {
      const r = children(v, "VariableRef")[0],
        value = v.children[1];
      const key = r && variables.get(target(r));
      if (!key || !value) {
        issues.push(d.name + " — missing variable or value.");
        continue;
      }
      const type = value.localName;
      const a: Attribute = {
        name: key,
        value: value.textContent ?? "",
        type:
          type === "DateValue"
            ? "Date"
            : type === "BooleanValue"
              ? "Boolean"
              : type === "IntegerValue" || type === "FloatValue"
                ? "Number"
                : "Text",
      };
      if (!validAttribute(a) || type === "DateTimeValue") {
        a.type = "Text";
        issues.push(d.name + " — " + key + " imported as text.");
      }
      d.attributes ??= [];
      if (d.attributes.some((x) => x.name === key)) {
        issues.push(d.name + " — duplicate attribute " + key + " skipped.");
        continue;
      }
      d.attributes.push(a);
    }
  }
  for (const el of section(root, "Sources")) {
    if (el.localName !== "TextSource") {
      issues.push(name(el) + " — skipped " + el.localName + ".");
      continue;
    }
    const raw = read(el);
    if (raw === undefined || !guid(el)) {
      issues.push(
        name(el) +
          " — skipped source without internal plain text or identifier.",
      );
      continue;
    }
    const d: Doc = {
      name: name(el),
      id: guid(el),
      text: raw.replace(/\r\n?/g, "\n"),
      marks: [],
    };
    docs.set(d.id!, d);
    p.docs.push(d);
    attributes(el, d);
    if (attr(el, "richTextPath") || description(el))
      issues.push(
        d.name +
          " — only plain source text is retained. Formatting and source descriptions are omitted.",
      );
    links(el, () => ({
      type: "reference",
      attrs: { kind: "document", target: d.id },
    }));
    const selections = children(el, "PlainTextSelection");
    const positions = offsets(
      raw,
      new Set(
        selections.flatMap((s) => [
          Number(attr(s, "startPosition")),
          Number(attr(s, "endPosition")) + (exclusive ? 0 : 1),
        ]),
      ),
    );
    // Convert raw UTF-16 offsets after accounting for both characters of CRLF.
    let skipped = 0,
      previous = 0;
    for (const [key, pos] of positions) {
      if (raw[pos - 1] === "\r" && raw[pos] === "\n") {
        positions.delete(key);
        continue;
      }
      skipped += raw.slice(previous, pos).match(/\r\n/g)?.length ?? 0;
      positions.set(key, pos - skipped);
      previous = pos;
    }
    function apply(s: Element, range: Span) {
      for (const c of children(s, "Coding")) {
        const ref = children(c, "CodeRef")[0];
        const code = ref ? codeIds.get(target(ref)) : undefined;
        if (code === undefined) {
          issues.push(d.name + " — unresolved code on " + guid(c));
          continue;
        }
        d.marks.push({ ...range, code });
        attach(c, range);
      }
    }
    function attach(s: Element, range: Span) {
      links(s, () => ({
        type: "evidence",
        attrs: {
          ...range,
          target: d.id,
          original: d.text.slice(range.start, range.end),
        },
      }));
    }
    if (d.text) apply(el, { start: 0, end: d.text.length });
    for (const s of selections) {
      const a = attr(s, "startPosition"),
        b = attr(s, "endPosition");
      const start = positions.get(Number(a)),
        end = positions.get(Number(b) + (exclusive ? 0 : 1));
      if (
        !/^\d+$/.test(a) ||
        !/^\d+$/.test(b) ||
        start === undefined ||
        end === undefined ||
        !(start < end)
      ) {
        issues.push(
          d.name +
            " — skipped invalid range " +
            a +
            "–" +
            b +
            " (" +
            guid(s) +
            ").",
        );
        review = true;
        continue;
      }
      const range = { start, end };
      if (
        mode !== "auto" ||
        !["Ote 0.1", "Ote 0.1 (exclusive)"].includes(origin) ||
        raw.includes("\r")
      )
        review = true;
      apply(s, range);
      attach(s, range);
      const memo = description(s);
      if (memo) d.marks.push({ ...range, memo });
      if (
        !memo &&
        !children(s, "Coding").length &&
        !children(s, "NoteRef").length
      )
        issues.push(d.name + " — unlinked selection " + guid(s) + " skipped.");
    }
  }
  // Resolve only after all documents and codes are available. This also keeps
  // repeated exchanges from appending a second copy of each reference.
  for (const { m, n } of pendingRefs) {
    const text = memoText(p, n);
    const paragraph = m.body.content!.find(
      (block) =>
        block.type === "paragraph" &&
        block.content?.some((item) => item.text?.includes(text)),
    );
    const at =
      paragraph?.content?.findIndex((item) => item.text?.includes(text)) ?? -1;
    if (origin.startsWith("Ote ") && paragraph?.content && at >= 0) {
      const value = paragraph.content[at].text!;
      const index = value.indexOf(text);
      const before = value.slice(0, index),
        after = value.slice(index + text.length);
      paragraph.content.splice(
        at,
        1,
        ...(before ? [{ type: "text", text: before }] : []),
        n,
        ...(after ? [{ type: "text", text: after }] : []),
      );
    } else m.body.content!.push({ type: "paragraph", content: [n] });
  }
  for (const c of section(root, "Cases")) {
    const refs = children(c, "SourceRef");
    if (
      !refs.length ||
      children(c, "SelectionRef").length ||
      children(c, "CodeRef").length
    )
      issues.push(
        name(c) + " — only whole-document case membership is supported.",
      );
    for (const ref of refs) {
      const d = docs.get(target(ref));
      if (!d || d.participant) {
        issues.push(
          name(c) +
            " — unresolved or additional participant for " +
            target(ref),
        );
        continue;
      }
      d.participant = name(c);
      attributes(c, d);
    }
  }
  for (const set of section(root, "Sets")) {
    const title = name(set);
    for (const r of children(set, "MemberSource")) {
      const d = docs.get(target(r));
      if (!d || title.includes(",")) {
        issues.push(title + " — skipped source group membership " + target(r));
        continue;
      }
      d.group = [...new Set([...groups(d), title])].join(", ");
    }
    for (const r of children(set, "MemberCode")) {
      const k = codeIds.get(target(r));
      if (k === undefined) {
        issues.push(title + " — skipped unknown code " + target(r));
        continue;
      }
      (p.details![k].sets ??= []).push(title);
    }
    if (children(set, "MemberNote").length)
      issues.push(title + " — note sets are unsupported.");
  }
  for (const tag of ["Users", "Graphs", "Links"])
    for (const item of section(root, tag))
      issues.push(name(item) + " — " + tag + " are not imported.");
  if (!p.docs.length && !p.codes.length && !p.memos!.length)
    throw Error(
      "No supported text documents, codes or notes found. " + issues.join(" "),
    );
  let duplicates = 0;
  for (const doc of p.docs) {
    const marks = uniqueMarks(doc.marks);
    duplicates += doc.marks.length - marks.length;
    doc.marks = marks;
  }
  if (duplicates)
    issues.push(
      "Duplicate code assignments combined: " +
        duplicates +
        ". Each code counts once per exact passage.",
    );
  return { project: p, issues, origin, review };
}

const bookNS = "urn:QDA-XML:codebook:1.0";
export function encodeBook(p: Project) {
  if (!p.codes.length) throw Error("Add codes first.");
  const xml = document.implementation.createDocument(bookNS, "CodeBook");
  const root = xml.documentElement;
  root.setAttribute("origin", "Ote");
  function add(
    parent: Element,
    tag: string,
    attrs: Record<string, string> = {},
  ) {
    const el = xml.createElementNS(bookNS, tag);
    for (const [key, value] of Object.entries(attrs))
      el.setAttribute(key, value);
    parent.appendChild(el);
    return el;
  }
  const codes = add(root, "Codes");
  const entries = p.codes.map((name, k) => {
    const info = details(p, k);
    const el = add(codes, "Code", {
      name,
      guid: id(),
      color: palette[info.color],
      isCodable: "true",
    });
    if (info.definition) add(el, "Description").textContent = info.definition;
    return el;
  });
  const sets = new Map<string, Element>();
  let container: Element | undefined;
  entries.forEach((el, k) => {
    const { parent, sets: members } = details(p, k);
    if (parent !== null) entries[parent].appendChild(el);
    for (const name of members ?? []) {
      if (!sets.has(name))
        sets.set(
          name,
          add((container ??= add(root, "Sets")), "Set", { name, guid: id() }),
        );
      add(sets.get(name)!, "MemberCode", { guid: guid(el) });
    }
  });
  const body = new XMLSerializer().serializeToString(xml);
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(body))
    throw Error("Unsupported control character in codebook.");
  return strToU8(body);
}
export function decodeBook(p: Project, body: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(body))
    throw Error("Unsupported XML declarations.");
  const root = new DOMParser().parseFromString(
    body,
    "application/xml",
  ).documentElement;
  if (root.namespaceURI !== bookNS || root.localName !== "CodeBook")
    throw Error("Expected a REFI-QDA 1.0 codebook.");
  const codes = [...p.codes],
    info = p.codes.map((_, k) => details(p, k)),
    issues: string[] = [];
  const ids = new Map<string, number>(),
    parents = new Map<Element, number>();
  const all = (tag: string) =>
    Array.from(root.getElementsByTagNameNS(bookNS, tag));
  for (const el of all("Code")) {
    const key = guid(el),
      name = attr(el, "name").trim(),
      k = codes.length;
    if (!key || ids.has(key) || !name)
      throw Error("Missing code name or missing or duplicate identifier.");
    ids.set(key, k);
    parents.set(el, k);
    codes.push(unique(name, codes, issues));
    const item = {
      ...details(p, k),
      parent: parents.get(el.parentElement!) ?? null,
      definition:
        Array.from(el.children).find((c) => c.localName === "Description")
          ?.textContent ?? "",
    };
    const color = attr(el, "color").toLowerCase();
    if (color) {
      item.color = nearest(color);
      if (color !== palette[item.color])
        issues.push(name + " · mapped colour to " + item.color);
    }
    if (["false", "0"].includes(attr(el, "isCodable")))
      issues.push(name + " · parent becomes codable");
    info.push(item);
  }
  if (!ids.size) throw Error("No codes found.");
  for (const set of all("Set")) {
    const name = attr(set, "name").trim();
    for (const child of Array.from(set.children)) {
      if (child.localName === "Description") {
        issues.push(name + " · skipped set description");
        continue;
      }
      const k = ids.get(guid(child));
      if (k === undefined || !name)
        issues.push(name + " · skipped unknown membership " + guid(child));
      else (info[k].sets ??= []).push(name);
    }
  }
  return { project: { ...p, codes, details: info }, issues };
}
