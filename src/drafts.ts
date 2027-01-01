import { invoke, isTauri } from "@tauri-apps/api/core";
import { useLayoutEffect } from "react";

// One set per webview. Only the transition between clean and dirty crosses
// the desktop bridge. Draft content stays with its editor.
type Kind = "edit" | "dialog" | "comparison" | "query" | "busy";
const active = new Map<symbol, Kind>();
export function hasDraft(kind?: Kind) {
  return kind ? [...active.values()].includes(kind) : active.size > 0;
}
function beforeUnload(event: BeforeUnloadEvent) {
  if ([...active.values()].every((kind) => kind === "busy")) return;
  event.preventDefault();
  event.returnValue = true;
}
function notify(dirty: boolean) {
  if (dirty) window.addEventListener("beforeunload", beforeUnload);
  else window.removeEventListener("beforeunload", beforeUnload);
  if (isTauri()) {
    void invoke("draft_state", { dirty }).catch(() =>
      console.error("Could not update the desktop draft guard."),
    );
  }
}
export function useDraft(kind: Kind, dirty: boolean) {
  useLayoutEffect(() => {
    if (!dirty) return;
    const id = Symbol();
    active.set(id, kind);
    if (active.size === 1) notify(true);
    return () => {
      active.delete(id);
      if (!active.size) notify(false);
    };
  }, [dirty, kind]);
}
