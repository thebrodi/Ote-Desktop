import { ShareCoding, CoderDialog } from "./CodingTeam";
import {
  inheritedKeys,
  markKey,
  checkTeam,
  affectedReturns,
  detachSource,
  previewReturn,
  protectedSource,
  type ReturnPreview,
} from "./collaboration";
import { Users, UserPlus } from "lucide-react";
import { useProject } from "./useProject";
import { hasDraft, useDraft } from "./drafts";
import { recordReplacement, type ChangeRange } from "./changes";
import { moveCaret, paintCaret } from "./transcriptKeys";
import { WindowedList } from "./WindowedList";
import { useIdleLock, trackComparisonActivity } from "./IdleLock";
import { usePassphrase } from "./Passphrase";
import { LockKeyhole, LockKeyholeOpen } from "lucide-react";
import { Reports } from "./Reports";
import { Recovery } from "./Recovery";
import { ChevronDown, History } from "lucide-react";
import { Exchange } from "./Exchange";
import { nodes } from "./memos";
import { SheetDialog, Library } from "./Library";
import { Import } from "./Import";
import { dropped, type Input } from "./read-files";
import { identify } from "./documents";
import {
  lazy,
  Suspense,
  useMemo,
  useState,
  useRef,
  useLayoutEffect,
} from "react";
import { createRoot } from "react-dom/client";
import { invoke, isTauri, Channel } from "@tauri-apps/api/core";
import {
  Pencil,
  NotebookPen,
  Bookmark,
  ArrowLeftRight,
  FilePlus2,
  FolderOpen,
  Undo2,
  Redo2,
  Copy,
  FileUp,
  FileText,
  Columns3,
  Check,
  Highlighter,
  X,
  TextSelect,
  BookOpen,
} from "lucide-react";
import "@fontsource-variable/source-serif-4";
import "@fontsource-variable/schibsted-grotesk";
import "./style.css";
import logo from "./ote.svg";
import sample from "../examples/Elina.txt?raw";
import {
  empty,
  edit,
  pieces,
  type Project,
  type Doc,
  type Span,
  type Mark,
} from "./model";
import { Codes } from "./Codes";
import { details, palette } from "./codebook";
import { usePanels } from "./Panels";
import { Menu, Stripes, recent } from "./Passage";
import "./workspace.css";
import { sampleComparison } from "./sample";
import { Compare, Detached } from "./Compare";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Collections, type Passage } from "./Collections";
import { Analyse } from "./Analyse";
const Memos = lazy(() => import("./Notebook"));
function App() {
  const [sharing, share] = useState(false);
  const [returned, reviewReturn] = useState<ReturnPreview>();
  const [byCoder, showCoders] = useState<string>();
  const [reports, showReports] = useState(false);
  const [recovery, recover] = useState<
    boolean | { original: string; withdrawal: boolean }
  >(false);
  const [exchange, exchangeOpen] = useState(false);
  const [notebook, writeMemo] = useState<true | Passage | string>();
  const [annotation, annotate] = useState<Mark>();
  const [batch, preview] = useState<Promise<Input[]>>();
  const [view, switchView] = useState<"code" | "compare" | "analyse">("code");
  const [collection, collect] = useState<Passage | true>();
  const [analysed, prepare] = useState(false);
  const [located, locate] = useState<Span>();
  const [visited, visit] = useState(false);
  const [session, start] = useState(0);
  const panels = usePanels();
  const [stripes, toggleStripes] = useState(true);
  const [highlights, toggleHighlights] = useState(true);
  const [adjust, setAdjust] = useState<Mark>();

  const removal = useRef<HTMLDialogElement>(null);
  const [pending, ask] = useState<{ doc: Doc; m: Mark }>();
  function remove() {
    if (!pending) return;
    const { doc, m } = pending;
    removal.current?.close();
    run(() =>
      persist({
        ...p,
        docs: p.docs.map((x) =>
          x === doc ? { ...doc, marks: doc.marks.filter((y) => y !== m) } : x,
        ),
      }),
    );
  }

  const article = useRef<HTMLElement>(null);
  const [sel, select] = useState<Span>();
  const {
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
  } = useProject(reset, article, sel?.end);
  const [mode, show] = useState(""),
    [value, input] = useState(""),
    [filter, find] = useState<number>(),
    [focused, focus] = useState<Mark>();
  const d = p.docs[i],
    name = path.split(/[\\/]/).pop();
  function reset() {
    locate(undefined);
    setAdjust(undefined);
    select(undefined);
    focus(undefined);
    find(undefined);
    show("");
    window.getSelection()?.removeAllRanges();
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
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

  const passphrase = usePassphrase();
  async function importCoding() {
    type Result = { locked: true } | { data: Project } | null;
    let result = await invoke<Result>("import_coding", { password: null });
    let reason;
    while (result && "locked" in result) {
      const password = await passphrase.ask("unlock", reason);
      if (!password) return;
      try {
        result = await invoke<Result>("import_coding", { password });
      } catch (e) {
        if (!String(e).includes("Could not unlock")) throw e;
        reason = String(e);
      }
    }
    if (result) reviewReturn(previewReturn(p, result.data));
  }
  function closeProject() {
    run(async () => {
      if ((await invoke<boolean>("close_project")) !== false)
        window.location.reload();
    });
  }
  const idle = useIdleLock(encrypted, session);
  type Opened = {
    path: string;
    data: Project;
    previous?: Project;
    warning?: string;
    backupWarning?: string;
    encrypted?: boolean;
    legacy?: boolean;
    notice?: string;
  };
  type Locked = { locked: true; restore: boolean };
  function open(
    data?: Project,
    comparison = false,
    mode?: "new" | "copy" | "save",
  ) {
    run(async () => {
      await openProject(data, comparison, undefined, mode);
    });
  }
  async function openProject(
    data?: Project,
    comparison = false,
    recent?: number,
    mode?: "new" | "copy" | "save" | "restore" | "withdraw",
  ): Promise<boolean> {
    let result: Opened | Locked | null;
    if (recent !== undefined) {
      const received = await invoke<Opened | Locked | null>("recovery", {
        action: mode === "restore" ? "restore" : "recent",
        id: recent,
      });
      if (!received) return false;
      result = received;
    } else {
      let reason;
      for (;;) {
        const password =
          mode === "new" || mode === "copy" || mode === "withdraw"
            ? await passphrase.ask(mode === "new" ? "new" : "copy", reason)
            : "";
        if (password === null) return false;
        try {
          result = await invoke<Opened | Locked | null>("project", {
            data: data ? JSON.stringify(data) : null,
            password: password || null,
            encryptedCopy: mode === "save" && encrypted,
            copyFrom:
              mode === "save" || mode === "copy" || mode === "withdraw"
                ? path
                : null,
          });
          break;
        } catch (e) {
          if (!password || !String(e).startsWith("Passphrase:")) throw e;
          reason = String(e);
        }
      }
    }
    let problem;
    while (result && "locked" in result) {
      const password = await passphrase.ask(
        result.restore ? "restore" : "unlock",
        problem,
      );
      if (password === null) return false;
      try {
        result = await invoke<Opened | null>("unlock", { password });
      } catch (e) {
        if (!String(e).includes("Could not unlock")) throw e;
        problem = String(e);
      }
    }
    if (!result) return false;
    const r = result;
    if (
      path &&
      r.encrypted &&
      (mode === "withdraw" || (mode === "copy" && !encrypted))
    )
      recover({ original: path, withdrawal: mode === "withdraw" });

    const opened = identify(r.data);
    checkTeam(opened);
    showCoders(undefined);
    const duplicates = opened.docs.reduce(
      (n, doc, j) => n + r.data.docs[j].marks.length - doc.marks.length,
      0,
    );
    fail(
      [
        r.notice || "",
        r.backupWarning || "",
        r.legacy
          ? "Ote 0.2 file. The first edit upgrades it for Ote 0.3. Use Save as first to keep the original."
          : "",
        r.warning ? "Recent projects unavailable. " + r.warning : "",
        duplicates
          ? "Duplicate code assignments combined: " +
            duplicates +
            ". Original file stays unchanged until you save an action."
          : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
    switchView(comparison ? "compare" : "code");
    prepare(false);
    visit(comparison);
    start((n) => n + 1);
    activate(opened, r.path, !!r.encrypted, r.previous);
    return true;
  }
  function update(doc: Doc, codes = p.codes) {
    run(() =>
      persist({ ...p, codes, docs: p.docs.map((x, j) => (j === i ? doc : x)) }),
    );
  }
  function add(code: number, codes = p.codes) {
    run(() => applyCode(code, codes));
  }
  async function applyCode(code: number, codes: string[]) {
    if (!sel) {
      if (codes !== p.codes) await persist({ ...p, codes });
      else {
        show("");
        find(code);
      }
      return;
    }
    if (
      d.marks.some(
        (m) =>
          "code" in m &&
          m.code === code &&
          m.start === sel.start &&
          m.end === sel.end,
      )
    ) {
      reset();
      return;
    }
    const next = { ...p, codes };
    const info = codes.map((_, k) => details(next, k));
    info[code] = { ...info[code], lastUsed: Date.now() };
    const doc = { ...d, marks: [...d.marks, { ...sel, code }] };
    await persist({
      ...next,
      details: info,
      docs: p.docs.map((x, j) => (j === i ? doc : x)),
    });
  }
  function capture() {
    const s = window.getSelection(),
      root = article.current;
    if (!s?.rangeCount || !root) return;
    const range = s.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return;
    locate(undefined);
    if (!adjust) focus(undefined);
    find(undefined);
    if (range.collapsed) {
      select(undefined);
      return;
    }
    const prefix = range.cloneRange();
    prefix.selectNodeContents(root);
    prefix.setEnd(range.startContainer, range.startOffset);
    const start = prefix.toString().length;
    select({ start, end: start + range.toString().length });
  }
  function beginAdjust(j: number, m: Mark) {
    jump(j, m);
    setAdjust(m);
  }
  function resizePassage() {
    if (!adjust || !sel || !("code" in adjust)) return;
    if (
      d.marks.some(
        (m) =>
          m !== adjust &&
          "code" in m &&
          m.code === adjust.code &&
          m.start === sel.start &&
          m.end === sel.end,
      )
    ) {
      fail("This passage already has that code.");
      return;
    }
    update({
      ...d,
      marks: d.marks.map((m) => (m === adjust ? { ...m, ...sel } : m)),
    });
  }
  useLayoutEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        batch ||
        editing ||
        busy ||
        mode ||
        pending ||
        e.repeat ||
        e.isComposing ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        document.querySelector("dialog[open]") ||
        (e.target instanceof Element &&
          e.target.closest("input,textarea,select,[contenteditable=true]"))
      )
        return;
      if (e.key === "Escape" && (sel || adjust)) {
        reset();
        return;
      }
      if (!sel || adjust) return;
      const k =
        e.key.toLowerCase() === "r"
          ? recent(p)[0]
          : /^[1-9]$/.test(e.key)
            ? p.codes.findIndex(
                (_, j) => details(p, j).shortcut === Number(e.key),
              )
            : -1;
      if (k >= 0) {
        e.preventDefault();
        add(k);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  function dialog(title: string, text = "") {
    input(text);
    show(title);
  }
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState<ReturnType<typeof edit>>();
  const [adjustingLink, adjustLink] = useState<number>();
  const affectedCoders = review ? affectedReturns(p, d) : [];
  const editor = useRef<HTMLTextAreaElement>(null);
  const replacement = useRef<Span | undefined>(undefined);
  const recorded = useRef<ChangeRange[] | undefined>(undefined);
  useLayoutEffect(() => {
    const area = editor.current;
    if (!editing || !area) return;
    recorded.current = [];
    const remember = () => {
      replacement.current = {
        start: area.selectionStart,
        end: area.selectionEnd,
      };
    };
    area.addEventListener("beforeinput", remember);
    return () => {
      area.removeEventListener("beforeinput", remember);
      recorded.current = undefined;
      replacement.current = undefined;
    };
  }, [editing]);
  const scroll = useRef(0);
  const dirty = editing && value !== d?.text;
  useLayoutEffect(() => {
    const target = editing ? editor.current : article.current;
    if (target) target.scrollTop = scroll.current;
  }, [editing]);
  const formDirty =
    !!mode &&
    (mode === "Edit annotation" && annotation && "memo" in annotation
      ? value !== annotation.memo
      : !!value.trim());
  useDraft("edit", dirty || formDirty);
  useDraft("busy", busy);
  const [closing, askClose] = useState<"editor" | "other">();
  const [exitAfterReview, setExitAfterReview] = useState(false);
  const memoGuard = useRef<((proceed: () => void) => void) | null>(null);
  const closeRequest = useRef<() => void>(() => {});
  async function quit(discardOthers = false) {
    if (
      !idle.locked &&
      !discardOthers &&
      (hasDraft("comparison") || hasDraft("query"))
    ) {
      askClose("other");
      return;
    }
    await invoke("quit_app");
  }
  useLayoutEffect(() => {
    closeRequest.current = () => {
      if (idle.locked) {
        if (document.querySelector(".lock-screen input"))
          void quit().catch((e) => fail(String(e)));
        return;
      }
      if (busy || closing) return;
      if (notebook) {
        memoGuard.current?.(() => {
          writeMemo(undefined);
          run(quit);
        });
        return;
      }
      if (dirty || formDirty) {
        askClose("editor");
        return;
      }
      if (document.querySelector("dialog[open]")) {
        // Leave other in-progress forms open rather than discarding their input.
        document.querySelector<HTMLDialogElement>("dialog[open]")?.focus();
        return;
      }
      run(quit);
    };
  });
  useLayoutEffect(() => {
    if (!isTauri()) return;
    const sink = new Channel<void>(() => closeRequest.current());
    invoke("watch_close", { sink }).catch((e) => fail(String(e)));
  }, []);
  function finish(discard = false, thenQuit = false) {
    if (!editing) {
      scroll.current = article.current?.scrollTop ?? 0;
      reset();
      input(d.text);
      setEditing(true);
      return;
    }
    scroll.current = editor.current?.scrollTop ?? 0;
    if (discard || !dirty) {
      setReview(undefined);
      adjustLink(undefined);
      fail("");
      setEditing(false);
      return;
    }
    let result: ReturnType<typeof edit>;
    try {
      result = review ?? edit(d, value, p.memos, undefined, recorded.current);
    } catch (e) {
      fail(String(e));
      return;
    }
    setExitAfterReview(thenQuit);
    if (result.affected || affectedReturns(p, d).length) {
      setReview(result);
      return;
    }
    saveEdit(result, thenQuit);
  }
  function chooseLink(index: number) {
    const area = editor.current;
    if (!area || !review) return;
    const { start, end } = review.previews[index].proposed;
    adjustLink(index);
    area.focus();
    area.setSelectionRange(start, end);
  }
  function correctLink() {
    if (!review || adjustingLink === undefined || !editor.current) return;
    const { selectionStart: start, selectionEnd: end } = editor.current;
    if (start === end) {
      fail("Select the revised words in the transcript first.");
      return;
    }
    try {
      const corrections = new Map(review.corrections);
      corrections.set(adjustingLink, { start, end });
      setReview(edit(d, value, p.memos, corrections, recorded.current));
      adjustLink(undefined);
      fail("");
    } catch (e) {
      fail(String(e));
    }
  }
  function saveEdit(result: ReturnType<typeof edit>, thenQuit = false) {
    run(async () => {
      await persist({
        ...detachSource(p, d),
        memos: result.memos,
        docs: p.docs.map((x, j) => (j === i ? result.doc : x)),
      });
      setReview(undefined);
      setEditing(false);
      setExitAfterReview(false);
      if (thenQuit) await quit();
    });
  }
  function submit(thenQuit = false) {
    const text = value.trim();
    if (!text) return;
    run(async () => {
      if (mode === "New code") {
        const code = p.codes.indexOf(text);
        if (code >= 0) await applyCode(code, p.codes);
        else await applyCode(p.codes.length, [...p.codes, text]);
      } else {
        let marks: Mark[];
        if (
          mode === "Edit annotation" &&
          annotation &&
          d.marks.includes(annotation)
        )
          marks = d.marks.map((m) =>
            m === annotation ? { ...m, memo: text } : m,
          );
        else if (mode === "Add annotation" && sel)
          marks = [...d.marks, { ...sel, memo: text }];
        else
          throw Error(
            "The passage changed. Check the annotation before saving.",
          );
        await persist({
          ...p,
          docs: p.docs.map((x, j) => (j === i ? { ...d, marks } : x)),
        });
      }
      if (thenQuit) await quit();
    });
  }
  function jump(j: number, m: Mark) {
    reset();
    index(j);
    focus(m);
    requestAnimationFrame(() =>
      document
        .querySelector("[data-active]")
        ?.scrollIntoView({ block: "center" }),
    );
  }
  const inherited = useMemo(() => inheritedKeys(p), [p.assignment]);
  const items = useMemo(
    () =>
      filter === undefined
        ? (d?.marks.map((m) => ({ doc: d, j: i, m })) ?? [])
        : p.docs.flatMap((doc, j) =>
            doc.marks
              .filter((m) => "code" in m && m.code === filter)
              .map((m) => ({ doc, j, m })),
          ),
    [p, d, i, filter],
  );
  const startButtons = (
    <>
      <button
        className="primary"
        title="New project"
        onClick={() => open(empty, false, "new")}
      >
        <FilePlus2 />
        New project
      </button>
      <button title="Open project" onClick={() => open()}>
        <FolderOpen />
        Open project
      </button>
      <button
        title="REFI-QDA Project (.qdpx)"
        onClick={() => exchangeOpen(true)}
      >
        <ArrowLeftRight />
        {path ? "Project exchange · QDPX" : "QDPX"}
      </button>
      <button onClick={() => recover(true)}>
        <History />
        Recent & backups
      </button>
    </>
  );
  const reveal = (h: Passage) => {
    reset();
    index(h.j);
    locate(h);
    switchView("code");
    requestAnimationFrame(() =>
      article.current
        ?.querySelector("[data-active]")
        ?.scrollIntoView({ block: "center" }),
    );
  };
  const upload = p.assignment ? null : (
    <button className="primary" onClick={() => preview(Promise.resolve([]))}>
      <FileUp />
      Import
    </button>
  );
  return (
    <fieldset
      disabled={busy}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        if (
          path &&
          !editing &&
          !p.assignment &&
          !adjust &&
          !busy &&
          !mode &&
          !document.querySelector("dialog[open]")
        )
          preview(dropped([...e.dataTransfer.items]));
      }}
    >
      {closing && (
        <SheetDialog close={() => askClose(undefined)}>
          <div className="exchange">
            <h2>
              {closing === "editor" && dirty
                ? "Save transcript changes before quitting?"
                : "Save changes first?"}
            </h2>
            {closing === "other" ? (
              <p>
                There are unfinished changes in{" "}
                {[
                  hasDraft("comparison") && "Compare",
                  hasDraft("query") && "Queries",
                ]
                  .filter(Boolean)
                  .join(" and ")}
                . Return to save them before quitting.
              </p>
            ) : (
              formDirty && (
                <p>
                  Your {mode === "New code" ? "code name" : "annotation"} has
                  unsaved changes.
                </p>
              )
            )}
            <div className="exchange-row">
              <button
                onClick={() => {
                  askClose(undefined);
                  if (closing === "other") {
                    if (hasDraft("comparison")) switchView("compare");
                    else {
                      switchView("analyse");
                      window.dispatchEvent(new Event("ote-review-query"));
                    }
                  }
                }}
              >
                Keep editing
              </button>
              <button
                onClick={() => {
                  askClose(undefined);
                  run(() => quit(true));
                }}
              >
                {closing === "editor" &&
                (hasDraft("comparison") || hasDraft("query"))
                  ? "Discard all & quit"
                  : "Discard & quit"}
              </button>
              {closing === "editor" && (
                <button
                  className="primary"
                  disabled={!!mode && !value.trim()}
                  onClick={() => {
                    askClose(undefined);
                    if (adjustingLink !== undefined)
                      fail("Finish adjusting the passage before saving.");
                    else if (mode) submit(true);
                    else finish(false, true);
                  }}
                >
                  Save &amp; quit
                </button>
              )}
            </div>
          </div>
        </SheetDialog>
      )}
      {sharing && (
        <ShareCoding p={p} close={() => share(false)} ask={passphrase.ask} />
      )}
      {(returned || (p.assignment && !p.assignment.coder)) && (
        <CoderDialog
          p={p}
          returned={returned}
          encrypted={encrypted}
          save={saveDocuments}
          close={returned ? () => reviewReturn(undefined) : closeProject}
          imported={() => {
            reviewReturn(undefined);
            visit(true);
            showCoders(returned!.coder.id);
            switchView("compare");
          }}
        />
      )}
      {idle.screen}
      {passphrase.dialog}
      {reports && (
        <Reports p={p} save={saveDocuments} close={() => showReports(false)} />
      )}
      {recovery && (
        <Recovery
          {...(typeof recovery === "object" ? recovery : {})}
          active={!!path}
          load={openProject}
          close={() => recover(false)}
        />
      )}
      {exchange && (
        <Exchange
          p={path ? p : undefined}
          close={() => exchangeOpen(false)}
          load={(project) => openProject(project, false, undefined, "new")}
        />
      )}
      {batch && (
        <Import
          p={p}
          initial={batch}
          save={saveDocuments}
          close={() => preview(undefined)}
        />
      )}
      {error && (
        <div role="alert">
          {error}
          <button onClick={() => fail("")}>
            <X />
          </button>
        </div>
      )}
      {!path ? (
        <main>
          <section>
            <h1>
              <img src={logo} width="112" alt="Ote" />
            </h1>
            <p>Read, code and annotate interviews.</p>
            <div className="row">{startButtons}</div>
            <div className="row">
              <button
                className="sample"
                onClick={() =>
                  open({
                    docs: [{ name: "Elina.txt", text: sample, marks: [] }],
                    codes: ["Belonging", "First impressions", "Small gestures"],
                  })
                }
              >
                <BookOpen />
                Try a fictional interview
              </button>
              <button
                className="sample"
                onClick={() => open(sampleComparison(), true)}
              >
                Try a sample comparison
              </button>
            </div>
          </section>
          <footer>Offline · Projects stay on your computer</footer>
        </main>
      ) : (
        <>
          <header inert={editing}>
            <img src={logo} width="36" alt="Ote" />
            <div className="workspace-switch">
              <button
                aria-pressed={view === "code"}
                onClick={() => switchView("code")}
              >
                Code
              </button>
              <button
                aria-pressed={view === "compare"}
                onClick={() => {
                  reset();
                  visit(true);
                  switchView("compare");
                }}
              >
                Compare
              </button>
              <button
                aria-pressed={view === "analyse"}
                onClick={() => {
                  reset();
                  prepare(true);
                  switchView("analyse");
                }}
              >
                Analyse
              </button>
            </div>
            <button title="Memos" onClick={() => writeMemo(true)}>
              <NotebookPen />
            </button>
            <button title="Quotation collections" onClick={() => collect(true)}>
              <Bookmark />
            </button>
            {view === "code" && (
              <div className="panel-buttons">{panels.buttons}</div>
            )}
            <strong title={path}>
              {name}
              {p.assignment?.coder && " · " + p.assignment.coder.name}
            </strong>
            {encrypted ? (
              <button title="Lock encrypted project" onClick={idle.lockNow}>
                <LockKeyhole aria-label="Encrypted project" />
              </button>
            ) : (
              <LockKeyholeOpen aria-label="Unencrypted project" />
            )}
            <small>
              {busy ? (
                "Working…"
              ) : dirty ? (
                "Unsaved edits"
              ) : (
                <>
                  <Check />
                  Saved
                </>
              )}
            </small>
            <div className="space" />
            <button
              title="Undo"
              disabled={!past.current.length}
              onClick={() => run(() => persist(past.current.at(-1)!, -1))}
            >
              <Undo2 />
            </button>
            <button
              title="Redo"
              disabled={!future.current.length}
              onClick={() => run(() => persist(future.current.at(-1)!, 1))}
            >
              <Redo2 />
            </button>
            <button popoverTarget="project-menu">
              Project <ChevronDown />
            </button>
            <div
              id="project-menu"
              popover="auto"
              onClick={(e) => {
                if ((e.target as Element).closest("button"))
                  e.currentTarget.hidePopover();
              }}
            >
              <button
                title="Save a copy and switch to it"
                onClick={() => open(p, false, "save")}
              >
                <Copy />
                Save as
              </button>
              <button onClick={() => open(p, false, "copy")}>
                <LockKeyhole />
                {encrypted ? "Copy with new passphrase" : "Save encrypted copy"}
              </button>
              {!p.assignment && p.docs.length > 0 && (
                <>
                  <button onClick={() => share(true)}>
                    <Users />
                    Share for coding
                  </button>
                  <button onClick={() => run(importCoding)}>
                    <UserPlus />
                    Import coding
                  </button>
                </>
              )}
              {idle.menu}
              {startButtons}
              <button onClick={() => showReports(true)}>
                <FileText />
                Reports & archive
              </button>
              <button onClick={closeProject}>
                <X />
                Close project
              </button>
            </div>
          </header>
          {notebook && (
            <Suspense fallback={null}>
              <Memos
                guard={memoGuard}
                p={p}
                initial={typeof notebook === "string" ? notebook : undefined}
                passage={typeof notebook === "object" ? notebook : undefined}
                save={saveDocuments}
                close={() => writeMemo(undefined)}
                source={reveal}
                code={(k) => {
                  reset();
                  find(k);
                  switchView("code");
                }}
              />
            </Suspense>
          )}
          {collection && (
            <Collections
              p={p}
              passage={collection === true ? undefined : collection}
              save={saveDocuments}
              close={() => collect(undefined)}
              source={reveal}
            />
          )}
          {analysed && (
            <Analyse
              key={"analyse-" + session}
              active={view === "analyse"}
              p={p}
              save={saveDocuments}
              source={reveal}
            />
          )}
          {visited && (
            <div key={session} hidden={view !== "compare"}>
              <Compare
                byCoder={byCoder}
                showCoders={showCoders}
                reveal={reveal}
                p={p}
                memo={writeMemo}
                bookmark={collect}
                blocked={
                  sharing ||
                  !!returned ||
                  !!(p.assignment && !p.assignment.coder) ||
                  exchange ||
                  !!notebook ||
                  !!collection ||
                  busy ||
                  editing ||
                  !!mode ||
                  !!adjust ||
                  !!pending
                }
                source={(h) => {
                  const m = p.docs[h.j]?.marks.find(
                    (x) =>
                      "code" in x && x.start === h.start && x.end === h.end,
                  );
                  if (m) {
                    switchView("code");
                    jump(h.j, m);
                  }
                }}
                save={async (next) => {
                  lock(true);
                  try {
                    await persist(next);
                  } finally {
                    lock(false);
                  }
                }}
              />
            </div>
          )}
          <div
            className="layout"
            style={{
              ...panels.style,
              display: view === "code" ? "grid" : "none",
            }}
          >
            <aside
              inert={editing || !!adjust}
              style={panels.hidden[0] ? { visibility: "hidden" } : {}}
            >
              <Library
                key={session}
                withdraw={(next) =>
                  openProject(next, false, undefined, "withdraw")
                }
                p={p}
                active={i}
                open={(j) => {
                  index(j);
                  reset();
                }}
                save={saveDocuments}
                upload={upload}
              />
            </aside>
            {panels.divider(0)}
            <section className={panels.compact ? "reader compact" : "reader"}>
              {!d ? (
                <main>
                  <FileText />
                  <h2>Bring in your first interview</h2>
                  <p>Drop files here or choose a folder to import.</p>
                  {upload}
                </main>
              ) : (
                <>
                  <nav>
                    {adjust && "code" in adjust ? (
                      <>
                        <strong title={p.codes[adjust.code]}>
                          {p.codes[adjust.code]}
                        </strong>
                        <small className="instruction">
                          {sel ? "New range selected" : "Reselect text"}
                        </small>
                        <div className="space" />
                        <button onClick={reset}>Cancel</button>
                        <button
                          className="primary"
                          disabled={!sel}
                          onClick={resizePassage}
                        >
                          Apply
                        </button>
                      </>
                    ) : (
                      <>
                        <strong title={d.name}>{d.name}</strong>
                        {!editing && (
                          <small className="hint">
                            Select text to code or add a memo
                          </small>
                        )}
                        <div className="space" />
                        {!editing && (
                          <div className="mark-controls">
                            <button
                              title="Show highlights"
                              aria-pressed={highlights}
                              onClick={() => toggleHighlights(!highlights)}
                            >
                              <Highlighter />
                            </button>
                            <button
                              title="Show coding stripes"
                              aria-pressed={stripes}
                              onClick={() => toggleStripes(!stripes)}
                            >
                              <Columns3 />
                            </button>
                          </div>
                        )}
                        <button
                          role="switch"
                          aria-checked={editing}
                          title={
                            protectedSource(p, d)
                              ? "Shared transcripts are read-only to keep coding aligned"
                              : undefined
                          }
                          disabled={!!review || protectedSource(p, d)}
                          onClick={() => finish()}
                        >
                          Edit text
                          <span className="track" />
                        </button>
                        {editing && !review && (
                          <>
                            <button onClick={() => finish(true)}>Cancel</button>
                            <button
                              className="primary"
                              onClick={() => finish()}
                            >
                              Save &amp; return
                            </button>
                          </>
                        )}
                      </>
                    )}{" "}
                  </nav>
                  {review && (
                    <div className="tools review-tools">
                      <div role="status">
                        {affectedCoders.length > 0 && (
                          <b>
                            Saving removes this interview and its linked
                            excerpts from returns by {affectedCoders.join(", ")}
                            . Empty returns disappear.{" "}
                          </b>
                        )}
                        {review.affected > 0 && (
                          <>
                            This edit affects {review.affected}{" "}
                            {review.affected === 1 ? "link" : "links"} to codes,
                            annotations or quotations. Saved quotations keep
                            their original wording.{" "}
                          </>
                        )}
                        {review.removed > 0 && (
                          <b>{review.removed} will be removed. </b>
                        )}
                      </div>
                      <div className="link-changes">
                        {review.previews.map((link, index) => (
                          <div key={index}>
                            <button
                              className="adjust-link"
                              disabled={adjustingLink !== undefined}
                              onClick={() => chooseLink(index)}
                            >
                              Adjust
                            </button>
                            <b>
                              {index + 1}. {link.kind} · position{" "}
                              {link.start + 1} → {link.proposed.start + 1}
                              {review.corrections.has(index) && " · Adjusted"}
                            </b>
                            <div>Before · {link.before}</div>
                            <div>
                              After · {link.after || "No linked text remains"}
                            </div>
                          </div>
                        ))}
                      </div>
                      {adjustingLink !== undefined ? (
                        <div className="row">
                          Select the revised words for link {adjustingLink + 1}.
                          <button
                            onClick={() => {
                              adjustLink(undefined);
                              fail("");
                            }}
                          >
                            Cancel
                          </button>
                          <button className="primary" onClick={correctLink}>
                            Use selection
                          </button>
                        </div>
                      ) : (
                        <div className="row">
                          <button
                            onClick={() => {
                              setReview(undefined);
                              setExitAfterReview(false);
                              editor.current?.focus();
                            }}
                          >
                            Keep editing
                          </button>
                          <button
                            className="primary"
                            onClick={() => saveEdit(review, exitAfterReview)}
                          >
                            {exitAfterReview
                              ? "Save changes & quit"
                              : "Save changes"}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {editing ? (
                    <textarea
                      className="editor"
                      readOnly={!!review}
                      ref={editor}
                      autoFocus
                      aria-label="Transcript text"
                      value={value}
                      onChange={(e) => {
                        const next = e.currentTarget.value;
                        recorded.current = recordReplacement(
                          recorded.current,
                          replacement.current,
                          value,
                          next,
                        );
                        replacement.current = undefined;
                        input(next);
                      }}
                    />
                  ) : (
                    <div className="transcript">
                      <article
                        key={d.id ?? i}
                        tabIndex={0}
                        ref={article}
                        aria-label="Transcript"
                        aria-description="Use Shift and arrows to select. Press Enter for coding actions."
                        onMouseUp={(e) => {
                          capture();
                          paintCaret(e.currentTarget);
                        }}
                        onFocus={(e) => {
                          const root = e.currentTarget,
                            s = window.getSelection();
                          if (
                            root.firstChild &&
                            !root.contains(s?.focusNode ?? null)
                          )
                            s?.collapse(root.firstChild.firstChild, 0);
                          paintCaret(root);
                        }}
                        onScroll={(e) => paintCaret(e.currentTarget)}
                        onBlur={(e) => {
                          const m = e.currentTarget
                            .nextElementSibling as HTMLElement;
                          if (m) m.hidden = true;
                        }}
                        onKeyDown={(e) => moveCaret(e, capture)}
                      >
                        {pieces(d, located).map((part) => {
                          const shades = !highlights
                            ? []
                            : part.marks.map((m) =>
                                "code" in m
                                  ? palette[details(p, m.code).color]
                                  : "#bc8a15",
                              );
                          return (
                            <span
                              key={part.start}
                              data-start={part.start}
                              data-active={
                                (located &&
                                  part.start >= located.start &&
                                  part.start < located.end) ||
                                (focused && part.marks.includes(focused)) ||
                                undefined
                              }
                              title={part.marks
                                .map((m) =>
                                  "code" in m ? p.codes[m.code] : m.memo,
                                )
                                .join(" · ")}
                              style={{
                                backgroundColor: shades[0]
                                  ? shades[0] + "26"
                                  : undefined,
                                boxShadow: shades
                                  .map(
                                    (c, j) =>
                                      "inset 0 -" + (j + 1) * 2 + "px " + c,
                                  )
                                  .join(","),
                              }}
                            >
                              {part.text}
                            </span>
                          );
                        })}
                      </article>
                      <i aria-hidden="true" className="reading-caret" hidden />
                      {stripes && (
                        <Stripes
                          root={article}
                          p={p}
                          d={d}
                          active={focused}
                          choose={(m) => beginAdjust(i, m)}
                        />
                      )}
                      {sel && !adjust && !mode && !pending && (
                        <Menu
                          key={sel.start + "-" + sel.end}
                          root={article}
                          p={p}
                          d={d}
                          memo={() => writeMemo({ ...sel, j: i })}
                          bookmark={() => collect({ ...sel, j: i })}
                          sel={sel}
                          apply={(k) => add(k)}
                          dialog={dialog}
                          close={reset}
                        />
                      )}
                    </div>
                  )}
                </>
              )}
            </section>
            {panels.divider(1)}
            <aside
              inert={editing || !!adjust}
              style={panels.hidden[1] ? { visibility: "hidden" } : {}}
            >
              <Codes
                p={p}
                key={path}
                filter={filter}
                apply={(k) => add(k)}
                create={() => dialog("New code")}
                save={async (next) => {
                  lock(true);
                  fail("");
                  try {
                    await persist(next);
                  } catch (e) {
                    fail(String(e));
                    throw e;
                  } finally {
                    lock(false);
                  }
                }}
              />
              {!p.codes.length && (
                <small>Create a code with + or select a passage first.</small>
              )}
              <hr />
              <h3>
                {filter === undefined ? "Passages" : "Matching passages"}
                {filter !== undefined && (
                  <button title="Show all" onClick={reset}>
                    <X />
                  </button>
                )}
              </h3>
              {p.memos
                ?.filter((m) =>
                  nodes(m.body).some((n) => {
                    const a = n.attrs;
                    if (!a) return false;
                    if (filter === undefined)
                      return (
                        d &&
                        (n.type === "evidence" ||
                          (n.type === "reference" && a.kind === "document")) &&
                        a.target === d.id
                      );
                    return (
                      n.type === "reference" &&
                      a.kind === "code" &&
                      a.target === p.codes[filter]
                    );
                  }),
                )
                .map((m) => (
                  <button
                    key={m.id}
                    onClick={() => writeMemo(m.id)}
                    title="Open linked memo"
                  >
                    <NotebookPen />
                    {m.title}
                  </button>
                ))}
              <WindowedList
                key={filter === undefined ? "doc" + i : "code" + filter}
                items={items}
                label="passages"
              >
                {({ doc, j, m }, k) => (
                  <div className="passage" key={k}>
                    <button onClick={() => jump(j, m)}>
                      <b>
                        {"code" in m
                          ? p.codes[m.code]
                          : "Annotation · " + m.memo}
                      </b>
                      <em>{doc.text.slice(m.start, m.end)}</em>
                      <small>{doc.name}</small>
                    </button>
                    {inherited.has(markKey(doc.id!, m)) ? (
                      <small>Shared</small>
                    ) : (
                      <>
                        {"memo" in m && (
                          <button
                            title="Edit annotation"
                            onClick={() => {
                              annotate(m);
                              dialog("Edit annotation", m.memo);
                            }}
                          >
                            <Pencil />
                          </button>
                        )}
                        {"code" in m && (
                          <button
                            title="Adjust boundaries"
                            onClick={() => beginAdjust(j, m)}
                          >
                            <TextSelect />
                          </button>
                        )}
                        <button
                          title={
                            "code" in m
                              ? "Remove code from passage"
                              : "Remove annotation"
                          }
                          onClick={() => {
                            ask({ doc, m });
                            removal.current?.showModal();
                          }}
                        >
                          <X />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </WindowedList>
            </aside>
          </div>
        </>
      )}
      <dialog
        ref={removal}
        aria-labelledby="question"
        onClose={() => ask(undefined)}
      >
        <h2 id="question">
          Do you really want to remove{" "}
          {pending && "code" in pending.m ? (
            <>“{p.codes[pending.m.code]}” from this passage</>
          ) : (
            "this annotation"
          )}
          ?
        </h2>
        <div className="row">
          <button onClick={() => removal.current?.close()}>Cancel</button>
          <button className="primary" onClick={remove}>
            Remove
          </button>
        </div>
      </dialog>
      {mode && (
        <div className="overlay">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") show("");
            }}
          >
            <h2>{mode}</h2>
            {mode === "New code" ? (
              <input
                aria-label="Code name"
                autoFocus
                placeholder="Code name"
                value={value}
                onChange={(e) => input(e.target.value)}
              />
            ) : (
              <textarea
                aria-label={mode}
                autoFocus
                rows={6}
                value={value}
                onChange={(e) => input(e.target.value)}
              />
            )}
            <div className="row">
              <button type="button" onClick={() => show("")}>
                Cancel
              </button>
              <button className="primary" disabled={!value.trim()}>
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </fieldset>
  );
}
// Both webviews display research text. Keep the system's search, translation
// and sharing menu out of the editor, including dialogs and detached columns.
window.addEventListener("contextmenu", (event) => event.preventDefault(), true);
window.addEventListener(
  "keydown",
  (event) => {
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
      event.preventDefault();
  },
  true,
);
const label = isTauri() ? getCurrentWindow().label : "main";
if (label.startsWith("compare-")) trackComparisonActivity();
createRoot(document.getElementById("root")!).render(
  label.startsWith("compare-") ? <Detached label={label} /> : <App />,
);
