import type { Sheet, Role, Entry } from "./documents";
import { normalize } from "./documents";
import { decodeText, type Encoding } from "./textEncoding";
import Papa from "papaparse";
import { unpack, maxBytes, xmlText } from "./archive";
export type Input = { file: File; path: string; encoding?: Encoding };
export type Batch = {
  entries: Entry[];
  sheets: Sheet[];
  issues: string[];
  retry?: Input[];
};
function word(bytes: Uint8Array, issues: string[], name: string) {
  const notes = new Set<string>();
  const note = (s: string) => notes.add(s);
  const files = unpack(bytes, (path) => {
    if (/^word\/(footnotes|endnotes)\.xml$/.test(path))
      note("Footnotes and endnotes omitted.");
    if (path === "word/comments.xml") note("Comments omitted.");
    return path === "word/document.xml";
  });
  const xml = files["word/document.xml"];
  if (!xml) throw Error("Missing Word document body");
  const tree = new DOMParser().parseFromString(xmlText(xml), "application/xml");
  const ns = tree.documentElement.namespaceURI;
  if (
    tree.querySelector("parsererror") ||
    !ns ||
    ![
      "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
      "http://purl.oclc.org/ooxml/wordprocessingml/main",
    ].includes(ns)
  )
    throw Error("Unreadable Word document");
  const body = tree.getElementsByTagNameNS(ns, "body")[0];
  if (!body) throw Error("Missing Word document body");
  const mc = "http://schemas.openxmlformats.org/markup-compatibility/2006";
  const revisions =
    "Tracked changes present. Imported the revised wording, omitting deleted and moved-from text.";
  const tokens = new Map([
    ["tab", "\t"],
    ["br", "\n"],
    ["cr", "\n"],
    ["noBreakHyphen", "\u2011"],
    ["softHyphen", "\u00ad"],
  ]);
  // Visit each paragraph once. Nested text boxes have their own paragraphs.
  function visit(el: Element, out: string[], inline: boolean, depth: number) {
    if (depth > 256)
      throw Error("Word document nesting exceeds the import limit");
    const tag = el.localName;
    if (el.namespaceURI === mc && tag === "AlternateContent") {
      const options = Array.from(el.children);
      const choice =
        options.find((c) => c.localName === "Choice") ??
        options.find((c) => c.localName === "Fallback");
      if (choice) visit(choice, out, inline, depth + 1);
      return;
    }
    if (el.namespaceURI === ns) {
      switch (tag) {
        case "pPr":
        case "rPr":
        case "tblPr":
        case "sectPr":
          return;
        case "del":
        case "moveFrom":
          note(revisions);
          return;
        case "moveTo":
        case "ins":
          note(revisions);
          break;
        case "commentReference":
        case "commentRangeStart":
          note("Comments omitted.");
          return;
        case "footnoteReference":
        case "endnoteReference":
          note("Footnotes and endnotes omitted.");
          return;
        case "p": {
          const parts: string[] = [];
          for (const child of el.children) visit(child, parts, true, depth + 1);
          out.push(parts.join(""));
          return;
        }
        case "txbxContent": {
          note("Text boxes included at their anchor. Check reading order.");
          const lines: string[] = [];
          for (const child of el.children)
            visit(child, lines, false, depth + 1);
          out.push(lines.join("\n"));
          return;
        }
      }
      if (
        inline &&
        el.parentElement?.namespaceURI === ns &&
        el.parentElement.localName === "r"
      ) {
        if (tag === "t") {
          out.push(el.textContent ?? "");
          return;
        }
        const token = tokens.get(tag);
        if (token !== undefined) {
          out.push(token);
          return;
        }
      }
    }
    for (const child of el.children) visit(child, out, inline, depth + 1);
  }
  const paragraphs: string[] = [];
  visit(body, paragraphs, false, 0);
  for (const message of notes) issues.push(name + " · " + message);
  return paragraphs.join("\n");
}
async function pdf(bytes: Uint8Array, issues: string[], name: string) {
  const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  lib.GlobalWorkerOptions.workerSrc = (
    await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")
  ).default;
  const task = lib.getDocument({
    data: bytes,
    useSystemFonts: true,
    maxImageSize: 16000000,
  });
  try {
    const doc = await task.promise;
    const out: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      let text = "";
      for (const item of items)
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : "");
      if (!text.trim())
        issues.push(name + " · No selectable text on page " + i);
      out.push(text.trimEnd());
    }
    return out.join("\n\n");
  } finally {
    await task.destroy();
  }
}
function makeSheet(rows: string[][], title: string, folder: string): Sheet {
  if (rows.length < 2) throw Error("Expected headings followed by data");
  const width = rows.reduce((n, r) => Math.max(n, r.length), 0);
  const headers: string[] = [];
  for (let k = 0; k < width; k++) {
    const h = rows[0][k]?.trim() || "Column " + (k + 1);
    let label = h;
    for (let n = 2; headers.includes(label); n++) label = h + " (" + n + ")";
    headers.push(label);
  }
  const roles: Role[] = headers.map((h) =>
    /^(id|participant[ _-]?(id)?|case id)$/i.test(h)
      ? "Participant ID"
      : /^(document|file)( name)?$/i.test(h)
        ? "Document name"
        : /^group$/i.test(h)
          ? "Group"
          : /^(answer|response|q\d+|question)\b/i.test(h) || h.endsWith("?")
            ? "Answer"
            : "Text",
  );
  return {
    title,
    folder,
    rows: [headers, ...rows.slice(1)],
    roles,
    update: !roles.includes("Answer"),
    structural: false,
  };
}
export async function readFiles(inputs: Input[]): Promise<Batch> {
  const entries: Entry[] = [],
    sheets: Sheet[] = [],
    issues: string[] = [];
  const retry: Input[] = [];
  for (const { file, path, encoding } of inputs) {
    const name = file.name,
      ext = name.split(".").pop()?.toLowerCase();
    const folder = normalize(path);
    try {
      if (name.startsWith(".") || name.startsWith("~$")) continue;
      if (file.size > maxBytes) throw Error("Choose a file under 64 MB.");
      if (ext === "xlsx") {
        const parts = unpack(
          new Uint8Array(await file.arrayBuffer()),
          (name) => name.endsWith(".xml") || name.endsWith(".rels"),
        );
        for (const bytes of Object.values(parts)) xmlText(bytes);

        const read = (await import("read-excel-file/browser")).default;
        for (const { sheet, data } of await read(file)) {
          try {
            sheets.push(
              makeSheet(
                data.map((row) =>
                  Array.from(row, (v) =>
                    v instanceof Date
                      ? v.toISOString().slice(0, 10)
                      : String(v ?? "").replace(/\r\n?/g, "\n"),
                  ),
                ),
                name + " · " + sheet,
                folder,
              ),
            );
          } catch (e) {
            issues.push(name + " · " + sheet + " · " + String(e));
          }
        }
        continue;
      }
      if (!["csv", "txt", "md", "docx", "pdf", "odt"].includes(ext || ""))
        throw Error("Unsupported file type");
      const bytes = new Uint8Array(await file.arrayBuffer());
      function plain() {
        try {
          const result = decodeText(bytes, encoding);
          if (result.encoding !== "utf-8")
            issues.push(
              name +
                " · Read as " +
                result.encoding.toUpperCase() +
                ". Check accents and punctuation in the preview.",
            );
          return result.text;
        } catch (e) {
          retry.push({ file, path });
          throw e;
        }
      }
      const text = (
        ext === "odt"
          ? odt(bytes)
          : ext === "docx"
            ? word(bytes, issues, name)
            : ext === "pdf"
              ? await pdf(bytes, issues, name)
              : plain()
      ).replace(/\r\n?/g, "\n");
      if (ext === "csv") {
        const parsed = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
        const error = parsed.errors.find(
          (e) => e.code !== "UndetectableDelimiter",
        );
        if (error) throw Error(error.message);
        sheets.push(makeSheet(parsed.data, name, folder));
        continue;
      }
      if (!text.trim()) throw Error("No readable text");
      entries.push({ doc: { name, text, marks: [], folder } });
    } catch (e) {
      issues.push(name + " · " + String(e));
    }
  }
  return { entries, sheets, issues, retry };
}
export async function dropped(items: DataTransferItem[]) {
  const inputs: Input[] = [];
  async function visit(entry: FileSystemEntry, path: string) {
    if (entry.isFile) {
      const file = await new Promise<File>((ok, no) =>
        (entry as FileSystemFileEntry).file(ok, no),
      );
      inputs.push({ file, path });
    } else {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      while (true) {
        const block = await new Promise<FileSystemEntry[]>((ok, no) =>
          reader.readEntries(ok, no),
        );
        if (!block.length) break;
        for (const child of block) await visit(child, path + "/" + entry.name);
      }
    }
  }
  const entries = items.map((i) => i.webkitGetAsEntry?.());
  if (!entries.some(Boolean))
    return items.flatMap((i) => {
      const file = i.getAsFile();
      return file ? [{ file, path: "" }] : [];
    });
  for (const entry of entries) if (entry) await visit(entry, "");
  return inputs;
}

