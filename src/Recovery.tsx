import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { SheetDialog } from "./Library";
import { X } from "lucide-react";
import type { Project } from "./model";
type Entry = { id: number; path: string; file: string; created: number };
type Catalog = { recent: Entry[]; copies: Entry[]; folder: string };
export function Recovery({
  close,
  load,
  active,
}: {
  close: () => void;
  load: (p?: Project, compare?: boolean, recent?: number) => Promise<boolean>;
  active: boolean;
}) {
  const [list, set] = useState<Catalog>(),
    [message, notify] = useState(""),
    [busy, lock] = useState(false);
  async function run(action: string, id?: number) {
    lock(true);
    notify("");
    try {
      if (action === "recent" || action === "restore") {
        const restored =
          action === "restore"
            ? await invoke<Project>("recovery", { action, id })
            : undefined;
        if (await load(restored, false, restored ? undefined : id)) close();
      } else {
        set(await invoke<Catalog>("recovery", { action }));
        if (action === "backup") notify("Backup saved.");
      }
    } catch (e) {
      notify(String(e));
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
        {list && (
          <>
            {list.recent.length > 0 && (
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
              Changes save automatically. Ote makes a separate copy on the first
              change after five minutes. Copies include sensitive data and stay
              on disk until you remove them. Restore to a new file to keep the
              original.
            </small>
            <div className="backup-list">
              {list.copies.map((r) => (
                <button
                  disabled={busy}
                  title={r.file}
                  key={r.id}
                  onClick={() => run("restore", r.id)}
                >
                  Restore copy · {new Date(r.created * 1000).toLocaleString()}
                  <br />
                  {r.path}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </SheetDialog>
  );
}
