import { useWindow } from "./WindowedList";
import { Documents, SheetDialog } from "./Library";
import { hasDraft, useDraft } from "./drafts";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  NotebookPen,
  Bookmark,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  SlidersHorizontal,
  StickyNote,
  Tags,
  Users,
  X,
  ExternalLink,
} from "lucide-react";
import { invoke, Channel } from "@tauri-apps/api/core";
import type { Project } from "./model";
import { details, palette } from "./codebook";
import {
  column,
  hits,
  rows,
  context,
  revise,
  sources,
  type Column,
  type Hit,
  type Align,
  type Edit,
} from "./comparison";
import "./compare.css";
import { Coders } from "./CodingTeam";

type Data = {
  p: Project;
  save: (next: Project) => Promise<void>;
  memo?: (h: Hit) => void;
  bookmark?: (h: Hit) => void;
  source: (h: Hit) => void;
};
type Actions = {
  p: Project;
  edit: (change: Edit) => Promise<void>;
  memo?: (h: Hit) => void;
  bookmark?: (h: Hit) => void;
  source: (h: Hit) => void;
};
function Excerpt({ h, actions }: { h: Hit; actions: Actions }) {
  const { p, edit, source } = actions;
  const [n, expand] = useState(0);
  const [form, set] = useState<"code" | "memo">();
  const [remove, from] = useState("");
  const [add, to] = useState("");
  const [memo, write] = useState("");
  const [error, fail] = useState("");
  const [saving, lock] = useState(false);
  useDraft("comparison", saving || !!(form && (memo.trim() || remove || add)));
  const doc = p.docs[h.j];
  const [before, after] = context(doc, h, n);
  function close() {
    set(undefined);
    from("");
    to("");
    write("");
    fail("");
  }
  async function submit() {
    lock(true);
    try {
      await edit(
        form === "memo"
          ? { hit: h, memo }
          : {
              hit: h,
              add: add === "" ? undefined : Number(add),
              remove: remove === "" ? undefined : Number(remove),
            },
      );
      close();
    } catch (e) {
      fail(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <div className="excerpt-card">
      <button
        className="source-link"
        onClick={() => source(h)}
        title="Open in transcript"
      >
        <span>
          {doc.name} · ¶ {h.paragraph}
        </span>
        <ArrowUpRight />
      </button>
      <blockquote>
        {before && <span>{before}</span>}
        {h.text}
        {after && <span>{after}</span>}
      </blockquote>
      <div className="co-labels">
        {h.codes.map((k) => (
          <span key={k}>
            <i style={{ background: palette[details(p, k).color] }} />
            {p.codes[k]}
          </span>
        ))}
      </div>
      {h.notes.map((note, j) => (
        <div className="compare-note" key={j}>
          <StickyNote />
          {note}
        </div>
      ))}
      <div className="card-actions">
        <select
          aria-label="Surrounding paragraphs"
          value={n}
          onChange={(e) => expand(Number(e.target.value))}
        >
          {[0, 1, 3, 5].map((x) => (
            <option key={x} value={x}>
              {x ? "± " + x + " ¶" : "Context"}
            </option>
          ))}
        </select>
        <button onClick={() => set("code")}>
          <Tags />
          Recode
        </button>
        {actions.memo && (
          <button title="Memo" onClick={() => actions.memo!(h)}>
            <NotebookPen />
          </button>
        )}
        <button
          aria-label="Add annotation"
          title="Add annotation"
          onClick={() => set("memo")}
        >
          <StickyNote />
        </button>
        {actions.bookmark && (
          <button title="Save quotation" onClick={() => actions.bookmark!(h)}>
            <Bookmark />
          </button>
        )}
      </div>
      {form && (
        <div className="inline-edit">
          {form === "memo" ? (
            <textarea
              aria-label="Passage annotation"
              autoFocus
              placeholder="Write an annotation"
              value={memo}
              onChange={(e) => write(e.target.value)}
            />
          ) : (
            <>
              <select
                aria-label="Existing assignment"
                value={remove}
                onChange={(e) => from(e.target.value)}
              >
                <option value="">Keep existing codes</option>
                {h.codes.map((k) => (
                  <option key={k} value={k}>
                    Remove {p.codes[k]}
                  </option>
                ))}
              </select>
              <select
                aria-label="Assign code"
                value={add}
                onChange={(e) => to(e.target.value)}
              >
                <option value="">Choose a code to add</option>
                {p.codes.map(
                  (name, k) =>
                    !h.codes.includes(k) && (
                      <option key={k} value={k}>
                        {name}
                      </option>
                    ),
                )}
              </select>
              {remove !== "" && (
                <small>
                  Do you really want to remove “{p.codes[Number(remove)]}” from
                  this passage?
                </small>
              )}
            </>
          )}
          {error && <small>{error}</small>}
          <div className="row">
            <button disabled={saving} onClick={close}>
              Cancel
            </button>
            <button
              disabled={
                saving || (form === "memo" ? !memo.trim() : !remove && !add)
              }
              className="primary"
              onClick={submit}
            >
              {form === "memo"
                ? "Save annotation"
                : remove && !add
                  ? "Remove code"
                  : "Apply"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
function Cell({
  list,
  actions,
  aligned,
}: {
  list: Hit[];
  actions: Actions;
  aligned: boolean;
}) {
  const [all, show] = useState(false);
  const visible = aligned && !all ? list.slice(0, 1) : list;
  const page = useWindow(visible.length, "excerpts", String(all), 40);
  return (
    <div className="evidence">
      {!list.length && (
        <small className="no-match">
          {aligned ? "No match" : "No matching passages"}
        </small>
      )}
      {page.controls}
      {visible.slice(page.start, page.end).map((h) => (
        <Excerpt
          key={[h.j, h.start, h.end, h.text].join("-")}
          h={h}
          actions={actions}
        />
      ))}
      {aligned && list.length > 1 && (
        <button className="more" onClick={() => show(!all)}>
          {all ? "Show first passage" : "Show all " + list.length + " passages"}
        </button>
      )}
    </div>
  );
}
type Controls = {
  update: (c: Column) => void;
  move?: (by: number) => void;
  remove?: () => void;
  detach?: () => void;
  first?: boolean;
  last?: boolean;
};
function ColumnHead({
  p,
  c,
  total,
  controls,
}: {
  p: Project;
  c: Column;
  total: number;
  controls: Controls;
}) {
  const [filters, show] = useState(
    !!(c.query || c.source || c.scope !== "Direct"),
  );
  const { update, move, remove, detach, first, last } = controls;
  const k = p.codes.findIndex((x) => x === c.code);
  const choices = sources(p);
  const start = useRef(0);
  const resize = (width: number) =>
    update({ ...c, width: Math.max(300, width) });
  return (
    <div className="column-head">
      <div className="column-title">
        <i
          style={{
            background:
              k === -1 ? "var(--muted)" : palette[details(p, k).color],
          }}
        />
        <select
          aria-label="Compare code"
          value={c.code ?? ""}
          onChange={(e) =>
            update({ ...c, code: e.target.value || null, scope: "Direct" })
          }
        >
          <option value="">All codes</option>
          {k === -1 && c.code && (
            <option disabled value={c.code}>
              Unavailable · {c.code}
            </option>
          )}
          {p.codes.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <button
          aria-pressed={filters}
          title="Column filters"
          onClick={() => show(!filters)}
        >
          <SlidersHorizontal />
        </button>
        {detach && (
          <button title="Detach column" onClick={detach}>
            <ExternalLink />
          </button>
        )}
        {remove && (
          <button title="Remove column" onClick={remove}>
            <X />
          </button>
        )}
      </div>
      <div className="column-info">
        <small>
          {total} {total === 1 ? "passage" : "passages"}
        </small>
        {(c.query || c.source || c.scope !== "Direct") && (
          <button
            title="Clear filters"
            onClick={() =>
              update({ ...c, query: "", scope: "Direct", source: "" })
            }
          >
            Filtered <X />
          </button>
        )}
        <div className="space" />
        {move && (
          <>
            <button
              title="Move column left"
              disabled={first}
              onClick={() => move(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              title="Move column right"
              disabled={last}
              onClick={() => move(1)}
            >
              <ChevronRight />
            </button>
          </>
        )}
      </div>
      {filters && (
        <div className="compare-filters">
          <input
            type="search"
            aria-label="Filter passages"
            placeholder="Find in passages"
            value={c.query}
            onChange={(e) => update({ ...c, query: e.target.value })}
          />
          <select
            aria-label="Filter source"
            value={c.source}
            onChange={(e) => update({ ...c, source: e.target.value })}
          >
            <option value="">All documents</option>
            {c.source && !choices.has(c.source) && (
              <option disabled value={c.source}>
                Unavailable · {c.source}
              </option>
            )}
            {[...choices].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {c.code && (
            <select
              aria-label="Code scope"
              value={c.scope}
              onChange={(e) =>
                update({ ...c, scope: e.target.value as Column["scope"] })
              }
            >
              <option value="Direct">This code only</option>
              <option value="Subcodes">Subcodes only</option>
              <option value="Both">This code and subcodes</option>
            </select>
          )}
        </div>
      )}
      {move && (
        <div
          role="separator"
          aria-label="Resize column"
          aria-orientation="vertical"
          tabIndex={0}
          className="column-grip"
          onPointerDown={(e) => {
            e.preventDefault();
            start.current =
              e.currentTarget.parentElement!.offsetWidth - e.clientX;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              resize(start.current + e.clientX);
          }}
          onDoubleClick={() => update({ ...c, width: undefined })}
          onKeyDown={(e) => {
            if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
              e.preventDefault();
              resize(
                e.currentTarget.parentElement!.offsetWidth +
                  (e.key === "ArrowRight" ? 24 : -24),
              );
            }
          }}
        />
      )}
    </div>
  );
}
type Request =
  | { type: "ready" | "closed" }
  | { type: "edit"; change: Edit; revision: number }
  | { type: "source"; hit: Hit; revision: number }
  | { type: "config"; column: Column };
type Snapshot = { type: "state"; p: Project; column: Column; revision: number };
type Response =
  | Snapshot
  | { type: "close" | "requestClose" }
  | { type: "done"; error?: string };
function send(label: string, message: Response | Request) {
  return invoke<void>("relay", { label, message });
}
type Link = { label: string; id: number; ready: boolean };
export function Compare({
  byCoder,
  showCoders,
  reveal,
  p,
  save,
  source,
  memo,
  bookmark,
  blocked,
}: {
  byCoder?: string;
  showCoders: (id?: string) => void;
  reveal: (h: import("./memos").Passage) => void;
  blocked: boolean;
} & Data) {
  const [align, group] = useState<Align>("Independent");
  const [docs, configure] = useState(false);
  const [error, fail] = useState("");
  const [columns, set] = useState(() => [
    column(0, p.codes[0] ?? null),
    column(1, p.codes[1] ?? null),
  ]);
  const sequence = useRef(2);
  const board = useRef<HTMLDivElement>(null);
  const [links, link] = useState<Link[]>([]);
  const live = useRef(true);
  const version = useRef(0);
  const previous = useRef(p);
  const locked = useRef(false);
  async function commit(next: Project) {
    if (locked.current || blocked)
      throw Error("Finish the current edit in Ote first.");
    locked.current = true;
    try {
      await save(next);
    } finally {
      locked.current = false;
    }
  }
  const actions: Actions = {
    p,
    source,
    memo,
    bookmark,
    edit: (change) => commit(revise(p, change)),
  };
  function update(c: Column) {
    set((old) => old.map((x) => (x.id === c.id ? c : x)));
  }
  const receive = useRef<(entry: Link, r: Request) => void>(() => {});
  useLayoutEffect(() => {
    if (previous.current !== p) {
      const old = previous.current;
      previous.current = p;
      version.current++;
      if (
        old.codes.length === p.codes.length &&
        old.codes.some((name, k) => p.codes[k] !== name)
      ) {
        set((list) =>
          list.map((c) => {
            const k = old.codes.findIndex((x) => x === c.code);
            return k < 0 ? c : { ...c, code: p.codes[k] };
          }),
        );
      }
    }
    receive.current = async (entry, r) => {
      const { id, label } = entry;
      if (r.type === "closed") {
        link((old) => old.filter((x) => x.id !== id));
        return;
      }
      if (!live.current) {
        void send(label, { type: "close" }).catch(() => {});
        return;
      }
      if (r.type === "ready") {
        link((old) =>
          old.map((x) => (x.id === id ? { ...x, ready: true } : x)),
        );
        return;
      }
      if (r.type === "config") {
        update({ ...r.column, id });
        return;
      }
      if (r.type !== "edit" && r.type !== "source") return;
      let error: string | undefined;
      try {
        if (r.revision !== version.current)
          throw Error("The project changed. Check this excerpt and retry.");
        if (blocked || docs || document.querySelector("dialog[open]"))
          throw Error("Finish the open edit in Ote first.");
        if (r.type === "source") source(r.hit);
        else await actions.edit(r.change);
      } catch (e) {
        error = String(e);
      }
      void send(label, { type: "done", error }).catch(() => {});
    };
  });
  const attached = useRef(links);
  useLayoutEffect(() => {
    attached.current = links;
    for (const entry of links) {
      const c = columns.find((x) => x.id === entry.id);
      if (entry.ready && c)
        void send(entry.label, {
          type: "state",
          column: c,
          p,
          revision: version.current,
        }).catch((e) => {
          if (live.current) fail(String(e));
        });
    }
  }, [links, columns, p]);
  useLayoutEffect(
    () => () => {
      live.current = false;
      for (const entry of attached.current)
        if (entry.ready)
          void send(entry.label, { type: "close" }).catch(() => {});
    },
    [],
  );
  async function detach(c: Column) {
    const entry = {
      label: "compare-" + crypto.randomUUID(),
      id: c.id,
      ready: false,
    };
    link((old) => [...old, entry]);
    try {
      const sink = new Channel<Request>((r) => receive.current(entry, r));
      await invoke("detach", { label: entry.label, sink });
    } catch (e) {
      link((old) => old.filter((x) => x.id !== c.id));
      fail(String(e));
    }
  }
  const shown = columns.filter((c) => !links.some((l) => l.id === c.id));
  const lists = shown.map((c) => hits(p, c));
  const aligned = align !== "Independent";
  const grouped = aligned ? rows(p, align) : [];
  const page = useWindow(grouped.length, "comparison rows", align, 30);
  const widths = shown
    .map((c) => (c.width ? c.width + "px" : "minmax(300px,1fr)"))
    .join(" ");
  function add() {
    const code =
      p.codes.find((n) => !columns.some((c) => c.code === n)) ?? null;
    set([...columns, column(sequence.current++, code)]);
    requestAnimationFrame(() => {
      if (board.current) board.current.scrollLeft = board.current.scrollWidth;
    });
  }
  function controls(c: Column, k: number): Controls {
    return {
      update,
      detach: () => detach(c),
      remove: () => set(columns.filter((x) => x !== c)),
      first: k === 0,
      last: k === shown.length - 1,
      move(by) {
        const next = columns.slice(),
          i = next.indexOf(c),
          j = next.indexOf(shown[k + by]);
        [next[i], next[j]] = [next[j], next[i]];
        set(next);
      },
    };
  }
  const headers = shown.map((c, k) => (
    <ColumnHead
      key={c.id}
      c={c}
      p={p}
      total={lists[k].length}
      controls={controls(c, k)}
    />
  ));
  const selector = p.team && (
    <select
      aria-label="Compare by"
      value={byCoder ? "Coders" : "Codes"}
      onChange={(e) =>
        showCoders(
          e.target.value === "Coders"
            ? p.team?.returns.at(-1)?.coder.id
            : undefined,
        )
      }
    >
      <option>Codes</option>
      <option>Coders</option>
    </select>
  );
  if (byCoder && p.team)
    return (
      <Coders
        key={byCoder + "-" + p.team.returns.length}
        initial={byCoder}
        save={commit}
        p={p}
        selector={selector}
        source={reveal}
      />
    );
  return (
    <section className="comparison">
      <div className="compare-bar">
        {selector}
        <small>Align</small>
        <select
          aria-label="Align by"
          value={align}
          onChange={(e) => group(e.target.value as Align)}
        >
          <option>Independent</option>
          <option value="Document">By document</option>
          <option value="Participant">By participant</option>
        </select>
        {page.controls}
        <div className="space" />
        {links.length > 0 && <small>{links.length} detached</small>}
        <button onClick={() => configure(true)} disabled={!p.docs.length}>
          <Users />
          Documents
        </button>
        <button onClick={add}>
          <Plus />
          Add column
        </button>
      </div>
      {error && (
        <div role="alert">
          {error}
          <button onClick={() => fail("")}>
            <X />
          </button>
        </div>
      )}
      {!p.docs.length || !p.codes.length ? (
        <div className="blank">
          Import an interview and code a passage in Code to begin comparing.
        </div>
      ) : !shown.length ? (
        <div className="blank">
          Add a column or return a detached window to compare passages here.
        </div>
      ) : (
        <div
          ref={board}
          className={"board " + (aligned ? "aligned" : "independent")}
          style={{ gridTemplateColumns: (aligned ? "155px " : "") + widths }}
        >
          {!aligned ? (
            shown.map((c, k) => (
              <section className="compare-column" key={c.id}>
                {headers[k]}
                <Cell list={lists[k]} actions={actions} aligned={false} />
              </section>
            ))
          ) : (
            <>
              <div className="axis">{align}</div>
              {headers}
              {grouped.slice(page.start, page.end).map((row) => (
                <Row
                  key={row.docs.join("-")}
                  name={row.name}
                  docs={row.docs}
                  lists={lists}
                  shown={shown}
                  actions={actions}
                />
              ))}
            </>
          )}
        </div>
      )}
      {docs && <Documents p={p} save={commit} close={() => configure(false)} />}
    </section>
  );
}
function Row({
  name,
  docs,
  lists,
  shown,
  actions,
}: {
  name: string;
  docs: number[];
  lists: Hit[][];
  shown: Column[];
  actions: Actions;
}) {
  return (
    <>
      <div className="row-name">
        {name}
        {docs.length > 1 && <small>{docs.length} documents</small>}
      </div>
      {shown.map((c, k) => (
        <Cell
          key={c.id}
          list={lists[k].filter((h) => docs.includes(h.j))}
          actions={actions}
          aligned
        />
      ))}
    </>
  );
}
export function Detached({ label }: { label: string }) {
  const [snapshot, load] = useState<Snapshot>();
  const [closing, askClose] = useState(false);
  const [error, fail] = useState("");
  const pending = useRef<
    { resolve: () => void; reject: (e: string) => void } | undefined
  >(undefined);
  function close(discard = false) {
    if (pending.current) return;
    if (!discard && hasDraft("comparison")) {
      askClose(true);
      return;
    }
    void invoke("comparison_window", { action: "close" }).catch((e) =>
      fail(String(e)),
    );
  }
  useLayoutEffect(() => {
    const sink = new Channel<Response>((r) => {
      if (r.type === "state") load(r);
      else if (r.type === "close" || r.type === "requestClose") close();
      else if (r.type === "done") {
        if (r.error) pending.current?.reject(r.error);
        else pending.current?.resolve();
        pending.current = undefined;
      }
    });
    invoke("join_comparison", { sink }).catch((e) => fail(String(e)));
  }, [label]);
  function request(message: Request) {
    return new Promise<void>((resolve, reject) => {
      if (pending.current) return reject("Wait for the previous change.");
      pending.current = { resolve, reject };
      send(label, message).catch((e) => {
        pending.current = undefined;
        reject(e);
      });
    });
  }
  if (!snapshot) return <main>{error || "Opening comparison…"}</main>;
  const { p, column: c, revision } = snapshot;
  const list = hits(p, c);
  return (
    <section className="comparison detached">
      {closing && (
        <SheetDialog close={() => askClose(false)}>
          <div className="exchange">
            <h2>Save changes first?</h2>
            <p>
              Return to the passage to finish your changes before closing this
              column.
            </p>
            <div className="exchange-row">
              <button onClick={() => askClose(false)}>Keep editing</button>
              <button onClick={() => close(true)}>Discard &amp; close</button>
            </div>
          </div>
        </SheetDialog>
      )}
      <div className="compare-bar">
        <strong>Ote · Compare</strong>
        <div className="space" />
        <button onClick={() => close()}>Return to main window</button>
      </div>
      {error && (
        <div role="alert">
          {error}
          <button onClick={() => fail("")}>
            <X />
          </button>
        </div>
      )}
      <ColumnHead
        p={p}
        c={c}
        total={list.length}
        controls={{
          update: (column) => {
            load({ ...snapshot, column });
            void send(label, { type: "config", column }).catch((e) =>
              fail(String(e)),
            );
          },
        }}
      />
      <Cell
        list={list}
        aligned={false}
        actions={{
          p,
          edit: (change) => request({ type: "edit", change, revision }),
          source: (hit) => {
            request({ type: "source", hit, revision })
              .then(() => invoke("comparison_window", { action: "source" }))
              .catch((e) => fail(String(e)));
          },
        }}
      />
    </section>
  );
}
