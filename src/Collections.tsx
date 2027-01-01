import { useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { ArrowUpRight, Pencil, Trash2, X } from "lucide-react";
import { SheetDialog, type Save } from "./Library";
import type { Project, Span, Quotation } from "./model";
import {
  entries,
  changeQuote,
  fields,
  table,
  type Entry,
  type Field,
} from "./quotations";
import { office } from "./office";
import "./collections.css";

export type Passage = Span & { j: number };
function Preview({ p, list }: { p: Project; list: Entry[] }) {
  const [chosen, set] = useState<Field[]>([]);
  const [format, choose] = useState<"docx" | "xlsx" | "pdf">("docx");
  const [status, tell] = useState("");
  const [busy, lock] = useState(false);
  const rows = table(p, list, chosen);
  async function download() {
    tell("");
    lock(true);
    try {
      if (format === "pdf") {
        await invoke("print_document");
        return;
      }
      if (
        await invoke("export_quotations", {
          format,
          data: Array.from(
            office(rows, format, (i) => p.docs[list[i - 1].j].name),
          ),
        })
      )
        tell("Saved.");
    } catch (e) {
      tell(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <p>
        Check every row for identifying details. Even the quotation alone can
        identify someone.
      </p>
      <div className="quote-fields">
        {fields.map((f) => (
          <label key={f}>
            <input
              type="checkbox"
              checked={chosen.includes(f)}
              onChange={(e) => {
                tell("");
                set(
                  e.target.checked
                    ? [...chosen, f]
                    : chosen.filter((x) => x !== f),
                );
              }}
            />
            {f}
          </label>
        ))}
      </div>
      <div className="quote-grid">
        <table>
          <thead>
            <tr>
              {rows[0].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(1).map((r, i) => (
              <tr key={i}>
                {r.map((v, k) => (
                  <td key={k}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {format === "pdf" && (
        <p>
          Choose Save as PDF in the system print dialog. Check the print preview
          and turn off identifying headers and footers.
        </p>
      )}
      {format === "pdf" &&
        createPortal(
          <div id="print-quotes">
            {rows.slice(1).map((r, i) => (
              <div key={i}>
                <blockquote>{r[0]}</blockquote>
                {r.slice(1).map(
                  (v, k) =>
                    v && (
                      <div key={k}>
                        <b>{rows[0][k + 1]}</b> · {v}
                      </div>
                    ),
                )}
              </div>
            ))}
          </div>,
          document.body,
        )}
      <div className="qbar">
        <span role="status">{status}</span>
        <div className="space" />
        <select
          aria-label="Export format"
          value={format}
          onChange={(e) => {
            tell("");
            choose(e.target.value as typeof format);
          }}
        >
          <option value="docx">DOCX</option>
          <option value="xlsx">XLSX</option>
          <option value="pdf">PDF</option>
        </select>
        <button disabled={busy} className="primary" onClick={download}>
          {format === "pdf"
            ? "Print / Save PDF"
            : "Save " + format.toUpperCase()}
        </button>
      </div>
    </>
  );
}
export function Collections({
  p,
  passage,
  close,
  save,
  source,
}: {
  p: Project;
  passage?: Passage;
  close: () => void;
  save: Save;
  source: (h: Passage) => void;
}) {
  const all = entries(p);
  const names = [...new Set(all.map(({ q }) => q.collection))].sort();
  const [name, pick] = useState(names[0] || "");
  const [draft, set] = useState<Entry | undefined>(
    passage
      ? {
          j: passage.j,
          q: {
            start: passage.start,
            end: passage.end,
            collection: name,
            original: p.docs[passage.j].text.slice(passage.start, passage.end),
            kind: "Illustrative",
            note: "",
          },
        }
      : undefined,
  );
  const [old, edit] = useState<Quotation>();
  const [remove, ask] = useState<Entry>();
  const [preview, show] = useState(false);
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const current = ({ q, j }: Entry) => p.docs[j].text.slice(q.start, q.end);
  const list = all.filter(({ q }) => q.collection === name);
  const stale = list.some((e) => current(e) !== e.q.original);
  function back() {
    if (busy) return;
    fail("");
    if (passage || (!draft && !remove && !preview)) close();
    else {
      set(undefined);
      edit(undefined);
      ask(undefined);
      show(false);
    }
  }
  async function commit(e: Entry, deleting = false) {
    lock(true);
    fail("");
    try {
      const next = deleting
        ? undefined
        : { ...e.q, collection: e.q.collection.trim(), note: e.q.note.trim() };
      const project = changeQuote(p, e.j, deleting ? e.q : old, next);
      await save(project);
      if (passage) {
        close();
        return;
      }
      pick(
        next?.collection ??
          entries(project).find((x) => x.q.collection === name)?.q.collection ??
          entries(project)[0]?.q.collection ??
          "",
      );
      set(undefined);
      edit(undefined);
      ask(undefined);
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  function update(changes: Partial<Quotation>) {
    if (draft) set({ ...draft, q: { ...draft.q, ...changes } });
  }
  return (
    <SheetDialog close={back}>
      <div className="collections">
        <div className="qbar">
          <h2>
            {draft
              ? old
                ? "Edit quotation"
                : "Save quotation"
              : preview
                ? "Manuscript preview"
                : remove
                  ? "Remove quotation?"
                  : "Quotation collections"}
          </h2>
          <div className="space" />
          <button
            title={preview ? "Back to collection" : "Close"}
            onClick={back}
          >
            <X />
          </button>
        </div>
        {error && <div role="alert">{error}</div>}
        {p.assignment && !preview && (
          <small>
            Saved quotations stay in this copy. Import coding leaves them out.
          </small>
        )}
        {draft ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void commit(draft);
            }}
          >
            <blockquote>{draft.q.original}</blockquote>
            {current(draft) !== draft.q.original && (
              <div>
                <b>Source changed</b>
                {current(draft) ? (
                  <>
                    <blockquote>{current(draft)}</blockquote>
                    <button
                      type="button"
                      onClick={() => update({ original: current(draft) })}
                    >
                      Use current wording
                    </button>
                  </>
                ) : (
                  <p>
                    The original passage was deleted. Save a new selection to
                    replace it.
                  </p>
                )}
              </div>
            )}
            <div className="qbar">
              <label>
                Collection
                <input
                  required
                  list="collections"
                  placeholder="New collection name"
                  value={draft.q.collection}
                  onChange={(e) => update({ collection: e.target.value })}
                />
              </label>
              <datalist id="collections">
                {names.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
              <label>
                Role
                <select
                  aria-label="Role"
                  value={draft.q.kind}
                  onChange={(e) =>
                    update({ kind: e.target.value as Quotation["kind"] })
                  }
                >
                  <option>Illustrative</option>
                  <option>Counterexample</option>
                </select>
              </label>
            </div>
            <label>
              Note
              <textarea
                rows={2}
                placeholder="Why this passage matters"
                value={draft.q.note}
                onChange={(e) => update({ note: e.target.value })}
              />
            </label>
            <div className="qbar">
              <div className="space" />
              <button type="button" onClick={back}>
                Cancel
              </button>
              <button
                disabled={
                  busy || !draft.q.collection.trim() || !draft.q.original.trim()
                }
                className="primary"
              >
                Save
              </button>
            </div>
          </form>
        ) : remove ? (
          <>
            <blockquote>{remove.q.original}</blockquote>
            <p>The transcript and its codes will stay intact.</p>
            <div className="qbar">
              <div className="space" />
              <button onClick={back}>Cancel</button>
              <button
                className="primary"
                disabled={busy}
                onClick={() => commit(remove, true)}
              >
                Remove
              </button>
            </div>
          </>
        ) : preview ? (
          <Preview p={p} list={list} />
        ) : !names.length ? (
          <p>
            Select text in Code or open an excerpt in Compare and click the
            bookmark to save your first quotation.
          </p>
        ) : (
          <>
            <div className="qbar">
              <select
                aria-label="Collection"
                value={name}
                onChange={(e) => pick(e.target.value)}
              >
                {names.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
              <small>{list.length} saved</small>
              <div className="space" />
              <button
                className="primary"
                disabled={stale}
                onClick={() => show(true)}
              >
                Preview export
              </button>
            </div>
            {stale && (
              <p>
                Review or remove changed quotations before exporting this
                collection.
              </p>
            )}
            {list.map((e, k) => (
              <div className="qitem" key={k}>
                <div className="qbar">
                  <button
                    className="qsource"
                    title="Open quotation in transcript"
                    disabled={!current(e)}
                    onClick={() => {
                      close();
                      source({ j: e.j, start: e.q.start, end: e.q.end });
                    }}
                  >
                    {p.docs[e.j].name}
                    <ArrowUpRight />
                  </button>
                  <small>{e.q.kind}</small>
                  <div className="space" />
                  {current(e) !== e.q.original && <b>Source changed</b>}
                  <button
                    title="Edit quotation"
                    onClick={() => {
                      edit(e.q);
                      set(e);
                    }}
                  >
                    <Pencil />
                  </button>
                  <button title="Remove quotation" onClick={() => ask(e)}>
                    <Trash2 />
                  </button>
                </div>
                <blockquote>{e.q.original}</blockquote>
                {e.q.note && <p>{e.q.note}</p>}
              </div>
            ))}
          </>
        )}
      </div>
    </SheetDialog>
  );
}
