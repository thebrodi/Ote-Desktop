import type { JSONContent } from "@tiptap/core";
import type { Project, Span } from "./model";
export type Memo = {
  id: string;
  title: string;
  folder: string;
  tags: string;
  project: boolean;
  body: JSONContent;
};
export type Ref = { kind: "code" | "document" | "memo"; target: string };
export type Passage = Span & { j: number };
export function citation(p: Project, h: Passage): JSONContent {
  const d = p.docs[h.j];
  return {
    type: "evidence",
    attrs: {
      target: d.id,
      start: h.start,
      end: h.end,
      original: d.text.slice(h.start, h.end),
    },
  };
}
export function evidence(p: Project, node: JSONContent) {
  const { target, start, end, original } = node.attrs!;
  const j = p.docs.findIndex((d) => d.id === target),
    d = p.docs[j];
  const current = d?.text.slice(start, end);
  const codes = d
    ? [
        ...new Set(
          d.marks.flatMap((m) =>
            "code" in m && m.start < end && m.end > start
              ? [p.codes[m.code]]
              : [],
          ),
        ),
      ]
    : [];
  const location = d
    ? [
        d.name,
        "¶ " + d.text.slice(0, start).split(/\n(?:[ \t]*\n)*/).length,
        ...codes,
      ].join(" · ")
    : "Document removed";
  return {
    changed: original !== current,
    location,
    current,
    j,
    start,
    end,
    original,
  };
}
export function label(p: Project, ref: Ref) {
  if (ref.kind === "code") return p.codes.find((n) => n === ref.target);
  if (ref.kind === "memo")
    return p.memos?.find((m) => m.id === ref.target)?.title;
  return p.docs.find((d) => d.id === ref.target)?.name;
}
export function nodes(body: JSONContent): JSONContent[] {
  return [body, ...(body.content ?? []).flatMap(nodes)];
}
export function mapMemos(
  memos: Memo[] | undefined,
  transform: (node: JSONContent) => JSONContent,
) {
  function visit(n: JSONContent): JSONContent {
    if (!n.content) return transform(n);
    const content = n.content.map(visit);
    return content.some((child, i) => child !== n.content![i])
      ? { ...n, content }
      : n;
  }
  return memos?.map((m) => {
    const body = visit(m.body);
    return body === m.body ? m : { ...m, body };
  });
}
export function renameCode(
  memos: Memo[] | undefined,
  from: string,
  to: string,
) {
  if (!from || from === to) return memos;
  return mapMemos(memos, (n) =>
    n.type === "reference" &&
    n.attrs?.kind === "code" &&
    n.attrs.target === from
      ? { ...n, attrs: { ...n.attrs, target: to } }
      : n,
  );
}
export function saveMemo(p: Project, memo: Memo): Project {
  const title = memo.title.trim();
  const others = (p.memos ?? []).filter((m) => m.id !== memo.id);
  if (!title || others.some((m) => m.title === title))
    throw Error("Choose a unique memo title.");
  return {
    ...p,
    memos: [
      {
        ...memo,
        title,
        folder: memo.folder.trim(),
        tags: [
          ...new Set(
            memo.tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          ),
        ].join(", "),
      },
      ...others,
    ],
  };
}
