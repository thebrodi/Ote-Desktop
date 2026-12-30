import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { ChartNoAxesColumn, X } from "lucide-react";
import { SheetDialog } from "./Library";
import {
  displayValue,
  figure,
  kinds,
  shade,
  type FigureInput,
  type Kind,
  type Result,
} from "./figures";
import { renderFigure } from "./figureExport";
import "./figure.css";

const titles: Record<Kind, string> = {
  "Frequency bars": "Code frequencies",
  "Word frequencies": "Word frequencies",
  "Code tree": "Code hierarchy",
  "Document heatmap": "Coding by document",
  "Distribution bars": "Coding by document",
  "Pair heatmap": "Code co-occurrence",
};
const accents = ["#68396f", "#006c70", "#295a96", "#974623", "#404047"];
type Props = FigureInput & { inspect: (result: Result) => void };

function drawing(
  chart: ReturnType<typeof figure>,
  kind: Kind,
  title: string,
  accent: string,
  select: Props["inspect"],
) {
  const { rows, columns, max, percent, subtitle } = chart;
  const heat = kind === "Document heatmap" || kind === "Pair heatmap";
  const grouped = kind === "Distribution bars",
    tree = kind === "Code tree";
  const canvas = document.createElement("canvas").getContext("2d")!;
  function widthOf(text: string, size = 15) {
    canvas.font = "bold " + size + "px Arial, sans-serif";
    return Math.ceil(canvas.measureText(text).width);
  }
  const minColumn = columns.reduce(
    (v, s) => Math.max(v, widthOf(s, 14) + 28),
    98,
  );
  const left = rows.reduce(
    (v, r) =>
      Math.max(
        v,
        widthOf(r.label, tree || grouped ? 16 : 15) +
          (tree ? r.depth * 24 + 26 : 0) +
          65,
      ),
    170,
  );
  const w = Math.max(
    740,
    widthOf(title, 24) + 70,
    widthOf(subtitle, 14) + 70,
    heat
      ? left + columns.length * minColumn + 36
      : grouped
        ? Math.max(left, minColumn + 35) + 480
        : left + 500,
  );
  const colWidth = heat ? (w - left - 36) / columns.length : minColumn;
  const start = grouped ? Math.max(colWidth + 35, left) : left;
  const top = heat ? 142 : 112;
  const step = grouped ? columns.length * 34 + 52 : 48;
  const height = top + step * rows.length + 32;
  const body: ReactNode[] = [];
  const text = (
    x: number,
    y: number,
    s: string,
    size = 15,
    weight = 400,
    anchor: "start" | "middle" | "end" = "start",
    fill = "#28242c",
  ) => (
    <text
      x={x}
      y={y}
      fontSize={size}
      fontWeight={weight}
      textAnchor={anchor}
      fill={fill}
    >
      {s}
    </text>
  );
  function action(result: Result, name: string, child: ReactNode, key: string) {
    return (
      <g
        key={key}
        role="button"
        tabIndex={0}
        aria-label={name}
        onClick={() => select(result)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            select(result);
          }
        }}
      >
        {child}
      </g>
    );
  }
  if (heat)
    columns.forEach((s, j) =>
      body.push(
        <g key={"col" + j}>
          {text(left + (j + 0.5) * colWidth, 124, s, 14, 600, "middle")}
        </g>,
      ),
    );
  function bar(
    x: number,
    y: number,
    label: string,
    n: number,
    result: Result,
    key: string,
  ) {
    const length = ((w - x - 114) * n) / (max || 1);
    const v = displayValue(n, percent);
    return action(
      result,
      label + " · " + v,
      <>
        <rect x={30} y={y - 15} width={w - 60} height={31} fill="transparent" />
        {text(x - 17, y + 5, label, 15, 400, "end")}
        <rect
          x={x}
          y={y - 10}
          width={length}
          height={20}
          rx={2}
          fill={accent}
        />
        {text(x + length + 10, y + 5, v, 15, 600)}
      </>,
      key,
    );
  }
  rows.forEach((row, i) => {
    const y = top + step * i + step / 2;
    if (heat) {
      body.push(
        <g key={"label" + i}>
          {text(left - 17, y + 5, row.label, 15, 500, "end")}
        </g>,
      );
      row.cells.forEach((cell, j) => {
        const x = left + j * colWidth;
        if (!cell) {
          body.push(
            <g key={"blank" + i}>
              {text(x + colWidth / 2, y + 5, "—", 15, 400, "middle", "#747078")}
            </g>,
          );
          return;
        }
        const { fill, ink } = shade(
          accent,
          cell.value ? 0.12 + (0.88 * cell.value) / max : 0.045,
        );
        const label = displayValue(cell.value, percent);
        body.push(
          action(
            cell.result,
            row.label + " × " + columns[j] + " · " + label,
            <>
              <rect
                x={x + 1}
                y={y - 23}
                width={colWidth - 2}
                height={46}
                rx={2}
                fill={fill}
              />
              {text(x + colWidth / 2, y + 5, label, 15, 500, "middle", ink)}
            </>,
            i + "-" + j,
          ),
        );
      });
    } else if (grouped) {
      const base = top + i * step;
      body.push(
        <g key={"group" + i}>{text(32, base + 16, row.label, 16, 700)}</g>,
      );
      row.cells.forEach((c, j) => {
        if (c)
          body.push(
            bar(
              start,
              base + 43 + j * 34,
              columns[j],
              c.value,
              c.result,
              i + "-" + j,
            ),
          );
      });
    } else {
      const cell = row.cells[0]!;
      if (tree) {
        const x = 42 + row.depth * 24;
        if (row.parent !== null)
          body.push(
            <path
              key={"branch" + i}
              d={`M${x - 24},${top + (row.parent + 0.5) * step + 6} V${y} H${x - 6}`}
              fill="none"
              stroke="#958d99"
              strokeWidth="1.5"
            />,
          );
        body.push(
          action(
            cell.result,
            row.label + " · " + cell.value,
            <>
              <rect
                x={30}
                y={y - 20}
                width={w - 60}
                height={40}
                fill="transparent"
              />
              <circle cx={x} cy={y} r={6} fill={accent} />
              {text(x + 16, y + 5, row.label, 16, row.depth ? 400 : 700)}
              {text(w - 36, y + 5, String(cell.value), 16, 600, "end")}
            </>,
            "node" + i,
          ),
        );
      } else
        body.push(bar(start, y, row.label, cell.value, cell.result, "bar" + i));
    }
  });
  return {
    w,
    height,
    graphic: (
      <>
        <rect width={w} height={height} fill="#ffffff" />
        <rect x={32} y={31} width={5} height={51} rx={2} fill={accent} />
        {text(51, 51, title, 24, 700)}
        {text(51, 78, subtitle, 14, 400, "start", "#524e58")}
        <path d={`M32,99 H${w - 32}`} stroke="#dedbe1" strokeWidth={1} />
        {body}
      </>
    ),
  };
}

