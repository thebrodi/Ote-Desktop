import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { X, FileUp, Download } from "lucide-react";
import { SheetDialog } from "./Library";
import {
  decodeProject,
  exclusiveEnd,
  encodeProject,
  exportWarnings,
  maxBytes,
  type Report,
} from "./qdpx";
import type { Project } from "./model";
import "./exchange.css";

type Mode = "auto" | "inclusive" | "exclusive";
export function Exchange({
  p,
  close,
  load,
}: {
  p?: Project;
  close: () => void;
  load: (project: Project) => Promise<boolean>;
}) {
  const [report, set] = useState<Report>();
  const [data, store] = useState<Uint8Array>();
  const [mode, choose] = useState<Mode>("auto");
  const [review, check] = useState(false);
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [page, go] = useState(0);
  async function run(action: () => Promise<void>) {
    lock(true);
    fail("");
    try {
      await action();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  function read(bytes: Uint8Array, next: Mode) {
    set(undefined);
    go(0);
    check(false);
    choose(next);
    const result = decodeProject(bytes, next);
    store(bytes);
    set(result);
  }
  const project = report?.project;
  const marks =
    project?.docs.flatMap((d) => d.marks.map((m) => ({ d, m }))) ?? [];
  const count = (n: number, s: string) => n + " " + s + (n === 1 ? "" : "s");
  const importing = !!data;
  return (
    <SheetDialog
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="exchange">
        <div className="exchange-row">
          <h2>REFI-QDA Project</h2>
          <div className="space" />
          <button title="Close exchange" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        {!report && (
          <>
            <div>
              Open a .qdpx archive as a separate Ote project. The original
              archive stays unchanged. Only internal plain-text sources are
              read.
            </div>
            <label>
              Choose QDPX
              <input
                type="file"
                accept=".qdpx"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file)
                    run(async () => {
                      if (file.size > maxBytes)
                        throw Error("Choose a QDPX under 64 MB.");
                      read(new Uint8Array(await file.arrayBuffer()), "auto");
                    });
                }}
              />
            </label>
            {p && (
              <button
                disabled={busy}
                onClick={() => {
                  fail("");
                  store(undefined);
                  go(0);
                  choose("inclusive");
                  set({
                    project: p,
                    issues: exportWarnings(p),
                    origin: "Ote",
                    review: false,
                  });
                }}
              >
                <Download />
                Export current project
              </button>
            )}
          </>
        )}
        {report && project && (
          <>
            <b>
              {importing
                ? "Import from " + (report.origin || "unknown software")
                : "Export to QDPX"}
            </b>
            <div>
              {count(project.docs.length, "document")} ·{" "}
              {count(project.codes.length, "code")} ·{" "}
              {count(marks.filter(({ m }) => "code" in m).length, "assignment")}{" "}
              ·{" "}
              {count(marks.filter(({ m }) => "memo" in m).length, "annotation")}{" "}
              · {count(project.memos?.length ?? 0, "memo")}
            </div>
            {!importing && (
              <div>
                The archive includes full texts, names, attributes and notes.
                Check for identifying information before sharing. Keep your .ote
                file for a complete copy.
              </div>
            )}
            <label>
              End position
              <select
                aria-label="End position"
                value={mode}
                disabled={busy}
                onChange={(e) => {
                  const next = e.target.value as Mode;
                  if (data) run(async () => read(data, next));
                  else choose(next);
                }}
              >
                {importing && (
                  <option value="auto">
                    Automatic ·{" "}
                    {exclusiveEnd(report.origin) ? "exclusive" : "inclusive"}
                  </option>
                )}
                <option value="inclusive">
                  Inclusive · last selected character
                </option>
                <option value="exclusive">
                  Exclusive · first character after selection
                </option>
              </select>
            </label>
            {!!report.issues.length && (
              <details open>
                <summary>{report.issues.length} changes or omissions</summary>
                <ul>
                  {report.issues.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </details>
            )}
            {importing && marks.length > 0 && (
              <>
                <div className="exchange-row">
                  <b>Passage preview</b>
                  <div className="space" />
                  <button disabled={page === 0} onClick={() => go(page - 1)}>
                    Previous
                  </button>
                  {page + 1} / {Math.ceil(marks.length / 20)}
                  <button
                    disabled={(page + 1) * 20 >= marks.length}
                    onClick={() => go(page + 1)}
                  >
                    Next
                  </button>
                </div>
                <div className="exchange-passages">
                  {marks.slice(page * 20, page * 20 + 20).map(({ d, m }, i) => (
                    <div key={i}>
                      <small>
                        {d.name} ·{" "}
                        {"code" in m ? project.codes[m.code] : m.memo}
                      </small>
                      {d.text.slice(Math.max(0, m.start - 22), m.start)}
                      <mark>{d.text.slice(m.start, m.end)}</mark>
                      {d.text.slice(m.end, m.end + 22)}
                    </div>
                  ))}
                </div>
              </>
            )}
            {report.review && (
              <label className="row">
                <input
                  type="checkbox"
                  checked={review}
                  onChange={(e) => check(e.target.checked)}
                />
                I checked the passage boundaries and any skipped ranges.
              </label>
            )}
            <div className="exchange-row">
              <button
                disabled={busy}
                onClick={() => {
                  set(undefined);
                  store(undefined);
                  fail("");
                }}
              >
                Back
              </button>
              <div className="space" />
              <button
                className="primary"
                disabled={busy || (report.review && !review)}
                onClick={() =>
                  run(async () => {
                    if (importing) {
                      if (await load(project)) close();
                    } else if (
                      await invoke<boolean>("export_qdpx", {
                        data: Array.from(
                          encodeProject(project, mode === "exclusive"),
                        ),
                      })
                    )
                      close();
                  })
                }
              >
                {importing ? (
                  <>
                    <FileUp />
                    Save as Ote project
                  </>
                ) : (
                  "Save QDPX"
                )}
              </button>
            </div>
          </>
        )}
        {error && <div role="alert">{error}</div>}
      </div>
    </SheetDialog>
  );
}
