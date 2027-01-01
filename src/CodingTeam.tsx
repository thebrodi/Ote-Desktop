import { useMemo, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { details } from "./codebook";
import { SheetDialog } from "./Library";
import { type Project } from "./model";
import type { Passage } from "./memos";
import { useWindow } from "./WindowedList";
import {
  codingCopy,
  person,
  importReturn,
  removeReturn,
  compareCoders,
  notesFor,
  people,
  type ReturnPreview,
} from "./collaboration";
import "./collaboration.css";

type Common = { p: Project; close: () => void };
const count = (n: number, unit: string) =>
  n + " " + unit + (n === 1 ? "" : "s");
export function ShareCoding({
  p,
  close,
  ask,
}: {
  ask: (purpose: "copy", error?: string) => Promise<string | null>;
} & Common) {
  const [coding, setCoding] = useState(false);
  const [selected, select] = useState(() => new Set(p.docs.map((d) => d.id!)));
  const [allow, allowNew] = useState(true),
    [notes, include] = useState(false),
    [secure, protect] = useState(true);
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [done, finish] = useState(false);
  const all = selected.size === p.docs.length;
  async function share() {
    wait(true);
    fail("");
    try {
      const data = JSON.stringify(
        codingCopy(p, selected, {
          coding,
          allowNew: allow,
          notes: notes && all,
        }),
      );
      let reason;
      for (;;) {
        const password = secure ? await ask("copy", reason) : "";
        if (password === null) return;
        try {
          finish(
            await invoke<boolean>("share_coding", {
              data,
              password: password || null,
            }),
          );
          return;
        } catch (e) {
          if (!secure || !String(e).startsWith("Passphrase:")) throw e;
          reason = String(e);
        }
      }
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <SheetDialog
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="exchange team-sheet">
        <h2>{done ? "Coding copy saved" : "Share for coding"}</h2>
        {done ? (
          <>
            <div className="team-docs">
              <strong>Shared documents · {selected.size}</strong>
              {p.docs
                .filter((d) => selected.has(d.id!))
                .map((d) => (
                  <div key={d.id}>{d.name}</div>
                ))}
            </div>
            <small>
              {coding ? "Existing coding included" : "No existing coding"} ·{" "}
              {notes && all ? "Notes included" : "No notes"} ·{" "}
              {secure ? "Passphrase protected" : "Unencrypted"}
            </small>
            <p>
              Send the new .ote file to each coder. Ask them to open their own
              copy, enter their name and return the saved file.{" "}
              {secure && "Send the passphrase separately."}
            </p>
            <small>Use Project → Import coding here when they finish.</small>
            <div className="exchange-row">
              <div className="space" />
              <button className="primary" onClick={close}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <details>
              <summary>
                Documents ·{" "}
                {all
                  ? "All (" + selected.size + ")"
                  : selected.size + " of " + p.docs.length}
              </summary>
              <label>
                <input
                  type="checkbox"
                  checked={all}
                  disabled={busy}
                  onChange={() => {
                    include(false);
                    select(new Set(all ? [] : p.docs.map((d) => d.id!)));
                  }}
                />
                Select all
              </label>
              <div className="team-docs">
                {p.docs.map((d) => (
                  <label key={d.id}>
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={selected.has(d.id!)}
                      onChange={() => {
                        const s = new Set(selected);
                        if (s.has(d.id!)) s.delete(d.id!);
                        else s.add(d.id!);
                        include(false);
                        select(s);
                      }}
                    />
                    {d.name}
                  </label>
                ))}
              </div>
            </details>
            {!!p.codes.length && (
              <details>
                <summary>Shared codebook · {p.codes.length}</summary>
                <div className="team-docs">
                  {p.codes.map((name, k) => {
                    const info = details(p, k);
                    return (
                      <div key={k}>
                        <strong>{name}</strong>
                        {[info.definition, info.inclusion, info.exclusion]
                          .filter(Boolean)
                          .map((text, j) => (
                            <div key={j}>{text}</div>
                          ))}
                      </div>
                    );
                  })}
                </div>
              </details>
            )}
            <label>
              <input
                type="checkbox"
                checked={coding}
                disabled={busy}
                onChange={(e) => setCoding(e.target.checked)}
              />
              Include existing coding
            </label>
            <label>
              <input
                type="checkbox"
                checked={notes && all}
                disabled={!all || busy}
                onChange={(e) => include(e.target.checked)}
              />
              Include memos and annotations
            </label>
            {!all && (
              <small>
                Notes can quote other interviews. Select all documents to
                include them.
              </small>
            )}
            {notes && all && (
              <small>
                Linked quotations from removed or changed passages are omitted.
                Review typed notes and annotations for copied words.
              </small>
            )}
            <label>
              <input
                type="checkbox"
                disabled={busy || !p.codes.length}
                checked={allow}
                onChange={(e) => allowNew(e.target.checked)}
              />
              Allow new codes
            </label>
            <label>
              <input
                type="checkbox"
                disabled={busy}
                checked={secure}
                onChange={(e) => protect(e.target.checked)}
              />
              Protect with passphrase
            </label>
            <small>
              Always includes selected transcripts, document names, code names,
              definitions and coding rules. Check for sensitive information.
            </small>
            {!secure && (
              <strong>
                Anyone with this copy can read the selected material.
              </strong>
            )}
            {error && (
              <div className="team-error" role="alert">
                {error}
              </div>
            )}
            <div className="exchange-row">
              <div className="space" />
              <button disabled={busy} onClick={close}>
                Cancel
              </button>
              <button
                className="primary"
                disabled={!selected.size || busy}
                onClick={share}
              >
                Export copy
              </button>
            </div>
          </>
        )}
      </div>
    </SheetDialog>
  );
}
export function CoderDialog({
  p,
  close,
  save,
  returned,
  encrypted,
  imported,
}: {
  save: (next: Project) => Promise<void>;
  returned?: ReturnPreview;
  encrypted: boolean;
  imported: () => void;
} & Common) {
  const [name, set] = useState(""),
    [error, fail] = useState(""),
    [saving, wait] = useState(false);
  const enter = !returned || !p.team;
  const replacement = returned?.replacing;
  const prior =
    replacement !== undefined ? p.team!.returns[replacement] : undefined;
  const existing = new Set(p.codes);
  const masked = new Set(returned?.masked);
  const added =
    returned?.codes.filter((c, k) => !existing.has(c) && !masked.has(k)) ?? [];
  const marks = returned?.docs.flatMap((d) => d.marks) ?? [];
  const coded = marks.filter((m) => "code" in m).length;
  return (
    <SheetDialog
      close={() => {
        if (!saving) close();
      }}
    >
      <form
        className="team-sheet"
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          try {
            const next = returned
              ? importReturn(p, returned, name, !!prior)
              : { ...p, assignment: { ...p.assignment!, coder: person(name) } };
            await save(next);
            if (returned) imported();
          } catch (e) {
            fail(String(e));
            wait(false);
          }
        }}
      >
        <h2>
          {prior
            ? "Replace coding?"
            : returned
              ? "Import coding"
              : "Who is coding?"}
        </h2>
        {returned ? (
          <>
            <strong>{returned.coder.name}</strong>
            {prior && (
              <div>
                This replaces the entire previous return from{" "}
                <b>{people(p)[replacement! + 1].label}</b> (
                {count(prior.docs.length, "document")}), including their notes.
                Other coders stay unchanged.
              </div>
            )}
            {!!returned.displaced.length && (
              <strong>
                The earlier return will lose coding for{" "}
                {returned.displaced.join(", ")}.
              </strong>
            )}
            <div>
              {count(returned.docs.length, "document")} ·{" "}
              {count(coded, "assignment")} ·{" "}
              {count(returned.memos.length, "memo")} ·{" "}
              {count(marks.length - coded, "annotation")}
            </div>
            {!!returned.skipped.length && (
              <div className="team-docs">
                <strong>Skipped · {returned.skipped.length}</strong>
                {returned.skipped.map((d, k) => (
                  <div key={k}>
                    {d.name} · {d.reason}
                  </div>
                ))}
              </div>
            )}
            {returned.limited && (
              <div>
                {returned.skipped.length
                  ? "Only unchanged interviews match."
                  : "This copy is from a different sharing round."}{" "}
                Only coding ranges will be imported. Notes and definitions are
                excluded. Codes outside your codebook get neutral labels and
                cannot count as matches.
              </div>
            )}
            {!!returned.quotations && (
              <div>
                Saved quotations left in the copy · {returned.quotations}
              </div>
            )}
            {!!returned.differences.length && (
              <details open>
                <summary>
                  Different definitions or rules · {returned.differences.length}
                </summary>
                <div className="team-docs">
                  {returned.differences.map((d, k) => (
                    <div key={k}>
                      <strong>
                        {d.name} · {d.field}
                      </strong>
                      <div>Yours · {d.owner || "(blank)"}</div>
                      <div>Returned · {d.coder || "(blank)"}</div>
                    </div>
                  ))}
                </div>
              </details>
            )}
            {!!added.length && (
              <details>
                <summary>Additional codes · {added.length}</summary>
                {added.join(", ")}
              </details>
            )}
            <small>
              View this contribution separately in Compare → Coders. Your coding
              and codebook stay unchanged. Comparisons use exact code names and
              ranges, even when definitions differ.
            </small>
            {!encrypted && (
              <strong>
                This project and its backups will store the imported work
                without encryption.
              </strong>
            )}
            {!p.team && (
              <div>
                Enter your name to label the existing work in this project.
              </div>
            )}
          </>
        ) : (
          <>
            <div>
              {p.docs.length} {p.docs.length === 1 ? "document" : "documents"}
              {p.assignment?.mode === "Collaborative" &&
                " · Existing coding is read-only"}
            </div>
            <small>
              Work on your own copy. Only your added coding, annotations and
              memos will be compared. Saved quotations stay in your copy. Return
              the saved .ote file when finished.{" "}
              {p.assignment?.allowNew
                ? "You can add new codes."
                : "Use the supplied codes."}
            </small>
          </>
        )}
        {enter && (
          <label>
            Your name or initials
            <input
              autoFocus
              autoComplete="off"
              maxLength={80}
              value={name}
              onChange={(e) => set(e.target.value)}
            />
          </label>
        )}
        {error && (
          <div className="team-error" role="alert">
            {error}
          </div>
        )}
        <div className="row">
          <div className="space" />
          <button type="button" disabled={saving} onClick={close}>
            {returned ? "Cancel" : "Close project"}
          </button>
          <button
            className="primary"
            disabled={saving || (enter && !name.trim())}
          >
            {prior
              ? "Replace coding"
              : returned
                ? "Import coding"
                : "Start coding"}
          </button>
        </div>
      </form>
    </SheetDialog>
  );
}

