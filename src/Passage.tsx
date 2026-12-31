import { useLayoutEffect, useRef, useState } from "react";
import {
  NotebookPen,
  Bookmark,
  Plus,
  Quote,
  StickyNote,
  X,
  Search,
} from "lucide-react";
import type { Project, Doc, Span, Mark } from "./model";
import { details, palette } from "./codebook";

export function recent(p: Project) {
  return p.codes
    .map((_, k) => k)
    .filter((k) => details(p, k).lastUsed)
    .sort((a, b) => details(p, b).lastUsed! - details(p, a).lastUsed!);
}
type Root = React.RefObject<HTMLElement | null>;
// All offsets are UTF-16 indices, matching text nodes and the saved project.
function ranges(root: HTMLElement) {
  const nodes = Array.from(root.children);
  function at(offset: number, end = false) {
    let lo = 0,
      hi = nodes.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (
        Number(nodes[mid].getAttribute("data-start")) <=
        offset - (end ? 1 : 0)
      )
        lo = mid;
      else hi = mid;
    }
    const el = nodes[lo];
    return [
      el.firstChild!,
      offset - Number(el.getAttribute("data-start")),
    ] as const;
  }
  return ({ start, end }: Span) => {
    const range = new Range();
    range.setStart(...at(start));
    range.setEnd(...at(end, true));
    return range;
  };
}
type Props = { root: Root; p: Project; d: Doc };
export function Stripes({
  root,
  p,
  d,
  choose,
  active,
}: Props & { choose: (m: Mark) => void; active?: Mark }) {
  const ref = useRef<HTMLDivElement>(null);
  const [bars, set] = useState<
    { m: Mark; top: number; height: number; lane: number }[]
  >([]);
  useLayoutEffect(() => {
    const el = root.current!,
      layer = ref.current!;
    function sync() {
      layer.style.transform = "translateY(" + -el.scrollTop + "px)";
    }
    function measure() {
      const range = ranges(el);
      const origin = el.getBoundingClientRect().top - el.scrollTop;
      const ends: number[] = [];
      const bars = d.marks
        .filter((m) => "code" in m)
        .map((m) => {
          const rect = range(m).getBoundingClientRect();
          return {
            m,
            top: rect.top - origin,
            height: Math.max(8, rect.height),
          };
        })
        .sort((a, b) => a.top - b.top);
      set(
        bars.map((bar) => {
          let lane = ends.findIndex((end) => end + 2 <= bar.top);
          if (lane === -1) lane = ends.length;
          ends[lane] = bar.top + bar.height;
          return { ...bar, lane };
        }),
      );
      sync();
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener("scroll", sync);
    document.fonts.addEventListener("loadingdone", measure);
    measure();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", sync);
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [root, d]);
  // Compress dense stacks to keep the gutter clear of transcript text.
  const pitch = Math.min(
    7,
    32 / bars.reduce((n, bar) => Math.max(n, bar.lane + 1), 1),
  );
  return (
    <div className="stripe-window">
      <div ref={ref}>
        {bars.map(
          ({ m, lane, top, height }, index) =>
            "code" in m && (
              <button
                key={index}
                className="stripe"
                data-current={active === m || undefined}
                style={{
                  top,
                  height,
                  right: 3 + lane * pitch,
                  width: Math.max(1, pitch * 0.75),
                  background: palette[details(p, m.code).color],
                }}
                title={p.codes[m.code] + " · Adjust boundaries"}
                onClick={() => choose(m)}
              />
            ),
        )}
      </div>
    </div>
  );
}
export function Menu({
  root,
  p,
  d,
  sel,
  apply,
  memo,
  bookmark,
  dialog,
  close,
}: Props & {
  sel: Span;
  apply: (k: number) => void;
  memo: () => void;
  bookmark: () => void;
  dialog: (mode: string, text?: string) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [query, search] = useState<string>();
  const last = recent(p);
  const ids =
    query === undefined
      ? last.slice(0, 3)
      : [...new Set([...last, ...p.codes.map((_, k) => k)])].filter((k) =>
          p.codes[k].toLowerCase().includes(query.trim().toLowerCase()),
        );
  useLayoutEffect(() => {
    const el = root.current!,
      box = ref.current!;
    const range = ranges(el)(sel);
    function place() {
      const bounds = el.getBoundingClientRect(),
        r = range.getBoundingClientRect();
      const w = box.offsetWidth,
        h = box.offsetHeight;
      box.style.visibility =
        r.bottom < bounds.top || r.top > bounds.bottom ? "hidden" : "visible";
      const y = r.bottom + 8 + h < bounds.bottom ? r.bottom + 8 : r.top - h - 8;
      box.style.top =
        Math.max(bounds.top + 4, Math.min(bounds.bottom - h - 4, y)) + "px";
      box.style.left =
        Math.max(bounds.left + 5, Math.min(bounds.right - w - 5, r.left)) +
        "px";
    }
    const observer = new ResizeObserver(place);
    observer.observe(box);
    observer.observe(el);
    el.addEventListener("scroll", place);
    place();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", place);
    };
  });
  return (
    <div
      className="floating"
      ref={ref}
      onMouseDown={(e) => {
        if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
      }}
    >
      <div className="quick">
        <button
          title="Find code"
          aria-label="Find code"
          onClick={() => search(query === undefined ? "" : undefined)}
        >
          <Search />
        </button>
        {p.assignment?.allowNew !== false && (
          <>
            <button onClick={() => dialog("New code")}>
              <Plus />
              New code
            </button>
            <button
              onClick={() =>
                dialog("New code", d.text.slice(sel.start, sel.end))
              }
            >
              <Quote />
              In vivo
            </button>
          </>
        )}
        <button onClick={memo}>
          <NotebookPen />
          Memo
        </button>
        <button
          aria-label="Add annotation"
          title="Add annotation"
          onClick={() => dialog("Add annotation")}
        >
          <StickyNote />
        </button>
        <button title="Save quotation" onClick={bookmark}>
          <Bookmark />
        </button>
        <button title="Clear selection" onClick={close}>
          <X />
        </button>
      </div>
      {query !== undefined && (
        <input
          autoFocus
          type="search"
          aria-label="Find code"
          placeholder="Find code"
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && ids.length) apply(ids[0]);
            if (e.key === "Escape") search(undefined);
          }}
        />
      )}
      <div className={query === undefined ? "recents" : "results"}>
        {ids.map((k) => (
          <button key={k} onClick={() => apply(k)} title={p.codes[k]}>
            <i style={{ background: palette[details(p, k).color] }} />
            <span>{p.codes[k]}</span>
            {k === last[0] && <kbd title="Repeat last code">R</kbd>}
          </button>
        ))}
        {query !== undefined && !ids.length && <small>No matching codes</small>}
      </div>
    </div>
  );
}