function odt(bytes: Uint8Array) {
  const part = unpack(bytes, (name) => name === "content.xml")["content.xml"];
  if (!part) throw Error("Missing OpenDocument body");
  const doc = new DOMParser().parseFromString(xmlText(part), "application/xml");
  const body = doc.getElementsByTagNameNS(
    "urn:oasis:names:tc:opendocument:xmlns:office:1.0",
    "text",
  )[0];
  if (!body) throw Error("Unreadable OpenDocument");
  const ns = "urn:oasis:names:tc:opendocument:xmlns:text:1.0";
  let spaces = 0;
  for (const el of Array.from(body.getElementsByTagNameNS(ns, "*"))) {
    if (el.localName === "tab") el.replaceWith("\t");
    if (el.localName === "line-break") el.replaceWith("\n");
    if (el.localName === "s") {
      const count = Number(el.getAttributeNS(ns, "c") ?? 1);
      if (
        !Number.isSafeInteger(count) ||
        count < 1 ||
        (spaces += count) > maxBytes
      )
        throw Error("Invalid space count");
      el.replaceWith(" ".repeat(count));
    }
  }
  return Array.from(body.getElementsByTagNameNS(ns, "*"))
    .filter((e) => ["p", "h"].includes(e.localName))
    .map((e) => e.textContent)
    .join("\n");
}
