import { memoText } from "./qdpx";
import { useLayoutEffect, useState, useRef, type ReactNode } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { Node, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import {
  Plus,
  X,
  Bold,
  Italic,
  Heading2,
  List,
  ListOrdered,
  Quote,
  Table2,
  AtSign,
  Link2,
  Trash2,
  BookOpen,
} from "lucide-react";
import { SheetDialog, type Save } from "./Library";
import {
  citation,
  evidence,
  label,
  nodes,
  saveMemo,
  type Memo,
  type Passage,
  type Ref,
} from "./memos";
import type { Project } from "./model";
import "./memos.css";

type Props = {
  guard: { current: ((proceed: () => void) => void) | null };
  p: Project;
  initial?: string;
  passage?: Passage;
  close: () => void;
  save: Save;
  source: (h: Passage) => void;
  code: (k: number) => void;
};
function extensions(p: Project) {
  return [
    StarterKit.configure({
      link: { openOnClick: false, autolink: false, linkOnPaste: false },
    }),
    TableKit,
    Node.create({
      name: "reference",
      inline: true,
      group: "inline",
      atom: true,
      addAttributes: () => ({ target: { default: "" }, kind: { default: "" } }),
      renderHTML({ node }) {
        return [
          "span",
          { class: "mention", title: node.attrs.kind },
          "@" + (label(p, node.attrs as Ref) || "Removed " + node.attrs.kind),
        ];
      },
    }),
    Node.create({
      name: "evidence",
      group: "block",
      atom: true,
      addAttributes: () => ({
        target: { default: "" },
        start: { default: 0 },
        end: { default: 0 },
        original: { default: "" },
      }),
      renderHTML({ node }) {
        const e = evidence(p, node.toJSON());
        return [
          "div",
          { class: "citation", title: "Open in transcript" },
          ["div", {}, e.original],
          ["small", {}, e.location],
          ...(e.changed
            ? [["strong", {}, "Source changed"] as [string, {}, string]]
            : []),
        ];
      },
    }),
  ];
}
function plain(m: Memo) {
  return [
    m.title,
    m.folder,
    m.tags,
    ...nodes(m.body).map((n) => n.text || n.attrs?.original || ""),
  ]
    .join(" ")
    .toLowerCase();
}
function blank(): Memo {
  return {
    id: crypto.randomUUID(),
    title: "",
    folder: "",
    tags: "",
    project: false,
    body: { type: "doc", content: [{ type: "paragraph" }] },
  };
}
export default function Memos(props: Props) {
  const { p, passage, close, save, source, code } = props;
  const list = p.memos ?? [];
  const [selected, open] = useState<Memo>(() =>
    passage
      ? blank()
      : (list.find((m) => m.id === props.initial) ?? list[0] ?? blank()),
  );
  const shared = p.assignment?.memoIds.includes(selected.id);
  const [query, search] = useState("");
  const [folder, filter] = useState("");
  const [insert, attach] = useState(passage);
  const dirty = useRef(false);
  const [pending, ask] = useState<() => void>();
  const [remove, confirm] = useState(false);
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const submit = useRef<() => Memo>(() => selected);
  function go(action: () => void, keepsAttachment = false) {
    if (busy) return;
    if (dirty.current || (insert && !keepsAttachment)) {
      confirm(false);
      ask(() => action);
    } else action();
  }
  useLayoutEffect(() => {
    props.guard.current = go;
    const guard = (e: BeforeUnloadEvent) => {
      if (dirty.current || insert) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => {
      props.guard.current = null;
      window.removeEventListener("beforeunload", guard);
    };
  });
  function choose(m: Memo, h?: Passage) {
    confirm(false);
    ask(undefined);
    open(m);
    attach(h);
    fail("");
    dirty.current = false;
  }
  async function commit(deleting = false) {
    lock(true);
    fail("");
    try {
      const next = deleting
        ? { ...p, memos: list.filter((m) => m.id !== selected.id) }
        : saveMemo(p, submit.current());
      await save(next);
      dirty.current = false;
      confirm(false);
      ask(undefined);
      if (pending && !deleting) pending();
      else if (deleting) {
        filter("");
        search("");
        choose(next.memos?.[0] ?? blank());
      } else close();
    } catch (e) {
      fail(String(e));
      ask(undefined);
    } finally {
      lock(false);
    }
  }
  const visible = list.filter(
    (m) =>
      (!folder || m.folder === folder) &&
      plain(m).includes(query.trim().toLowerCase()),
  );
  return (
    <SheetDialog
      close={() => {
        if (pending) ask(undefined);
        else if (remove) confirm(false);
        else go(close);
      }}
    >
      <div className="notebook">
        <div className="memo-index">
          <div className="memo-line">
            <h2>Memos</h2>
            <div className="space" />
            <button
              title="New memo"
              onClick={() => go(() => choose(blank(), insert), true)}
            >
              <Plus />
            </button>
          </div>
          <input
            type="search"
            aria-label="Search memos"
            placeholder="Search or filter by tag"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Filter memo folder"
            value={folder}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All folders</option>
            {[...new Set(list.map((m) => m.folder).filter(Boolean))]
              .sort()
              .map((f) => (
                <option key={f}>{f}</option>
              ))}
          </select>
          {list.length === 0 && (
            <p>
              Save your first memo here. Type @ to link a document, code or
              memo.
            </p>
          )}
          {visible.map((m) => (
            <button
              key={m.id}
              className="memo-entry"
              aria-pressed={selected.id === m.id}
              onClick={() => {
                if (m.id !== selected.id) go(() => choose(m, insert), true);
              }}
            >
              <b>{m.title}</b>
              <small>
                {[m.project ? "Project" : "", m.folder, m.tags]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </button>
          ))}
        </div>
        <div className="memo-page">
          <div className="memo-line">
            {insert ? (
              <>
                <small>Attach passage to</small>
                <select
                  aria-label="Attach passage to"
                  value={selected.id}
                  onChange={(e) => {
                    const target =
                      list.find((m) => m.id === e.target.value) ?? blank();
                    go(() => choose(target, insert), true);
                  }}
                >
                  <option
                    value={
                      list.some((m) => m.id === selected.id) ? "" : selected.id
                    }
                  >
                    New memo
                  </option>
                  {list.map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <small>Research memo</small>
            )}
            <div className="space" />
            {!shared && list.some((m) => m.id === selected.id) && (
              <button
                title="Delete memo"
                onClick={() => {
                  ask(undefined);
                  confirm(true);
                }}
              >
                <Trash2 />
              </button>
            )}
            <button title="Close memos" onClick={() => go(close)}>
              <X />
            </button>
          </div>
          {shared ? (
            <div className="shared-note">
              <h3>{selected.title}</h3>
              {memoText(p, selected.body)}
            </div>
          ) : (
            <Composer
              key={selected.id}
              p={p}
              memo={selected}
              passage={insert}
              change={() => (dirty.current = true)}
              register={(fn) => (submit.current = fn)}
              navigate={(n) => {
                if (n.type === "evidence") {
                  const e = evidence(p, n);
                  if (!e.current) {
                    fail("This passage is no longer available.");
                    return;
                  }
                  go(() => {
                    close();
                    source({ j: e.j, start: e.start, end: e.end });
                  });
                  return;
                }
                const ref = n.attrs as Ref;
                if (!label(p, ref)) {
                  fail("This reference is no longer available.");
                  return;
                }
                go(() => {
                  if (ref.kind === "memo") {
                    choose(list.find((m) => m.id === ref.target)!);
                    return;
                  }
                  close();
                  if (ref.kind === "code") code(p.codes.indexOf(ref.target));
                  else
                    source({
                      j: p.docs.findIndex((d) => d.id === ref.target),
                      start: 0,
                      end: 0,
                    });
                });
              }}
            />
          )}
          {error && <div role="alert">{error}</div>}
          <div className="memo-line">
            {remove ? (
              <>
                <b>Delete this memo and its contents?</b>
                <div className="space" />
                <button onClick={() => confirm(false)}>Cancel</button>
                <button className="primary" onClick={() => commit(true)}>
                  Delete
                </button>
              </>
            ) : pending ? (
              <>
                <b>Save changes first?</b>
                <div className="space" />
                <button onClick={() => ask(undefined)}>Cancel</button>
                <button
                  onClick={() => {
                    ask(undefined);
                    dirty.current = false;
                    pending();
                  }}
                >
                  Discard
                </button>
              </>
            ) : (
              <>
                <small>
                  {shared
                    ? "Shared memo · Read-only"
                    : "Type @ to reference a source"}
                </small>
                <div className="space" />
              </>
            )}
            {!remove && !shared && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => commit()}
              >
                Save memo
              </button>
            )}
          </div>
        </div>
      </div>
    </SheetDialog>
  );
}

function Composer({
  p,
  memo,
  passage,
  register,
  change,
  navigate,
}: {
  p: Project;
  memo: Memo;
  passage?: Passage;
  register: (fn: () => Memo) => void;
  change: () => void;
  navigate: (n: JSONContent) => void;
}) {
  const [draft, set] = useState(memo);
  const [picker, pick] = useState<"references" | "quotes" | "link" | "table">();
  const [query, search] = useState("");
  const [warning, warn] = useState("");
  function panel(next?: typeof picker) {
    pick(next);
    search("");
    warn("");
  }
  function update(delta: Partial<Memo>) {
    change();
    set({ ...draft, ...delta });
  }
  const editor = useEditor({
    extensions: extensions(p),
    shouldRerenderOnTransaction: true,
    content: passage
      ? {
          type: "doc",
          content: [
            ...(memo.body.content ?? []),
            citation(p, passage),
            { type: "paragraph" },
          ],
        }
      : memo.body,
    onUpdate: change,
    editorProps: {
      attributes: {
        "aria-label": "Memo body",
        role: "textbox",
        "aria-multiline": "true",
      },
      handleKeyDown: (_, e) => {
        if (e.key === "@" && !e.isComposing) {
          panel("references");
          return true;
        }
        return false;
      },
      handleClickOn: (_, __, node, ___, e, direct) => {
        if (
          direct &&
          (node.type.name === "reference" || node.type.name === "evidence")
        ) {
          e.preventDefault();
          navigate(node.toJSON());
          return true;
        }
        return false;
      },
      handleClick: (_, __, e) => {
        const a = (e.target as Element).closest("a");
        if (a) {
          e.preventDefault();
          panel("link");
          search(a.getAttribute("href") || "");
          return true;
        }
        return false;
      },
    },
  });
  if (!editor) return null;
  register(() => ({ ...draft, body: editor.getJSON() }));
  const chain = () => editor.chain().focus();
  const tool = (
    name: string,
    icon: ReactNode,
    run: () => unknown,
    active?: string,
  ) => (
    <button
      title={name}
      aria-pressed={active ? editor.isActive(active) : undefined}
      onClick={run}
    >
      {icon}
    </button>
  );
  const refs: Ref[] = [
    ...p.docs.map((d) => ({ kind: "document" as const, target: d.id! })),
    ...p.codes.map((target) => ({ kind: "code" as const, target })),
    ...(p.memos ?? [])
      .filter((m) => m.id !== memo.id)
      .map((m) => ({ kind: "memo" as const, target: m.id })),
  ];
  function insert(n: JSONContent) {
    const paragraph = { type: "paragraph" };
    const content =
      n.type === "evidence" && editor.isEmpty ? [paragraph, n, paragraph] : n;
    chain().insertContent(content).run();
    panel();
  }
  function matches(s: string) {
    return s.toLowerCase().includes(query.toLowerCase());
  }
  function link() {
    try {
      const u = new URL(query);
      if (!["http:", "https:"].includes(u.protocol)) throw Error();
      if (editor.state.selection.empty && !editor.isActive("link"))
        chain()
          .insertContent({
            type: "text",
            text: u.href,
            marks: [{ type: "link", attrs: { href: u.href } }],
          })
          .run();
      else chain().extendMarkRange("link").setLink({ href: u.href }).run();
      panel();
    } catch {
      warn("Use an http or https address.");
    }
  }
  return (
    <>
      <input
        className="memo-title"
        aria-label="Memo title"
        placeholder="Untitled memo"
        value={draft.title}
        onChange={(e) => update({ title: e.target.value })}
      />
      <div className="memo-line">
        <input
          aria-label="Memo folder"
          placeholder="Folder"
          value={draft.folder}
          onChange={(e) => update({ folder: e.target.value })}
        />
        <input
          aria-label="Memo tags"
          placeholder="Tags, comma separated"
          value={draft.tags}
          onChange={(e) => update({ tags: e.target.value })}
        />
        <label className="row">
          <input
            type="checkbox"
            checked={draft.project}
            onChange={(e) => update({ project: e.target.checked })}
          />
          Project memo
        </label>
      </div>
      <div
        className="memo-line memo-tools"
        onMouseDown={(e) => e.preventDefault()}
      >
        {tool(
          "Heading",
          <Heading2 />,
          () => chain().toggleHeading({ level: 2 }).run(),
          "heading",
        )}
        {tool("Bold", <Bold />, () => chain().toggleBold().run(), "bold")}
        {tool(
          "Italic",
          <Italic />,
          () => chain().toggleItalic().run(),
          "italic",
        )}
        {tool(
          "Bullet list",
          <List />,
          () => chain().toggleBulletList().run(),
          "bulletList",
        )}
        {tool(
          "Numbered list",
          <ListOrdered />,
          () => chain().toggleOrderedList().run(),
          "orderedList",
        )}
        {tool(
          "Block quote",
          <Quote />,
          () => chain().toggleBlockquote().run(),
          "blockquote",
        )}
        {tool(
          "Table",
          <Table2 />,
          () =>
            editor.isActive("table")
              ? panel("table")
              : chain()
                  .insertTable({ rows: 2, cols: 2, withHeaderRow: true })
                  .run(),
          "table",
        )}
        {tool(
          "Web link",
          <Link2 />,
          () => {
            panel("link");
            search(editor.getAttributes("link").href ?? "");
          },
          "link",
        )}
        {tool("Insert reference", <AtSign />, () => panel("references"))}
        {tool("Insert quotation", <BookOpen />, () => panel("quotes"))}
      </div>
      {picker && (
        <div className="memo-picker">
          <div className="memo-line">
            {picker === "table" ? (
              <>
                <button onClick={() => chain().addRowAfter().run()}>
                  Add row
                </button>
                <button onClick={() => chain().addColumnAfter().run()}>
                  Add column
                </button>
                <button
                  onClick={() => {
                    chain().deleteTable().run();
                    panel();
                  }}
                >
                  Remove table
                </button>
              </>
            ) : (
              <input
                autoFocus
                aria-label="Search or enter link"
                placeholder={
                  picker === "link"
                    ? "https://…"
                    : picker === "quotes"
                      ? "Search saved quotations"
                      : "Search codes, documents and memos"
                }
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    panel();
                    editor.commands.focus();
                  }
                  if (e.key === "Enter" && picker === "link") link();
                }}
              />
            )}
            {picker === "link" && (
              <>
                <button onClick={link}>Apply</button>
                <button
                  onClick={() => {
                    chain().extendMarkRange("link").unsetLink().run();
                    panel();
                  }}
                >
                  Unlink
                </button>
              </>
            )}
            <button
              title="Close picker"
              onClick={() => {
                panel();
                editor.commands.focus();
              }}
            >
              <X />
            </button>
          </div>
          {warning}
          {picker === "references" && (
            <>
              {refs
                .filter((r) => matches(label(p, r)!))
                .map((r, i) => (
                  <button
                    key={i}
                    onClick={() => insert({ type: "reference", attrs: r })}
                  >
                    {label(p, r)} <small>{r.kind}</small>
                  </button>
                ))}
              <button
                onClick={() => {
                  chain().insertContent("@").run();
                  panel();
                }}
              >
                Insert literal @
              </button>
            </>
          )}
          {picker === "quotes" && (
            <>
              {!p.docs.some((d) => d.quotations?.length) && (
                <p>Bookmark a passage first, or select text and choose Memo.</p>
              )}
              {p.docs.flatMap(
                (d, j) =>
                  d.quotations
                    ?.filter((q) =>
                      matches(q.original + " " + d.name + " " + q.collection),
                    )
                    .map((q, i) => (
                      <button
                        key={j + "-" + i}
                        disabled={d.text.slice(q.start, q.end) !== q.original}
                        onClick={() => insert(citation(p, { ...q, j }))}
                      >
                        {q.original}{" "}
                        <small>
                          {d.name} · {q.collection}
                        </small>
                      </button>
                    )) ?? [],
              )}
            </>
          )}
        </div>
      )}
      <EditorContent
        editor={editor}
        className="memo-body"
        onClickCapture={(e) => {
          if ((e.target as Element).closest("a")) e.preventDefault();
        }}
      />
    </>
  );
}
