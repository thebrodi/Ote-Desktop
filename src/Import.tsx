import { useEffect, useState, useRef, useMemo } from "react";
import { FileUp, FolderOpen, X } from "lucide-react";
import { SheetDialog, type Save } from "./Library";
import {
  mapSheet,
  mergeImport,
  types,
  normalize,
  folders,
  type Role,
  type Sheet,
} from "./documents";
import { encodings, type Encoding } from "./textEncoding";
import { readFiles, type Batch, type Input } from "./read-files";
import type { Project } from "./model";
export function Import({
  p,
  save,
  close,
  initial,
}: {
  p: Project;
  save: Save;
  close: () => void;
  initial: Promise<Input[]>;
}) {
  const [batch, set] = useState<Batch>({ entries: [], issues: [], sheets: [] });
  const [pending, lock] = useState(false);
  const [error, fail] = useState("");
  const [path, folder] = useState("");
  const [overrides, override] = useState(new Map<number, boolean>());
  const [index, focus] = useState(0);
  const files = useRef<HTMLInputElement>(null);
  const dir = useRef<HTMLInputElement>(null);
  async function read(inputs: Promise<Input[]>) {
    lock(true);
    fail("");
    try {
      const input = await inputs;
      const retried = input.filter((i) => i.encoding);
      const result = await readFiles(input);
      set((old) => ({
        entries: [...old.entries, ...result.entries],
        issues: [
          ...old.issues.filter(
            (note) =>
              !retried.some((i) =>
                note.startsWith(
                  i.file.name + " · Error: Cannot read this text",
                ),
              ),
          ),
          ...result.issues,
        ],
        retry: [
          ...(old.retry ?? []).filter(
            (i) => !retried.some((r) => r.file === i.file),
          ),
          ...(result.retry ?? []),
        ],
        sheets: [...old.sheets, ...result.sheets],
      }));
      reset();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void read(initial);
  }, [initial]);
  function reset() {
    override(new Map());
    focus(0);
  }
  function pick(input: HTMLInputElement) {
    const list = Array.from(input.files ?? [], (file) => ({
      file,
      path: file.webkitRelativePath.split("/").slice(0, -1).join("/"),
    }));
    input.value = "";
    void read(Promise.resolve(list));
  }
  function patch(k: number, values: Partial<Sheet>) {
    set({
      ...batch,
      sheets: batch.sheets.map((s, i) => (k === i ? { ...s, ...values } : s)),
    });
    reset();
  }
  const { entries, issues } = useMemo(() => {
    const entries = batch.entries.slice();
    const issues = batch.issues.slice();
    for (const s of batch.sheets) {
      const mapped = mapSheet(p, s);
      entries.push(...mapped.entries);
      issues.push(...mapped.errors);
    }
    const signature = (doc: Project["docs"][number]) =>
      JSON.stringify([doc.participant || "", doc.text.trim()]);
    const seen = new Set(p.docs.map(signature));
    return {
      issues,
      entries: entries.map((e) => {
        if (e.target !== undefined) return e;
        const text = signature(e.doc),
          duplicate = seen.has(text);
        seen.add(text);
        return { ...e, warning: duplicate ? "Duplicate text" : undefined };
      }),
    };
  }, [p, batch]);
  const checked = (j: number) => overrides.get(j) ?? !entries[j].warning;
  const chosen = entries.filter((_, k) => checked(k));
  const preview = entries[index];
  async function commit() {
    lock(true);
    try {
      const next = mergeImport(
        p,
        chosen.map((e) =>
          e.target === undefined
            ? {
                ...e,
                doc: {
                  ...e.doc,
                  folder: normalize(path + "/" + (e.doc.folder || "")),
                },
              }
            : e,
        ),
      );
      await save(
        next,
        next.docs.length > p.docs.length ? p.docs.length : undefined,
      );
      close();
    } catch (e) {
      fail(String(e));
      lock(false);
    }
  }
  return (
    <SheetDialog close={close}>
      <div className="import-body">
        <div className="row">
          <h2>Import documents</h2>
          <div className="space" />
          <button onClick={close} title="Close">
            <X />
          </button>
        </div>
        <input
          hidden
          ref={(el) => {
            files.current = el;
          }}
          type="file"
          multiple
          accept=".txt,.md,.odt,.docx,.pdf,.csv,.xlsx"
          onChange={(e) => pick(e.target)}
        />
        <input
          hidden
          ref={(el) => {
            if (el) el.setAttribute("webkitdirectory", "");
            dir.current = el;
          }}
          type="file"
          multiple
          onChange={(e) => pick(e.target)}
        />
        <div className="row">
          <button disabled={pending} onClick={() => files.current?.click()}>
            <FileUp />
            Choose files
          </button>
          <button disabled={pending} onClick={() => dir.current?.click()}>
            <FolderOpen />
            Choose folder
          </button>
          <input
            aria-label="Destination folder"
            list="destination"
            placeholder="Top level"
            value={path}
            onChange={(e) => folder(e.target.value)}
          />
          <datalist id="destination">
            {folders(p).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </datalist>
        </div>
        <small>
          TXT, Markdown, ODT, DOCX, selectable PDF, CSV and XLSX. Check the
          preview for names, missing words and paragraph breaks.
        </small>
        {batch.sheets.map((s, k) => (
          <details key={k} open>
            <summary>
              {s.title} · {s.rows.length - 1}{" "}
              {s.rows.length === 2 ? "row" : "rows"}
            </summary>
            <div className="row">
              <select
                aria-label="Import mode"
                value={s.update ? "update" : "answers"}
                onChange={(e) =>
                  patch(k, { update: e.target.value === "update" })
                }
              >
                <option value="answers">Create documents from answers</option>
                <option value="update">Update existing attributes</option>
              </select>
              {!s.update && (
                <label className="row">
                  <input
                    type="checkbox"
                    checked={s.structural}
                    onChange={(e) => patch(k, { structural: e.target.checked })}
                  />
                  Code answers by question
                </label>
              )}
            </div>
            {s.update && (
              <small>
                Match document name first, otherwise participant ID across all
                interviews. Existing values with the same attribute names will
                be replaced. Answer columns are skipped.
              </small>
            )}
            <table>
              <tbody>
                {s.rows[0].map((h, i) => (
                  <tr key={i}>
                    <td>{h}</td>
                    <td>{s.rows[1][i]?.slice(0, 55)}</td>
                    <td>
                      <select
                        aria-label={"Map " + h}
                        value={s.roles[i]}
                        onChange={(e) =>
                          patch(k, {
                            roles: s.roles.map((a, j) =>
                              j === i ? (e.target.value as Role) : a,
                            ),
                          })
                        }
                      >
                        {[
                          "Participant ID",
                          "Document name",
                          "Group",
                          "Answer",
                          ...types,
                          "Ignore",
                        ].map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ))}
        {pending && <small>Working…</small>}
        {batch.retry?.map((item, k) => (
          <label key={k} className="row">
            Retry {item.file.name}
            <select
              aria-label={"Encoding for " + item.file.name}
              value=""
              disabled={pending}
              onChange={(e) =>
                void read(
                  Promise.resolve([
                    { ...item, encoding: e.target.value as Encoding },
                  ]),
                )
              }
            >
              <option value="" disabled>
                Choose encoding
              </option>
              {encodings.map((enc) => (
                <option key={enc} value={enc}>
                  {enc.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
        ))}
        {issues.length > 0 && (
          <details className="issue" open>
            <summary>Import notes ({issues.length})</summary>
            {issues.map((s, j) => (
              <div key={j}>{s}</div>
            ))}
          </details>
        )}
        {entries.length > 0 && (
          <div className="preview">
            <div>
              {entries.map((e, j) => (
                <div key={j} className={"row " + (index === j ? "active" : "")}>
                  <input
                    type="checkbox"
                    aria-label={"Include " + e.doc.name}
                    checked={checked(j)}
                    onChange={() =>
                      override(new Map(overrides).set(j, !checked(j)))
                    }
                  />
                  <button onClick={() => focus(j)}>
                    {e.doc.name}
                    {e.warning && " · " + e.warning}
                    {e.target !== undefined && " · Update"}
                  </button>
                </div>
              ))}
            </div>
            {preview && (
              <div>
                <b>{preview.doc.name}</b>
                <small>
                  {[
                    preview.doc.participant,
                    preview.doc.group,
                    preview.doc.folder,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                {preview.doc.attributes?.map((a) => (
                  <div key={a.name}>
                    {a.name} · {a.value}
                  </div>
                ))}
                <div className="preview-text">{preview.doc.text}</div>
              </div>
            )}
          </div>
        )}
        {error && <div className="issue">{error}</div>}
        <div className="row">
          <small>
            {chosen.length} of {entries.length} selected
          </small>
          <div className="space" />
          <button onClick={close}>Cancel</button>
          <button
            onClick={commit}
            disabled={!chosen.length || pending}
            className="primary"
          >
            Import selected
          </button>
        </div>
      </div>
    </SheetDialog>
  );
}
