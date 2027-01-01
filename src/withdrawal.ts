import { change, details } from "./codebook";
import { detachSource, guardCoding, protectedSource } from "./collaboration";
import { folders } from "./documents";
import { mapMemos } from "./memos";
import type { Project } from "./model";

// In vivo labels are ordinary codes. Only suggest replacements for exact
// matches, and let the researcher review the names before making a copy.
export function quotedCodes(p: Project, index: number) {
  const doc = p.docs[index];
  const names = new Map<number, string>();
  const used = new Set(p.codes);
  let number = 1;
  for (const mark of doc.marks) {
    if (!("code" in mark) || names.has(mark.code)) continue;
    if (doc.text.slice(mark.start, mark.end).trim() !== p.codes[mark.code])
      continue;
    while (used.has("Code " + number)) number++;
    const name = "Code " + number++;
    names.set(mark.code, name);
    used.add(name);
  }
  return names;
}

export function withdrawalCopy(
  p: Project,
  index: number,
  labels: Map<number, string>,
): Project {
  const doc = p.docs[index];
  if (!doc?.id || protectedSource(p, doc))
    throw Error("This shared transcript is read-only.");
  const docs = p.docs.filter((_, j) => j !== index);
  let next: Project = {
    ...p,
    docs,
    codingRound: crypto.randomUUID(),
    history: [],
    folders: folders({ docs, codes: p.codes }),
    memos: mapMemos(p.memos, (node) => {
      if (!node.attrs || node.attrs.target !== doc.id) return node;
      const marker = { type: "text", text: "[Document removed]" };
      if (node.type === "evidence")
        return { type: "paragraph", content: [marker] };
      if (node.type === "reference" && node.attrs.kind === "document")
        return marker;
      return node;
    }),
  };
  for (const [k, name] of labels) {
    if (name.trim() !== next.codes[k])
      next = change(next, k, name, details(next, k));
  }
  const reviewed = new Map(p.codes.map((old, k) => [old, next.codes[k]]));
  next = detachSource(next, doc, reviewed);
  guardCoding(p, next);
  return next;
}