export function Coders({
  p,
  save,
  initial,
  selector,
  source,
}: {
  p: Project;
  save: (next: Project) => Promise<void>;
  initial: string;
  selector: ReactNode;
  source: (h: Passage) => void;
}) {
  const names = people(p);
  const [removing, ask] = useState<number>();
  const [saving, wait] = useState(false),
    [error, fail] = useState("");
  const [left, L] = useState(0),
    [right, R] = useState(() => {
      const i = names.findIndex((c) => c.id === initial);
      return i > 0 ? i : names.length - 1;
    }),
    [filter, F] = useState("All");
  const { rows, common } = useMemo(
    () => compareCoders(p, left, right),
    [p, left, right],
  );
  const hits =
    filter === "All" ? rows : rows.filter((r) => r.status === filter);
  const page = useWindow(
    hits.length,
    "coder rows",
    JSON.stringify([left, right, filter]),
    40,
  );
  const notes = filter === "Memos";
  const pair = [left, right];
  const texts = useMemo(
    () => (notes ? [notesFor(p, left), notesFor(p, right)] : []),
    [p, notes, left, right],
  );
  return (
    <section className="comparison team-compare">
      {removing !== undefined && (
        <SheetDialog
          close={() => {
            if (!saving) ask(undefined);
          }}
        >
          <form
            className="team-sheet"
            onSubmit={async (e) => {
              e.preventDefault();
              wait(true);
              try {
                await save(removeReturn(p, names[removing].id));
              } catch (e) {
                fail(String(e));
                wait(false);
              }
            }}
          >
            <h2>Remove coding return?</h2>
            <div>
              Remove all imported coding and notes from{" "}
              <b>{names[removing].label}</b> in this project? Your coding and
              the original file stay unchanged. Earlier revisions and backups
              may still include the return.
            </div>
            {error && (
              <div className="team-error" role="alert">
                {error}
              </div>
            )}
            <div className="row">
              <div className="space" />
              <button
                type="button"
                disabled={saving}
                onClick={() => ask(undefined)}
              >
                Cancel
              </button>
              <button className="primary" disabled={saving}>
                Remove return
              </button>
            </div>
          </form>
        </SheetDialog>
      )}
      <div className="compare-bar">
        {selector}
        <select
          aria-label="Coding filter"
          value={filter}
          onChange={(e) => F(e.target.value)}
        >
          {[
            "All",
            "Same coding",
            "Different coding",
            "Only one coder",
            "Memos",
          ].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <div className="space" />
        {page.controls}
        {!notes && (
          <small>
            {common} shared {common === 1 ? "document" : "documents"} ·{" "}
            {hits.length} {hits.length === 1 ? "passage" : "passages"}
          </small>
        )}
      </div>
      <div className="team-grid team-head">
        {pair.map((index, k) => (
          <div key={k}>
            <select
              aria-label={k ? "Right coder" : "Left coder"}
              value={index}
              onChange={(e) => {
                const id = Number(e.target.value);
                if (id === pair[1 - k]) (k ? L : R)(index);
                (k ? R : L)(id);
              }}
            >
              {names.map((c, i) => (
                <option key={c.id} value={i}>
                  {c.label}
                </option>
              ))}
            </select>
            {index > 0 &&
              p.team!.returns[index - 1].mode === "Collaborative" && (
                <small>Additions only</small>
              )}
            {index > 0 && (
              <button
                title={"Remove return from " + names[index].label}
                onClick={() => {
                  fail("");
                  ask(index);
                }}
              >
                <X />
              </button>
            )}
          </div>
        ))}
      </div>
      <div
        className="team-body"
        key={[filter, left, right, page.start].join(":")}
      >
        {notes ? (
          <div className="team-grid">
            {texts.map((list, i) => (
              <div key={i}>
                {!list.length && <small>No notes</small>}
                {list.map((n, k) => (
                  <div key={k}>
                    <strong>{n.title}</strong>
                    <p>{n.text}</p>
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <>
            {!hits.length && (
              <div className="team-empty">
                {common
                  ? "No matching coded passages"
                  : "These coders have no documents in common."}
              </div>
            )}
            {hits.slice(page.start, page.end).map((row) => {
              const d = p.docs[row.j];
              return (
                <div key={row.j + "-" + row.start} className="team-row">
                  <button
                    className="team-source"
                    title="Open in transcript"
                    onClick={() =>
                      source({ j: row.j, start: row.start, end: row.end })
                    }
                  >
                    {d.name}
                    <small>{row.status}</small>
                  </button>
                  <div className="team-grid">
                    {row.sides.map((marks, k) => (
                      <div key={k}>
                        {!marks.length && (
                          <small>
                            {p.team!.returns[pair[k] - 1]?.mode ===
                            "Collaborative"
                              ? "No addition"
                              : "Not coded"}
                          </small>
                        )}
                        {marks.map((m, i) => {
                          const layer = p.team!.returns[pair[k] - 1],
                            id = (layer ?? p).codes.indexOf(m.name);
                          return (
                            <div key={i}>
                              <strong
                                title={
                                  m.masked
                                    ? "Original label omitted. This code cannot count as a match."
                                    : (layer ?? p).details?.[id]?.definition
                                }
                              >
                                {m.name}
                              </strong>
                              <p>{d.text.slice(m.start, m.end)}</p>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
    </section>
  );
}
