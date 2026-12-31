import { csvNotice } from "./reportData";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { SheetDialog } from "./Library";
import { archive, csv, report, materials, type Material } from "./reportData";
import type { Project } from "./model";
import { office } from "./office";
import { decodeBook, encodeBook } from "./qdpx";
export function Reports({
  p,
  save,
  close,
}: {
  p: Project;
  save: (next: Project) => Promise<void>;
  close: () => void;
}) {
  const [name, choose] = useState<Material>("Codebook"),
    [format, change] = useState("csv"),
    [hidden, hide] = useState<string[]>([]),
    [query, filter] = useState(""),
    [busy, lock] = useState(false),
    [message, tell] = useState(""),
    [book, review] = useState<ReturnType<typeof decodeBook>>();
  const table = useMemo(() => report(p, name), [p, name]);
  const full = format === "zip" || format === "qdc";
  const filtered = useMemo(
    () =>
      table.filter(
        (r, i) =>
          !i || r.some((v) => v.toLowerCase().includes(query.toLowerCase())),
      ),
    [table, query],
  );
  const rows = useMemo(
    () =>
      filtered.map((r) => r.filter((_, k) => !hidden.includes(table[0][k]))),
    [filtered, hidden, table],
  );
  const text = () =>
    rows
      .slice(1)
      .map((r) =>
        r
          .map(
            (v, k) =>
              (format === "md" ? "**" + rows[0][k] + "**" : rows[0][k]) +
              " · " +
              v,
          )
          .join("\n\n"),
      )
      .join("\n\n---\n\n");
  async function run(action: () => Promise<void>) {
    tell("");
    lock(true);
    try {
      await action();
    } catch (e) {
      tell(String(e));
    } finally {
      lock(false);
    }
  }
  async function write() {
    if (format === "pdf") {
      await invoke("print_document");
      return;
    }
    const data =
      format === "zip"
        ? archive(p)
        : format === "qdc"
          ? encodeBook(p)
          : format === "xlsx" || format === "docx"
            ? office(
                rows,
                format,
                (i) => filtered[i][table[0].indexOf("Document")],
              )
            : new TextEncoder().encode(format === "csv" ? csv(rows) : text());
    if (await invoke("export_report", { format, data: Array.from(data) }))
      tell("Saved");
  }
  return (
    <SheetDialog
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="exchange reports">
        <div className="exchange-row">
          <h2>Reports & archive</h2>
          <div className="space" />
          <button title="Close reports" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        <div className="exchange-row">
          <select
            aria-label="Material"
            value={name}
            onChange={(e) => {
              choose(e.target.value as Material);
              hide([]);
              filter("");
              change("csv");
              tell("");
            }}
          >
            {materials.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            aria-label="Export format"
            value={format}
            onChange={(e) => {
              change(e.target.value);
              tell("");
            }}
          >
            {[
              "csv",
              "xlsx",
              "docx",
              "pdf",
              "txt",
              "md",
              ...(name === "Codebook" ? ["qdc"] : []),
              "zip",
            ].map((v) => (
              <option key={v} value={v}>
                {v === "zip" ? "Full archive · ZIP" : v.toUpperCase()}
              </option>
            ))}
          </select>
          {!full && (
            <input
              placeholder="Filter rows"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
          )}
        </div>
        {full ? (
          <div>
            {format === "zip"
              ? "All current project data, including coder contributions, names, original quotations, annotations, history and memos. No original import files or undo revisions. CSV files may include protective apostrophes, including before dialogue starting with a hyphen."
              : "Entire code hierarchy, sets, colours and definitions. Excludes examples, criteria, shortcuts and research documents."}{" "}
            Filters are ignored.
          </div>
        ) : (
          <>
            <div className="fields">
              {table[0].map((v) => (
                <label key={v}>
                  <input
                    type="checkbox"
                    checked={!hidden.includes(v)}
                    onChange={(e) =>
                      hide(
                        e.target.checked
                          ? hidden.filter((x) => x !== v)
                          : [...hidden, v],
                      )
                    }
                  />
                  {v}
                </label>
              ))}
            </div>
            <small>
              {rows.length - 1} rows · First five shown. Review identifiers and
              quoted material before sharing. {format === "csv" && csvNotice}{" "}
              {p.team &&
                "Reports cover your work. Imported contributions stay in Compare and the project archive."}
            </small>
            <div className="backup-list">
              <table>
                <tbody>
                  {rows.slice(0, 6).map((r, i) => (
                    <tr key={i}>
                      {r.map((v, k) => (
                        <td key={k}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {format === "pdf" &&
          createPortal(
            <div id="print-quotes">
              {rows.slice(1).map((r, i) => (
                <div key={i}>
                  {r.map((v, k) => (
                    <div key={k}>
                      <b>{rows[0][k]}</b> · {v}
                    </div>
                  ))}
                </div>
              ))}
            </div>,
            document.body,
          )}
        {name === "Codebook" && (
          <details>
            <summary>Import a QDC codebook</summary>
            <input
              type="file"
              accept=".qdc"
              disabled={busy}
              onChange={(e) => {
                review(undefined);
                const file = e.target.files?.[0];
                if (file)
                  run(async () => {
                    if (file.size > 8 * 1024 * 1024)
                      throw Error("Choose a codebook under 8 MB");
                    review(decodeBook(p, await file.text()));
                  });
              }}
            />
            {book && (
              <>
                <div className="backup-list">
                  {book.project.codes.slice(p.codes.length).join(", ")}
                  {book.issues.map((v, i) => (
                    <div key={i}>{v}</div>
                  ))}
                </div>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await save(book.project);
                      close();
                    })
                  }
                >
                  Add {book.project.codes.length - p.codes.length} codes
                </button>
              </>
            )}
          </details>
        )}
        <div className="exchange-row">
          {message}
          <div className="space" />
          <button
            disabled={busy || (!full && (!rows[0].length || rows.length === 1))}
            className="primary"
            onClick={() => run(write)}
          >
            {format === "pdf"
              ? "Print / Save PDF"
              : "Export " + format.toUpperCase()}
          </button>
        </div>
      </div>
    </SheetDialog>
  );
}
