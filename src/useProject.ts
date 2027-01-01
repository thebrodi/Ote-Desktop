import { useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { identify } from "./documents";
import { empty, type Project } from "./model";
import { paintCaret } from "./transcriptKeys";
import { guardCoding } from "./collaboration";
import { activity } from "./activity";

// One owner for the active snapshot, save queue guard and undo/redo stacks.
export function useProject(
  reset: () => void,
  transcript: React.RefObject<HTMLElement | null>,
  selectionEnd?: number,
) {
  const [p, set] = useState<Project>(empty),
    [path, file] = useState(""),
    [encrypted, protect] = useState(false),
    [i, index] = useState(0),
    [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const past = useRef<Project[]>([]),
    future = useRef<Project[]>([]);
  const restoring = useRef<HTMLElement | null>(null);
  const resume = useRef<number | undefined>(undefined);
  const saving = useRef(false);
  function lock(value: boolean) {
    if (
      value &&
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
    ) {
      restoring.current = document.activeElement;
      resume.current =
        document.activeElement === transcript.current ||
        document.activeElement.closest(".floating")
          ? selectionEnd
          : undefined;
    }
    setBusy(value);
  }
  useLayoutEffect(() => {
    if (busy || !restoring.current) return;
    const el = restoring.current;
    restoring.current = null;
    if (
      document.activeElement !== document.body ||
      document.querySelector("dialog[open]")
    )
      return;
    if (el.isConnected && !el.matches(":disabled"))
      el.focus({ preventScroll: true });
    if (document.activeElement === document.body)
      transcript.current?.focus({ preventScroll: true });
    const root = transcript.current,
      offset = resume.current;
    if (root && document.activeElement === root && offset !== undefined) {
      for (const part of root.children) {
        const index = offset - Number(part.getAttribute("data-start"));
        if (
          part.firstChild instanceof Text &&
          index >= 0 &&
          index <= part.firstChild.length
        ) {
          window.getSelection()?.collapse(part.firstChild, index);
          paintCaret(root, true);
          break;
        }
      }
    }
  }, [busy, p]);
  function activate(
    project: Project,
    filename: string,
    secured: boolean,
    previous?: Project,
  ) {
    file(filename);
    protect(secured);
    set(project);
    index(0);
    past.current =
      previous &&
      (!project.assignment ||
        (project.assignment.coder?.id &&
          previous.assignment?.coder?.id === project.assignment.coder.id))
        ? [identify(previous)]
        : [];
    future.current = [];
    restoring.current = null;
    reset();
  }
  async function persist(next: Project, dir = 0, at = i) {
    if (saving.current)
      throw Error("A save is already in progress. Try again.");
    saving.current = true;
    try {
      guardCoding(p, next, dir !== 0);
      const joining = !!next.assignment?.coder && !p.assignment?.coder;
      const event = activity(p, next, dir);
      next = {
        ...next,
        history: [
          ...(p.history ?? []),
          { date: new Date().toISOString(), event },
        ],
      };
      const result = await invoke<
        | string
        | null
        | {
            path: string;
            backupWarning: string;
            warning?: string;
            notice?: string;
          }
      >("save", {
        path,
        data: JSON.stringify(next),
      });
      const rescued = result && typeof result === "object" ? result : null;
      if (typeof result === "string" && result)
        fail("Project saved. " + result);
      if (rescued?.path) {
        file(rescued.path);
        fail(
          [
            "Change saved in a new copy. You are now working in " +
              rescued.path +
              ".",
            rescued.backupWarning,
            rescued.notice,
            rescued.warning &&
              "Recent projects unavailable. " + rescued.warning,
          ]
            .filter(Boolean)
            .join(" "),
        );
      }
      if (joining || rescued?.path) {
        past.current = [];
        future.current = [];
      } else if (dir === -1) {
        past.current.pop();
        future.current.push(p);
      } else {
        past.current.push(p);
        if (past.current.length > 80) past.current.shift();
        if (dir) future.current.pop();
        else future.current = [];
      }
      set(next);
      index(Math.min(at, Math.max(0, next.docs.length - 1)));
      reset();
    } finally {
      saving.current = false;
    }
  }
  async function saveDocuments(next: Project, at?: number) {
    lock(true);
    try {
      await persist(next, 0, at);
    } finally {
      lock(false);
    }
  }
  return {
    p,
    path,
    encrypted,
    i,
    index,
    busy,
    lock,
    error,
    fail,
    past,
    future,
    activate,
    persist,
    saveDocuments,
  };
}
