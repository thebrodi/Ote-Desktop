import { nodes } from "./memos";
import type { Project, Quotation } from "./model";
import { context } from "./comparison";

export type Entry = { q: Quotation; j: number };
export function entries(p: Project): Entry[] {
  return p.docs.flatMap((d, j) => (d.quotations ?? []).map((q) => ({ q, j })));
}
export function changeQuote(
  p: Project,
  j: number,
  old?: Quotation,
  next?: Quotation,
): Project {
  return {
    ...p,
    docs: p.docs.map((d, i) => {
      if (i !== j) return d;
      const items = d.quotations ?? [];
      if (
        next &&
        items.some(
          (q) =>
            q !== old &&
            q.collection === next.collection &&
            q.start === next.start &&
            q.end === next.end &&
            q.original === next.original,
        )
      )
        throw Error("This quotation is already in that collection.");
      return {
        ...d,
        quotations: old
          ? items.flatMap((q) => (q === old ? (next ? [next] : []) : [q]))
          : next
            ? [...items, next]
            : items,
      };
    }),
  };
}
export const fields = [
  "Document",
  "Participant",
  "Attributes",
  "Location",
  "Codes",
  "Annotations",
  "Memos",
  "Note",
  "Context",
] as const;
export type Field = (typeof fields)[number];
export function table(p: Project, list: Entry[], selected: Field[]) {
  const cols = fields.filter((f) => selected.includes(f));
  return [
    ["Quotation", "Role", ...cols],
    ...list.map(({ j, q }) => {
      const d = p.docs[j];
      if (d.text.slice(q.start, q.end) !== q.original)
        throw Error("Review changed quotations before export.");
      const marks = d.marks.filter((m) => m.start < q.end && m.end > q.start);
      return [
        q.original,
        q.kind,
        ...cols.map((f) => {
          switch (f) {
            case "Document":
              return d.name;
            case "Participant":
              return d.participant || "";
            case "Attributes":
              return (d.attributes ?? [])
                .map((a) => a.name + " = " + a.value)
                .join("\n");
            case "Location":
              return (
                "¶ " +
                d.text.slice(0, q.start).split(/\n(?:[ \t]*\n)*/).length +
                " · " +
                (q.start + 1) +
                "–" +
                q.end
              );
            case "Codes":
              return [
                ...new Set(
                  marks.flatMap((m) => ("code" in m ? [p.codes[m.code]] : [])),
                ),
              ].join(", ");
            case "Memos":
              return (p.memos ?? [])
                .filter((m) =>
                  nodes(m.body).some(
                    (n) =>
                      n.type === "evidence" &&
                      n.attrs &&
                      n.attrs.target === d.id &&
                      n.attrs.start < q.end &&
                      n.attrs.end > q.start,
                  ),
                )
                .map((m) => m.title)
                .join("\n");
            case "Annotations":
              return marks
                .flatMap((m) => ("memo" in m ? [m.memo] : []))
                .join("\n");
            case "Note":
              return q.note;
            case "Context":
              return context(d, q, 1).join(q.original);
          }
        }),
      ];
    }),
  ];
}
