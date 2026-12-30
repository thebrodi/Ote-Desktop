import { Reports } from "./Reports";
import { Recovery } from "./Recovery";
import { ChevronDown, History } from "lucide-react";
import { Exchange } from "./Exchange";
import { nodes } from "./memos";
import { Library } from "./Library";
import { Import } from "./Import";
import { dropped, type Input } from "./read-files";
import { identify } from "./documents";
import { lazy, Suspense, useState, useRef, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { invoke, isTauri } from "@tauri-apps/api/core";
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
  const [reports, showReports] = useState(false);
  const [recovery, recover] = useState(false);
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

  const [p, set] = useState<Project>(empty),
    [path, file] = useState(""),
    [i, index] = useState(0),
    [sel, select] = useState<Span>(),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [mode, show] = useState(""),
    [value, input] = useState(""),
    [filter, find] = useState<number>(),
    [focused, focus] = useState<Mark>();
  const past = useRef<Project[]>([]),
    future = useRef<Project[]>([]),
    article = useRef<HTMLElement>(null);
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
  function open(data?: Project, comparison = false) {
    run(async () => {
      await openProject(data, comparison);
    });
  }
  async function openProject(
    data?: Project,
    comparison = false,
    recent?: number,
  ) {
    const r = await invoke<{
      path: string;
      data: Project;
      previous?: Project;
      warning?: string;
    } | null>(
      recent ? "recovery" : "project",
      recent
        ? { action: "recent", id: recent }
        : { data: data ? JSON.stringify(data) : null },
    );
    if (!r) return false;
    file(r.path);
    fail(r.warning ? "Recent projects unavailable. " + r.warning : "");
    switchView(comparison ? "compare" : "code");
    prepare(false);
    visit(comparison);
    start((n) => n + 1);
    set(identify(r.data));
    index(0);
    reset();
    past.current = r.previous ? [identify(r.previous)] : [];
    future.current = [];
    return true;
  }
  async function persist(next: Project, dir = 0, at = i) {
    const event =
      dir === -1
        ? "Undo"
        : dir
          ? "Redo"
          : next.docs.length > p.docs.length
            ? "Document import"
            : next.docs.length < p.docs.length
              ? "Document removal"
              : next.memos !== p.memos
                ? "Memo change"
                : next.codes !== p.codes
                  ? "Codebook change"
                  : next.docs.some((d, j) => d.marks !== p.docs[j]?.marks)
                    ? "Passage or annotation change"
                    : next.details !== p.details
                      ? "Codebook revision"
                      : "Project change";
    next = {
      ...next,
      history: [
        ...(p.history ?? []),
        { date: new Date().toISOString(), event },
      ],
    };
    const warning = await invoke<string | null>("save", {
      path,
      data: JSON.stringify(next),
    });
    if (typeof warning === "string" && warning)
      fail("Project saved. Backup failed. " + warning);
    if (dir === -1) {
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
  }
  function update(doc: Doc, codes = p.codes) {
    run(() =>
      persist({ ...p, codes, docs: p.docs.map((x, j) => (j === i ? doc : x)) }),
    );
  }
  function add(code: number, codes = p.codes) {
    if (!sel) {
      if (codes !== p.codes) run(() => persist({ ...p, codes }));
      else find(code);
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
    run(() =>
      persist({
        ...next,
        details: info,
        docs: p.docs.map((x, j) => (j === i ? doc : x)),
      }),
    );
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
  const editor = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef(0);
  const dirty = editing && value !== d?.text;
  useLayoutEffect(() => {
    const target = editing ? editor.current : article.current;
    if (target) target.scrollTop = scroll.current;
  }, [editing]);
  function finish(discard = false) {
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
      fail("");
      setEditing(false);
      return;
    }
    const result = edit(d, value, p.memos);
    if (result.affected) {
      setReview(result);
      return;
    }
    saveEdit(result);
  }
  function saveEdit(result: ReturnType<typeof edit>) {
    run(async () => {
      await persist({
        ...p,
        memos: result.memos,
        docs: p.docs.map((x, j) => (j === i ? result.doc : x)),
      });
      setReview(undefined);
      setEditing(false);
    });
  }
  function submit() {
    if (mode === "Edit annotation" && annotation)
      update({
        ...d,
        marks: d.marks.map((m) =>
          m === annotation
            ? { start: m.start, end: m.end, memo: value.trim() }
            : m,
        ),
      });
    else if (mode === "Add annotation" && sel)
      update({ ...d, marks: [...d.marks, { ...sel, memo: value.trim() }] });
    else {
      const code = p.codes.indexOf(value.trim());
      if (code >= 0) {
        show("");
        add(code);
      } else add(p.codes.length, [...p.codes, value.trim()]);
    }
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
  const items = p.docs.flatMap((doc, j) =>
    doc.marks.map((m) => ({ doc, j, m })),
  );
  const startButtons = (
    <>
      <button
        className="primary"
        title="New project"
        onClick={() => open(empty)}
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
  async function saveDocuments(next: Project, at?: number) {
    lock(true);
    try {
      await persist(next, 0, at);
    } finally {
      lock(false);
    }
  }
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
  const upload = (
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
          !adjust &&
          !busy &&
          !mode &&
          !document.querySelector("dialog[open]")
        )
          preview(dropped([...e.dataTransfer.items]));
      }}
    >
      {reports && (
        <Reports p={p} save={saveDocuments} close={() => showReports(false)} />
      )}
      {recovery && (
        <Recovery
          active={!!path}
          load={openProject}
          close={() => recover(false)}
        />
      )}
      {exchange && (
        <Exchange
          p={path ? p : undefined}
          close={() => exchangeOpen(false)}
          load={openProject}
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
            <strong title={path}>{name}</strong>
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
                onClick={() => open(p)}
              >
                <Copy />
                Save as
              </button>
              {startButtons}
              <button onClick={() => showReports(true)}>
                <FileText />
                Reports & archive
              </button>
            </div>
          </header>
          {notebook && (
            <Suspense fallback={null}>
              <Memos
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
                p={p}
                memo={writeMemo}
                bookmark={collect}
                blocked={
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
                          disabled={!!review}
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
                    <div
                      className="tools review-tools"
                      onMouseDown={(e) => e.preventDefault()}
                    >
                      <div role="status">
                        This edit affects {review.affected}{" "}
                        {review.affected === 1 ? "link" : "links"} to codes,
                        annotations or quotations. Saved quotations keep their
                        original wording.{" "}
                        {review.removed > 0 && (
                          <b>{review.removed} will be removed. </b>
                        )}
                        {review.affected > review.removed &&
                          "Remaining affected links will include the replacement text."}
                      </div>
                      <div className="row">
                        <button
                          onClick={() => {
                            setReview(undefined);
                            editor.current?.focus();
                          }}
                        >
                          Keep editing
                        </button>
                        <button
                          className="primary"
                          onClick={() => saveEdit(review)}
                        >
                          Save changes
                        </button>
                      </div>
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
                      onChange={(e) => input(e.target.value)}
                    />
                  ) : (
                    <div className="transcript">
                      <article
                        key={d.id ?? i}
                        tabIndex={0}
                        ref={article}
                        onMouseUp={capture}
                        onKeyUp={(e) => {
                          if (
                            e.shiftKey ||
                            [
                              "Shift",
                              "ArrowLeft",
                              "ArrowRight",
                              "ArrowUp",
                              "ArrowDown",
                              "Home",
                              "End",
                              "a",
                            ].includes(e.key)
                          )
                            capture();
                        }}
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
              {items
                .filter(({ j, m }) =>
                  filter === undefined
                    ? j === i
                    : "code" in m && m.code === filter,
                )
                .map(({ doc, j, m }, k) => (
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
                  </div>
                ))}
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
const label = isTauri() ? getCurrentWindow().label : "main";
createRoot(document.getElementById("root")!).render(
  label.startsWith("compare-") ? <Detached label={label} /> : <App />,
);
