import { csv, csvNotice } from "./reportData";
import { useWindow } from "./WindowedList";
import { office } from "./office";
import { Figure } from "./Figure";
import SearchWorker from "./search.worker?worker&inline";
import { QueryEditor } from "./QueryEditor";
import { useDraft } from "./drafts";
import { evaluate, type Query } from "./queries";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";

import { SheetDialog } from "./Library";
import { details, palette } from "./codebook";
import { sources } from "./comparison";
import type { Project } from "./model";
import {
  analyse,
  assign,
  corpus,
  matrix,
  pairs,
  paragraph,
  words,
  type Evidence,
  type Location,
  type Measure,
  type Rule,
  type SearchOptions,
  type Source,
} from "./analysis";
import "./analyse.css";

type Props = {
  p: Project;
  source: (hit: Location) => void;
  save: (next: Project) => Promise<void>;
};
type Table = (string | number)[][];
const tabs = [
  "Overview",
  "Documents",
  "Co-occurrence",
  "Queries",
  "Words",
  "Search",
] as const;
const format = (value: number) => Number(value.toFixed(2));
const pct = (value: number) =>
  value > 0 && value < 0.01 ? "<0.01%" : format(value) + "%";
function Export({
  rows,
  title,
  scope,
}: {
  rows: Table;
  title: string;
  scope: string;
}) {
  const [preview, show] = useState(false);
  const [status, set] = useState("");
  const [saving, lock] = useState(false);
  async function write(excel = false) {
    lock(true);
    try {
      const data = csv(
        rows.map((row, i) => [
          ...row,
          ...(i === 0 ? ["Analysis", "Scope"] : [title, scope]),
        ]),
      );
      if (
        excel
          ? await invoke("export_report", {
              format: "xlsx",
              data: Array.from(
                office(
                  rows.map((r, i) => [
                    ...r.map(String),
                    ...(i === 0 ? ["Analysis", "Scope"] : [title, scope]),
                  ]),
                  "xlsx",
                ),
              ),
            })
          : await invoke<boolean>("export_csv", { data })
      ) {
        show(false);
        set("Saved");
      }
    } catch (e) {
      set(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <button
        disabled={rows.length < 2}
        onClick={() => {
          set("");
          show(true);
        }}
        title="Export CSV"
      >
        <Download />
        Export
      </button>
      {preview && (
        <SheetDialog close={() => show(false)}>
          <div className="export-preview">
            <h2>{title}</h2>
            <small>
              {scope} · {rows.length - 1} rows · Preview of the first five
            </small>
            <div>
              <table>
                <tbody>
                  {rows.slice(0, 6).map((r, i) => (
                    <tr key={i}>
                      {r.map((v, k) => (
                        <td key={k}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <small>
              Check names, identifiers and quotations before sharing. Save to a
              new file. {csvNotice}
            </small>
            {status && <div>{status}</div>}
            <div className="row">
              <div className="space" />
              <button onClick={() => show(false)}>Cancel</button>
              <button disabled={saving} onClick={() => write(true)}>
                Save XLSX
              </button>
              <button
                className="primary"
                disabled={saving}
                onClick={() => write()}
              >
                Save CSV
              </button>
            </div>
          </div>
        </SheetDialog>
      )}
    </>
  );
}
function Page({
  page,
  count,
  set,
}: {
  page: number;
  count: number;
  set: (n: number) => void;
}) {
  if (count <= 100) return null;
  return (
    <div className="row">
      <button
        title="Previous 100"
        disabled={!page}
        onClick={() => set(page - 1)}
      >
        <ChevronLeft />
      </button>
      <small>
        {page * 100 + 1}–{Math.min(count, (page + 1) * 100)} of {count}
      </small>
      <button
        title="Next 100"
        disabled={(page + 1) * 100 >= count}
        onClick={() => set(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
function Passage({
  p,
  hit,
  source,
  label,
}: {
  p: Project;
  hit: Location;
  source: Props["source"];
  label?: string;
}) {
  const d = p.docs[hit.j],
    { start, end } = hit;
  return (
    <button className="result-link" onClick={() => source(hit)}>
      <small>
        {label && label + " · "}
        {d.name} · ¶ {paragraph(d, start)}
        <ArrowUpRight />
      </small>
      <span>
        {start > 50 ? "…" : ""}
        {d.text.slice(Math.max(0, start - 50), start)}
        <mark>{d.text.slice(start, end)}</mark>
        {d.text.slice(end, end + 50)}
        {end + 50 < d.text.length ? "…" : ""}
      </span>
    </button>
  );
}
type Selection = { title: string; hits: Evidence[]; pair?: [number, number] };
function Inspector({
  p,
  source,
  selection,
  close,
  more,
}: {
  p: Project;
  source: Props["source"];
  selection: Selection;
  close: () => void;
  more: (
    a: number,
    b: number,
    page: number,
  ) => { hits: Evidence[]; count: number };
}) {
  const [page, set] = useState(0);
  const { title, hits, pair } = selection;
  const result = pair
    ? more(pair[0], pair[1], page)
    : { count: hits.length, hits: hits.slice(page * 100, page * 100 + 100) };
  return (
    <section className="inspector">
      <div className="row">
        <b>{title}</b>
        <div className="space" />
        <button title="Close evidence" onClick={close}>
          <X />
        </button>
      </div>
      <small>
        {result.count}{" "}
        {pair
          ? result.count === 1
            ? "passage pair"
            : "passage pairs"
          : result.count === 1
            ? "match"
            : "matches"}
      </small>
      <Page page={page} count={result.count} set={set} />
      <div key={page} className="proof-list">
        {result.hits.map((h, n) => (
          <div className="proof" key={n}>
            <Passage
              p={p}
              source={source}
              hit={h}
              label={pair && p.codes[pair[0]]}
            />
            {h.other && (
              <Passage
                p={p}
                source={source}
                hit={h.other}
                label={pair && p.codes[pair[1]]}
              />
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
export function SearchView({
  p,
  docs,
  source,
  save,
  scope,
}: { docs: Source[]; scope: string } & Props) {
  const [options, change] = useState<SearchOptions>({
    term: "",
    regex: false,
    sensitive: false,
    whole: false,
  });
  const [hits, results] = useState<Location[]>([]);
  const [error, fail] = useState("");
  const [progress, wait] = useState(false);
  const [chosen, select] = useState(new Set<number>());
  const [name, code] = useState("");
  const [review, confirm] = useState(false);
  const [page, set] = useState(0);
  const [ran, finish] = useState(false);
  const worker = useRef<Worker | null>(null);
  const timeout = useRef<number>(0);
  function stop() {
    worker.current?.terminate();
    worker.current = null;
    window.clearTimeout(timeout.current);
  }
  useEffect(() => () => stop(), []);
  function update(next: SearchOptions) {
    stop();
    change(next);
    select(new Set());
    results([]);
    finish(false);
    wait(false);
    set(0);
    fail("");
  }
  function run() {
    update(options);
    wait(true);
    const w = new SearchWorker();
    worker.current = w;
    function done(message: string, list: Location[] = []) {
      if (worker.current !== w) return;
      stop();
      wait(false);
      fail(message);
      results(list);
      finish(!message);
    }
    w.onerror = () => done("Search could not run. Try a simpler expression.");
    w.onmessage = ({ data }) => done(data.error || "", data.hits);
    timeout.current = window.setTimeout(
      () =>
        done(
          "Search took too long. Narrow the scope or simplify the expression.",
        ),
      6000,
    );
    w.postMessage({
      docs: docs.map(({ doc, j }) => ({ text: doc.text, j })),
      options,
    });
  }
  const selected = hits.filter((_, k) => chosen.has(k));
  const pending = review && name.trim() ? assign(p, name, selected) : undefined;
  const rows: Table = useMemo(
    () => [
      ["Document", "Paragraph", "Match"],
      ...hits.map((h) => {
        const d = p.docs[h.j];
        return [d.name, paragraph(d, h.start), d.text.slice(h.start, h.end)];
      }),
    ],
    [p, hits],
  );
  return (
    <section className="find-view">
      <div className="find-settings">
        <input
          type="search"
          value={options.term}
          aria-label="Find text"
          placeholder="Find text or an exact phrase"
          onChange={(e) => update({ ...options, term: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" && options.term) run();
          }}
        />
        {(["whole", "sensitive", "regex"] as const).map((key, i) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={options[key]}
              onChange={(e) => update({ ...options, [key]: e.target.checked })}
            />
            {["Whole word", "Match case", "Regex"][i]}
          </label>
        ))}
        <button
          disabled={!options.term || progress}
          className="primary"
          onClick={run}
        >
          <Search />
          Find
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
      {(progress || ran) && (
        <div className="metrics-toolbar">
          <b>{progress ? "Searching…" : hits.length + " matches"}</b>
          {hits.length > 0 && (
            <>
              <button
                onClick={() =>
                  select(
                    chosen.size === hits.length
                      ? new Set()
                      : new Set(hits.keys()),
                  )
                }
              >
                {chosen.size === hits.length ? "Clear all" : "Select all"}
              </button>
              <div className="space" />
              <Page count={hits.length} page={page} set={set} />
              <button disabled={!chosen.size} onClick={() => confirm(true)}>
                Code selected ({chosen.size})
              </button>
              <Export
                title={"Matches · " + options.term}
                scope={scope}
                rows={rows}
              />
            </>
          )}
        </div>
      )}
      <div className="find-results" key={page}>
        {hits.slice(page * 100, page * 100 + 100).map((hit, k) => {
          const n = page * 100 + k;
          return (
            <div key={n} className="proof row">
              <input
                aria-label={"Select match " + (n + 1)}
                type="checkbox"
                checked={chosen.has(n)}
                onChange={(e) => {
                  const next = new Set(chosen);
                  if (e.target.checked) next.add(n);
                  else next.delete(n);
                  select(next);
                }}
              />
              <Passage p={p} hit={hit} source={source} />
            </div>
          );
        })}
      </div>
      {review && (
        <SheetDialog close={() => confirm(false)}>
          <div className="export-preview">
            <h2>Review {selected.length} matches</h2>
            <input
              aria-label="Code name"
              list="available-codes"
              placeholder="Choose or enter a code name"
              value={name}
              onChange={(e) => code(e.target.value)}
            />
            <datalist id="available-codes">
              {p.codes.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            <div>
              {selected.map((h, i) => (
                <div key={i} className="proof">
                  <small>
                    {p.docs[h.j].name} · ¶ {paragraph(p.docs[h.j], h.start)}
                  </small>
                  {p.docs[h.j].text.slice(h.start, h.end)}
                </div>
              ))}
            </div>
            {pending && (
              <small>
                {pending.added} new assignments ·{" "}
                {selected.length - pending.added} already coded
              </small>
            )}
            <div className="row">
              <div className="space" />
              <button onClick={() => confirm(false)}>Cancel</button>
              <button
                className="primary"
                disabled={!pending?.added}
                onClick={async () => {
                  if (!pending) return;
                  try {
                    await save(pending.next);
                    confirm(false);
                    select(new Set());
                  } catch (e) {
                    confirm(false);
                    fail(String(e));
                  }
                }}
              >
                Apply code
              </button>
            </div>
          </div>
        </SheetDialog>
      )}
    </section>
  );
}
export function Analyse({
  p,
  source,
  save,
  active,
}: Props & { active: boolean }) {
  const [tab, go] = useState<(typeof tabs)[number]>("Overview");
  const [query, configure] = useState<Query>(() => ({
    name: "",
    code: p.codes[0] ?? "",
    combine: "All",
    scope: "",
    conditions: [],
  }));
  const [filter, scope] = useState("");
  const savedQuery = p.queries?.find((item) => item.name === query.name);
  useDraft(
    "query",
    savedQuery
      ? JSON.stringify(query) !== JSON.stringify(savedQuery)
      : query.conditions.length > 0,
  );
  useEffect(() => {
    const reveal = () => go("Queries");
    window.addEventListener("ote-review-query", reveal);
    return () => window.removeEventListener("ote-review-query", reveal);
  }, []);
  const [metric, measure] = useState<Measure>("Passages");
  const [rule, match] = useState<Rule>("Overlap");
  const [distance, gap] = useState(20);
  const [heat, tint] = useState(true);
  const [selection, inspect] = useState<Selection>();
  const [page, set] = useState(0);
  const [stops, write] = useState<string>();
  const [error, fail] = useState("");
  const [wordFilter, narrow] = useState("");
  const options = useMemo(() => sources(p), [p]);
  const docs = useMemo(() => corpus(p, filter), [p, filter]);
  const data = useMemo(() => analyse(p, docs), [p, docs]);
  const found = useMemo(
    () => (tab === "Queries" ? evaluate(p, data, query) : []),
    [p, data, query, tab],
  );
  const frequencies = useMemo(
    () =>
      tab === "Words"
        ? words(docs, p.stopwords || "").filter((x) =>
            x.word.includes(wordFilter.toLowerCase()),
          )
        : [],
    [tab, docs, p.stopwords, wordFilter],
  );
  const counts = useMemo(
    () => (tab === "Co-occurrence" ? matrix(data, rule, distance) : []),
    [tab, data, rule, distance],
  );
  // Discard old positional hits before a changed document can render or be coded.
  const [snapshot, snapshotChanged] = useState({ p, docs, generation: 0 });
  if (snapshot.p !== p || snapshot.docs !== docs) {
    const changed =
      docs.length !== snapshot.docs.length ||
      docs.some(({ j, doc }, k) => {
        const before = snapshot.docs[k];
        return (
          before.j !== j ||
          before.doc.id !== doc.id ||
          before.doc.text !== doc.text
        );
      });
    snapshotChanged({
      p,
      docs,
      generation: snapshot.generation + Number(changed),
    });
    inspect(undefined);
    set(0);
    if (snapshot.p !== p && query.name) {
      const updated = p.queries?.find((x) => x.name === query.name);
      const before = snapshot.p.queries?.find((x) => x.name === query.name);
      if (updated && before && JSON.stringify(query) === JSON.stringify(before))
        configure(updated);
    }
  }
  const selected = p === snapshot.p ? selection : undefined;
  const label = filter
    ? options.get(filter) || "Unavailable filter"
    : "All documents";
  const summary = docs.length + " of " + p.docs.length + " documents";
  const scopeText = label + " · " + summary;
  const more = (a: number, b: number, page: number) =>
    pairs(data, a, b, rule, distance, true, page * 100);
  function switchTo(t: (typeof tabs)[number]) {
    go(t);
    inspect(undefined);
    set(0);
  }
  function code(k: number) {
    return (
      <span className="code-key">
        <i style={{ background: palette[details(p, k).color] }} />
        {p.codes[k]}
      </span>
    );
  }
  const color = (k: number) => palette[details(p, k).color];
  const pairTab = tab === "Co-occurrence";
  const columns = useWindow(
    pairTab ? p.codes.length : docs.length,
    "matrix columns",
    tab + filter,
    40,
  );
  const title = pairTab
    ? rule === "Within distance"
      ? distance + " characters apart or closer"
      : rule
    : metric;
  const measureText: Record<Measure, string> = {
    Passages: "Distinct passages assigned directly to each code.",
    "Share of assignments":
      "Assignments for this code ÷ all assignments in that document.",
    Presence: "1 if the document contains the code, otherwise 0.",
    "Text coverage":
      "Share of document characters coded. Overlapping ranges count once.",
  };
  let table: Table = [],
    content: ReactNode,
    controls: ReactNode,
    help = "",
    fileTitle: string = tab;
  if (tab === "Queries") {
    table = [
      ["Document", "Paragraph", "Code", "Passage"],
      ...found.map((h) => {
        const d = p.docs[h.j];
        return [
          d.name,
          paragraph(d, h.start),
          query.code,
          d.text.slice(h.start, h.end),
        ];
      }),
    ];
    controls = (
      <b>
        {found.length} {found.length === 1 ? "passage" : "passages"} ·{" "}
        {new Set(found.map((h) => h.j)).size} of {docs.length} documents
      </b>
    );
    fileTitle = "Query · " + query.code;
    content = (
      <>
        {found.slice(page * 100, page * 100 + 100).map((hit, k) => (
          <div className="proof" key={k}>
            <Passage source={source} p={p} hit={hit} />
          </div>
        ))}
      </>
    );
    help =
      "Each starting passage is counted once, even when several conditions match.";
  } else if (tab === "Overview" || tab === "Words") {
    const vocab = tab === "Words";
    const rows = vocab
      ? frequencies.map((x) => ({
          name: x.word,
          hits: x.hits,
          docs: x.docs,
          coverage: 0,
          chars: 0,
          k: -1,
        }))
      : data.rows;
    const max = rows.reduce((n, r) => Math.max(n, r.hits.length), 1);
    const countLabel = vocab ? "Occurrences" : "Passages";
    table = [
      [
        vocab ? "Word" : "Code",
        countLabel,
        "Documents",
        "Documents in scope",
        ...(vocab
          ? []
          : ["Characters covered", "Characters in scope", "Text coverage (%)"]),
      ],
      ...rows.map((r) => [
        r.name,
        r.hits.length,
        r.docs,
        docs.length,
        ...(vocab ? [] : [r.chars, data.length, format(r.coverage)]),
      ]),
    ];
    help = vocab
      ? "Word counts ignore case and excluded words."
      : "Direct assignments only. Coverage uses all " +
        data.length.toLocaleString() +
        " characters in scope, counting overlaps once per code.";
    if (vocab)
      controls = (
        <>
          <input
            type="search"
            aria-label="Filter words"
            placeholder="Filter words"
            value={wordFilter}
            onChange={(e) => {
              narrow(e.target.value);
              set(0);
              inspect(undefined);
            }}
          />
          <button onClick={() => write(p.stopwords || "")}>Stopwords</button>
        </>
      );
    content = (
      <table className="overview-table">
        <thead>
          <tr>
            <th>{vocab ? "Word" : "Code"}</th>
            <th>{countLabel}</th>
            <th>Documents</th>
            {!vocab && <th>Text coverage</th>}
          </tr>
        </thead>
        <tbody>
          {rows.slice(page * 100, page * 100 + 100).map((r) => {
            const select = () => inspect({ title: r.name, hits: r.hits });
            return (
              <tr key={r.name}>
                <th>
                  <button onClick={select}>{vocab ? r.name : code(r.k)}</button>
                </th>
                <td>
                  <button
                    className="frequency"
                    onClick={select}
                    aria-label={
                      r.name +
                      " · " +
                      r.hits.length +
                      " " +
                      countLabel.toLowerCase()
                    }
                  >
                    <span>
                      <b
                        style={{
                          width: (100 * r.hits.length) / max + "%",
                          background: vocab ? "var(--accent)" : color(r.k),
                        }}
                      />
                    </span>
                    {r.hits.length}
                  </button>
                </td>
                <td>
                  <button onClick={select}>
                    {r.docs} / {docs.length}
                  </button>
                </td>
                {!vocab && (
                  <td>
                    <button
                      title={r.chars + " / " + data.length + " characters"}
                      onClick={select}
                    >
                      {data.length ? pct(r.coverage) : "—"}
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  } else if (tab !== "Search") {
    const labels = pairTab ? p.codes : docs.map(({ doc }) => doc.name);
    const values = pairTab
      ? counts
      : data.rows.map(({ k }) =>
          data.columns.map((d) => d.cells[k].values[metric]),
        );
    const max = values.reduce(
      (n, row) => row.reduce((mx, v) => Math.max(mx, v), n),
      1,
    );
    const percent =
      !pairTab && ["Share of assignments", "Text coverage"].includes(metric);
    table = [
      ["Code", ...labels],
      ...values.map((row, k) => [
        p.codes[k],
        ...row.map((v, j) => (pairTab && j === k ? "" : format(v))),
      ]),
    ];
    fileTitle = tab + " · " + title + (percent ? " (%)" : "");
    help = pairTab
      ? "Counts distinct pairs of assignments in the same document. " +
        (rule === "Containment"
          ? "The row passage contains the column passage."
          : rule === "Within distance"
            ? "Distance counts characters between passages."
            : "Select a cell to inspect both passages.")
      : measureText[metric];
    controls = (
      <>
        {pairTab ? (
          <>
            <select
              aria-label="Pair rule"
              value={rule}
              onChange={(e) => {
                match(e.target.value as Rule);
                inspect(undefined);
              }}
            >
              {[
                "Overlap",
                "Same paragraph",
                "Same document",
                "Within distance",
                "Containment",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {rule === "Within distance" && (
              <label>
                <input
                  aria-label="Maximum distance"
                  type="number"
                  min={0}
                  value={distance}
                  onChange={(e) => {
                    gap(Math.max(0, Math.floor(+e.target.value)));
                    inspect(undefined);
                  }}
                />{" "}
                characters
              </label>
            )}
          </>
        ) : (
          <select
            aria-label="Measure"
            value={metric}
            onChange={(e) => {
              measure(e.target.value as Measure);
              inspect(undefined);
            }}
          >
            {Object.keys(measureText).map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        )}
        <label>
          <input
            type="checkbox"
            checked={heat}
            onChange={(e) => tint(e.target.checked)}
          />
          Heatmap
        </label>
      </>
    );
    content = (
      <table className="matrix">
        <thead>
          <tr>
            <th>Code</th>
            {labels.slice(columns.start, columns.end).map((label, j) => (
              <th key={j}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {values.map((row, k) => (
            <tr key={k}>
              <th>{code(k)}</th>
              {row.slice(columns.start, columns.end).map((value, index) => {
                const j = columns.start + index;
                if (pairTab && j === k) return <td key={j}>—</td>;
                const name = p.codes[k] + " × " + labels[j];
                const col = data.columns[j];
                const desc =
                  metric === "Share of assignments" && !pairTab
                    ? col.cells[k].hits.length +
                      " / " +
                      col.assignments +
                      " assignments"
                    : metric === "Text coverage" && !pairTab
                      ? col.cells[k].chars + " / " + col.length + " characters"
                      : name;
                return (
                  <td key={j}>
                    <button
                      title={desc}
                      aria-label={name + " · " + format(value)}
                      style={{
                        background:
                          heat && value
                            ? "color-mix(in srgb, var(--accent) " +
                              (8 + (value / max) * 31) +
                              "%,transparent)"
                            : undefined,
                      }}
                      onClick={() =>
                        inspect(
                          pairTab
                            ? { title: name, hits: [], pair: [k, j] }
                            : { title: name, hits: col.cells[k].hits },
                        )
                      }
                    >
                      {percent ? pct(value) : value}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <div className="analysis" hidden={!active}>
      <div className="analyse-nav">
        {tabs.map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => switchTo(t)}>
            {t}
          </button>
        ))}
        <div className="space" />
        <select
          aria-label="Analysis scope"
          value={filter}
          onChange={(e) => {
            scope(e.target.value);
            inspect(undefined);
            set(0);
          }}
        >
          <option value="">All documents</option>
          {filter && !options.has(filter) && (
            <option value={filter}>Unavailable filter</option>
          )}
          {[...options].map(([key, v]) => (
            <option key={key} value={key}>
              {v}
            </option>
          ))}
        </select>
        <small>{summary}</small>
        {tab !== "Queries" && tab !== "Search" && (
          <Figure
            key={JSON.stringify([
              tab,
              filter,
              snapshot.generation,
              tab === "Words" ? wordFilter : null,
            ])}
            p={p}
            data={data}
            frequencies={frequencies}
            counts={counts}
            metric={metric}
            rule={title}
            tab={tab}
            inspect={inspect}
          />
        )}
        {tab === "Overview" && table.length <= 101 && (
          <Export rows={table} title={fileTitle} scope={scopeText} />
        )}
      </div>
      {error && (
        <div role="alert">
          {error}
          <button onClick={() => fail("")}>
            <X />
          </button>
        </div>
      )}
      {tab === "Search" ? (
        <SearchView
          key={snapshot.generation + "-" + filter}
          p={p}
          docs={docs}
          source={source}
          save={save}
          scope={scopeText}
        />
      ) : (
        <>
          {tab === "Queries" && (
            <QueryEditor
              p={p}
              save={save}
              q={{ ...query, scope: filter }}
              change={(next) => {
                scope(next.scope);
                configure(next);
                set(0);
              }}
            />
          )}
          {(tab !== "Overview" || table.length > 101) && (
            <div className="metrics-toolbar">
              {controls}
              {(pairTab || tab === "Documents") && columns.controls}
              <div className="space" />
              {(tab === "Overview" || tab === "Words" || tab === "Queries") && (
                <Page count={table.length - 1} page={page} set={set} />
              )}
              <Export rows={table} title={fileTitle} scope={scopeText} />
            </div>
          )}
          <div className="analysis-body">
            <div className="numbers" key={tab + filter + page}>
              {content}
              {!docs.length ? (
                <div className="no-match">No documents in this selection.</div>
              ) : table.length === 1 ? (
                <div className="no-match">
                  {tab === "Queries"
                    ? "No matching passages."
                    : tab === "Words"
                      ? "No matching words."
                      : "Create a code in the Code workspace to begin."}
                </div>
              ) : null}
              <small className="metric-help">{help}</small>
            </div>
            {selected && (
              <Inspector
                key={selected.title}
                selection={selected}
                p={p}
                source={source}
                more={more}
                close={() => inspect(undefined)}
              />
            )}
          </div>
        </>
      )}
      {stops !== undefined && (
        <SheetDialog close={() => write(undefined)}>
          <div className="export-preview">
            <h2>Stopwords</h2>
            <small>
              These words are excluded from frequencies in this project.
              Separate them with commas or spaces.
            </small>
            <textarea
              rows={7}
              aria-label="Stopwords"
              value={stops}
              onChange={(e) => write(e.target.value)}
            />
            <div className="row">
              <div className="space" />
              <button onClick={() => write(undefined)}>Cancel</button>
              <button
                className="primary"
                onClick={async () => {
                  try {
                    await save({ ...p, stopwords: stops });
                    write(undefined);
                  } catch (e) {
                    write(undefined);
                    fail(String(e));
                  }
                }}
              >
                Save
              </button>
            </div>
          </div>
        </SheetDialog>
      )}
    </div>
  );
}
