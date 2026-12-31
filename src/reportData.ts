import { uniqueMarks } from "./model";
import { zipSync, strToU8 } from "fflate";
import Papa from "papaparse";
import type { Project } from "./model";
import { details } from "./codebook";
import { memoText } from "./qdpx";
export const csvNotice =
  "CSV adds a protective apostrophe to cells starting with =, +, -, @, a tab or a carriage return. This includes dialogue starting with a hyphen. Choose XLSX for literal text.";
export const materials = [
  "Codebook",
  "Coded passages",
  "Documents",
  "Memos",
  "Attributes",
  "Activity",
] as const;
export type Material = (typeof materials)[number];
export function report(p: Project, name: Material): string[][] {
  const { docs, codes } = p;
  switch (name) {
    case "Codebook":
      return [
        [
          "Code",
          "Parent",
          "Definition",
          "Inclusion",
          "Exclusion",
          "Example",
          "Colour",
          "Sets",
          "Code index",
        ],
        ...codes.map((code, k) => {
          const c = details(p, k);
          return [
            code,
            c.parent === null ? "" : codes[c.parent],
            c.definition,
            c.inclusion,
            c.exclusion,
            c.example,
            c.color,
            c.sets?.join(", ") ?? "",
            String(k),
          ];
        }),
      ];
    case "Coded passages":
      return [
        [
          "Quotation",
          "Code",
          "Document",
          "Participant",
          "Start",
          "End",
          "Context",
          "Annotations",
          "Document ID",
          "Code index",
        ],
        ...docs.flatMap((d) =>
          uniqueMarks(d.marks).flatMap((m) =>
            "code" in m
              ? [
                  [
                    d.text.slice(m.start, m.end),
                    codes[m.code],
                    d.name,
                    d.participant ?? "",
                    String(m.start),
                    String(m.end),
                    d.text.slice(Math.max(0, m.start - 80), m.end + 80),
                    d.marks
                      .flatMap((n) =>
                        "memo" in n && n.end > m.start && n.start < m.end
                          ? [n.memo]
                          : [],
                      )
                      .join("\n"),
                    d.id ?? "",
                    String(m.code),
                  ],
                ]
              : [],
          ),
        ),
      ];
    case "Documents":
      return [
        ["Document", "Text", "Folder", "Group", "Participant", "Document ID"],
        ...docs.map((d) => [
          d.name,
          d.text,
          d.folder ?? "",
          d.group ?? "",
          d.participant ?? "",
          d.id ?? "",
        ]),
      ];
    case "Memos":
      return [
        ["Memo", "Body", "Tags", "Folder", "Memo ID"],
        ...(p.memos ?? []).map((m) => [
          m.title,
          memoText(p, m.body),
          m.tags,
          m.folder,
          m.id,
        ]),
      ];
    case "Attributes":
      return [
        [
          "Document",
          "Attribute",
          "Type",
          "Value",
          "Participant",
          "Document ID",
        ],
        ...docs.flatMap((d) =>
          (d.attributes ?? []).map((a) => [
            d.name,
            a.name,
            a.type,
            a.value,
            d.participant ?? "",
            d.id ?? "",
          ]),
        ),
      ];
    case "Activity":
      return [
        ["UTC", "Event"],
        ...(p.history ?? []).map((h) => [h.date, h.event]),
      ];
  }
}
export const csv = (rows: (string | number)[][]) =>
  "\ufeff" + Papa.unparse(rows, { escapeFormulae: /^[=+\-@\t\r]/ });
export function archive(p: Project) {
  const files: Record<string, Uint8Array> = {
    "project.json": strToU8(JSON.stringify(p, null, 2)),
  };
  for (const name of materials)
    files[name + ".csv"] = strToU8(csv(report(p, name)));
  files["manifest.json"] = strToU8(
    JSON.stringify(
      {
        version: 1,
        files: Object.keys(files),
        links:
          "Document and memo IDs match project.json. Code index is zero-based in the codes array within this snapshot. Start is inclusive and end exclusive in UTF-16 code units.",
        omissions:
          "Original import files, previous revisions, recovery copies and window state excluded. Full memo formatting, queries, annotations and quotation collections are in project.json. CSV fields may have a protective apostrophe.",
      },
      null,
      2,
    ),
  );
  return zipSync(files);
}
