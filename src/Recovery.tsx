import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { SheetDialog } from "./Library";
import { X } from "lucide-react";
import type { Project } from "./model";
type Entry = {
  id: number;
  path: string;
  file: string;
  created: number;
  encrypted?: boolean;
  stamp?: string;
};
type Catalog = {
  recent: Entry[];
  copies: Entry[];
  folder: string;
  unlisted?: { file: string; encrypted: boolean | null }[];
  unavailable?: string[];
};
export function Recovery({
  close,
  load,
  active,
  original,
  withdrawal,
}: {
  close: () => void;
  load: (
    p?: Project,
    compare?: boolean,
    recent?: number,
    mode?: "restore",
  ) => Promise<boolean>;
  active: boolean;
  original?: string;
  withdrawal?: boolean;
}) {
  const [list, set] = useState<Catalog>(),
    [message, notify] = useState(""),
    [busy, lock] = useState(false);
  const [selected, select] = useState(original ?? "");
  const [keep, limit] = useState(5);
  const [removing, confirm] = useState<Entry[]>([]);
  const copies = (list?.copies ?? []).filter(
    (r) => !selected || r.path === selected,
  );
  const available = copies.filter((r) => r.stamp);
  async function run(action: string, id?: number) {
    lock(true);
    notify("");
    try {
      if (action === "recent" || action === "restore") {
        if (
          await load(
            undefined,
            false,
            id,
            action === "restore" ? "restore" : undefined,
          )
        )
          close();
      } else {
        set(
          await invoke<Catalog>("recovery", {
            action,
            selection: action === "delete" ? removing : undefined,
          }),
        );
        if (action === "delete") {
          notify("Deleted " + removing.length + " backup(s).");
          confirm([]);
        }
        if (action === "backup") notify("Backup saved.");
      }
    } catch (e) {
      notify(String(e));
      if (action === "delete") {
        confirm([]);
        try {
          set(await invoke<Catalog>("recovery", { action: "list" }));
        } catch {
          set(undefined);
        }
      }
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void run("list");
  }, []);
  return (
    <SheetDialog
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="exchange recovery">
        <div className="exchange-row">
          <h2>Recent projects & backups</h2>
          <div className="space" />
          <button title="Close backups" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        {message && <div role="status">{message}</div>}
        {original && (
          <div className="copy-warning">
            <strong>
              {withdrawal ? "Withdrawal copy saved" : "Encrypted copy saved"}
            </strong>
            <p>
              {withdrawal
                ? "The original still contains the interview at"
                : "The original remains unencrypted at"}
            </p>
            <small>{original}</small>
            <p>
              Reopen and check the encrypted copy before removing anything.
              Earlier backups are listed below. Imported files, exports and
              other copies may also remain readable.
              {withdrawal &&
                " Check all other references and arrange cleanup with each coder, including their backups."}
            </p>
          </div>
        )}
        {removing.length > 0 ? (
          <div className="copy-warning">
            <h3>
              Delete {removing.length} backup{removing.length > 1 ? "s" : ""}{" "}
              permanently?
            </h3>
            <small>{removing[0].path}</small>
            <div className="backup-list">
              {removing.map((r) => (
                <p key={r.id}>{r.file}</p>
              ))}
            </div>
            <p>
              This cannot be undone. Deleting a file does not guarantee secure
              erasure or remove synced copies.
            </p>
            <div className="row">
              <button disabled={busy} onClick={() => confirm([])}>
                Cancel
              </button>
              <button disabled={busy} onClick={() => run("delete")}>
                Delete permanently
              </button>
            </div>
          </div>
        ) : (
          list && (
            <>
              {!original && list.recent.length > 0 && (
                <div className="backup-list">
                  {list.recent.map((r) => (
                    <button
                      disabled={busy}
                      key={r.id}
                      onClick={() => run("recent", r.id)}
                    >
                      {r.path}
                    </button>
                  ))}
                </div>
              )}
              {!original && (
                <>
                  <strong>Backup folder</strong>
                  <small>{list.folder}</small>
                  <div className="row">
                    <button disabled={busy} onClick={() => run("folder")}>
                      Choose folder
                    </button>
                    {active && (
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => run("backup")}
                      >
                        Back up now
                      </button>
                    )}
                  </div>
                  <small>
                    Ote backs up before the first change, on further changes
                    after five minutes and when a changed project closes. Copies
                    stay until removed.
                  </small>
                  {list.copies.length > 0 && (
                    <select
                      aria-label="Backups for project"
                      disabled={busy}
                      value={selected}
                      onChange={(e) => select(e.target.value)}
                    >
                      <option value="">All projects</option>
                      {[...new Set(list.copies.map((r) => r.path))].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  )}
                </>
              )}
              {(!!list.unlisted?.length || !!list.unavailable?.length) && (
                <div className="copy-warning">
                  <strong>Check backup folders</strong>
                  {!!list.unlisted?.length && (
                    <>
                      <p>
                        Found {list.unlisted.length} unlisted{" "}
                        {list.unlisted.length === 1 ? "file" : "files"}.
                        Interrupted backups and database files can belong to any
                        project. Keep them together and review them separately.
                        Cleanup skips these files.
                      </p>
                      <div className="backup-list">
                        {list.unlisted.map(({ file, encrypted }) => (
                          <p key={file}>
                            {encrypted == null
                              ? "Unknown or incomplete"
                              : encrypted
                                ? "Encrypted header"
                                : "Unencrypted header"}{" "}
                            · {file}
                          </p>
                        ))}
                      </div>
                    </>
                  )}
                  {list.unavailable?.map((folder) => (
                    <p key={folder}>Could not check {folder}</p>
                  ))}
                  <button disabled={busy} onClick={() => run("list")}>
                    Check again
                  </button>
                </div>
              )}
              {selected && available.length > 1 && (
                <div className="retention">
                  <label>
                    Keep latest{" "}
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={keep || ""}
                      onChange={(e) => limit(Number(e.target.value))}
                    />
                  </label>
                  <button
                    disabled={
                      busy ||
                      !Number.isInteger(keep) ||
                      keep < 1 ||
                      keep >= available.length
                    }
                    onClick={() => confirm(available.slice(keep))}
                  >
                    Review older backups
                  </button>
                  <small>
                    One-time cleanup of available backups for this project.
                  </small>
                </div>
              )}
              {!copies.length && <small>No backups recorded here.</small>}
              <div className="backup-list">
                {copies.map((r) => (
                  <div className="backup-entry" key={r.id}>
                    <div>
                      <button
                        disabled={busy}
                        title={r.file}
                        onClick={() => run("restore", r.id)}
                      >
                        Restore copy ·{" "}
                        {new Date(r.created * 1000).toLocaleString()}
                      </button>
                      {!selected && <small>{r.path}</small>}
                      <small>
                        {r.encrypted === undefined
                          ? "Unavailable or unknown"
                          : r.encrypted
                            ? "Encrypted"
                            : "Unencrypted"}{" "}
                        · {r.file}
                      </small>
                    </div>
                    {r.stamp && (
                      <button disabled={busy} onClick={() => confirm([r])}>
                        Delete
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )
        )}
      </div>
    </SheetDialog>
  );
}