export function Figure(props: Props) {
  const { tab, data, frequencies, inspect } = props;
  const [open, show] = useState(false);
  const [kind, choose] = useState<Kind>(kinds[tab][0]);
  const [title, rename] = useState(titles[kind]);
  const [accent, tint] = useState(accents[0]);
  const [limit, cap] = useState<number | "">(tab === "Words" ? 15 : 30);
  const [names, identify] = useState(false);
  const [labels, set] = useState<Record<string, string>>({});
  const [format, output] = useState<"svg" | "png" | "pdf">("svg");
  const [status, tell] = useState("");
  const [busy, lock] = useState(false);
  const ref = useRef<SVGSVGElement>(null);
  const total = tab === "Words" ? frequencies.length : data.rows.length;
  const trigger = (
    <button
      title="Create figure"
      aria-label="Create figure"
      disabled={!data.columns.length || !total}
      onClick={() => {
        tell("");
        show(true);
      }}
    >
      <ChartNoAxesColumn />
    </button>
  );
  if (!open) return trigger;
  const chart = figure(props, { kind, limit: limit || 1, names, labels });
  const { graphic, w, height } = drawing(
    chart,
    kind,
    title.trim() || titles[kind],
    accent,
    (result) => {
      show(false);
      inspect(result);
    },
  );
  const svg = (preview = false) => (
    <svg
      ref={preview ? ref : undefined}
      xmlns="http://www.w3.org/2000/svg"
      width={w}
      height={height}
      viewBox={`0 0 ${w} ${height}`}
      fontFamily="Arial, sans-serif"
      fontVariant="normal"
      strokeWidth={1}
      aria-label={title.trim() || titles[kind]}
    >
      {graphic}
    </svg>
  );
  async function save() {
    lock(true);
    tell("");
    try {
      if (format === "pdf") {
        await invoke("print_document");
        return;
      }
      const bytes = await renderFigure(ref.current!, format);
      if (
        await invoke<boolean>("export_figure", {
          format,
          data: Array.from(bytes),
        })
      )
        tell("Figure saved.");
    } catch (e) {
      tell(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <>
      {trigger}
      <SheetDialog
        close={() => {
          if (!busy) show(false);
        }}
      >
        <div className="figure-editor" onChange={() => tell("")}>
          <div className="figure-line">
            <h2>Figure</h2>
            <div className="space" />
            <button
              title="Close figure"
              disabled={busy}
              onClick={() => show(false)}
            >
              <X />
            </button>
          </div>
          <div className="figure-content">
            <div className="figure-settings">
              {kinds[tab].length > 1 && (
                <label>
                  Chart
                  <select
                    value={kind}
                    aria-label="Chart type"
                    onChange={(e) => {
                      const k = e.target.value as Kind;
                      if (title === titles[kind]) rename(titles[k]);
                      choose(k);
                    }}
                  >
                    {kinds[tab].map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Title
                <input
                  aria-label="Figure title"
                  value={title}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <div className="figure-line">
                {accents.map((c) => (
                  <button
                    key={c}
                    title={"Choose " + c}
                    aria-pressed={accent === c}
                    style={{ background: c }}
                    onClick={() => {
                      tint(c);
                      tell("");
                    }}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom colour"
                  value={accent}
                  onChange={(e) => tint(e.target.value)}
                />
              </div>
              {total > 1 && (
                <label>
                  {tab === "Words" ? "Top words" : "Codes shown"}
                  <input
                    aria-label="Rows shown"
                    type="number"
                    min={1}
                    max={total}
                    value={limit === "" ? "" : Math.min(total, limit)}
                    onBlur={() => {
                      if (!limit) cap(1);
                    }}
                    onChange={(e) =>
                      e.target.value === ""
                        ? cap("")
                        : cap(
                            Math.min(
                              total,
                              Math.max(1, Math.floor(+e.target.value)),
                            ),
                          )
                    }
                  />
                </label>
              )}
              {tab === "Documents" && (
                <label className="row">
                  <input
                    type="checkbox"
                    checked={names}
                    onChange={(e) => identify(e.target.checked)}
                  />
                  Use document names
                </label>
              )}
              <details>
                <summary>Edit labels</summary>
                {chart.axes.map((a) => (
                  <label key={a.key}>
                    {a.name}
                    <input
                      aria-label={"Label for " + a.name}
                      value={labels[a.key] ?? ""}
                      placeholder={a.name}
                      onChange={(e) =>
                        set({ ...labels, [a.key]: e.target.value })
                      }
                    />
                  </label>
                ))}
              </details>
            </div>
            <div className="figure-paper">{svg(true)}</div>
          </div>
          <small>
            Check labels for identifying details. Click the preview to inspect
            the underlying passages.
          </small>
          {format === "pdf" && (
            <small>
              Choose Save as PDF in the print dialog. Check page orientation and
              disable headers and footers.
            </small>
          )}
          <div className="figure-line">
            <span role="status">{status}</span>
            <div className="space" />
            <select
              aria-label="Figure format"
              value={format}
              onChange={(e) => output(e.target.value as typeof format)}
            >
              <option value="svg">SVG</option>
              <option value="png">PNG · 3×</option>
              <option value="pdf">PDF</option>
            </select>
            <button
              disabled={busy || !limit}
              className="primary"
              onClick={save}
            >
              {format === "pdf"
                ? "Print / Save PDF"
                : "Save " + format.toUpperCase()}
            </button>
          </div>
        </div>
      </SheetDialog>
      {format === "pdf" &&
        createPortal(<div id="print-figure">{svg()}</div>, document.body)}
    </>
  );
}
