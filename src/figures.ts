import type { Analysis, Evidence, Measure, words } from "./analysis";
import { details } from "./codebook";
import type { Project } from "./model";

export type Result = {
  title: string;
  hits: Evidence[];
  pair?: [number, number];
};
export type FigureInput = {
  p: Project;
  data: Analysis;
  frequencies: ReturnType<typeof words>;
  counts: number[][];
  metric: Measure;
  rule: string;
  tab: "Overview" | "Words" | "Documents" | "Co-occurrence";
};
export const kinds = {
  Overview: ["Frequency bars", "Code tree"],
  Words: ["Word frequencies"],
  Documents: ["Document heatmap", "Distribution bars"],
  "Co-occurrence": ["Pair heatmap"],
} as const;
export type Kind = (typeof kinds)[keyof typeof kinds][number];
export type Options = {
  kind: Kind;
  limit: number;
  names: boolean;
  labels: Record<string, string>;
};
type Cell = { value: number; result: Result };
type Row = {
  label: string;
  cells: (Cell | null)[];
  depth: number;
  parent: number | null;
};
export type Axis = { key: string; name: string };

export function hierarchy(p: Project) {
  const children = new Map<number | null, number[]>();
  p.codes.forEach((_, k) => {
    const parent = details(p, k).parent;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(k);
  });
  const stack = (children.get(null) ?? [])
    .map((k) => ({ k, depth: 0, parent: null as number | null }))
    .reverse();
  const order: typeof stack = [];
  while (stack.length) {
    const entry = stack.pop()!;
    const parent = order.push(entry) - 1;
    const branch = children.get(entry.k) ?? [];
    for (let i = branch.length - 1; i >= 0; i--)
      stack.push({ k: branch[i], depth: entry.depth + 1, parent });
  }
  return order;
}

export function figure(input: FigureInput, opt: Options) {
  const { p, data, tab, frequencies, counts, metric, rule } = input;
  const axes: Axis[] = [];
  function alias(key: string, name: string) {
    axes.push({ key, name });
    return opt.labels[key]?.trim() || name;
  }
  const rows: Row[] = [];
  let columns: string[] = [];
  let unit = "Directly coded passages";
  let percent = false;
  let total = data.rows.length;
  if (tab === "Words") {
    total = frequencies.length;
    unit = "Word occurrences";
    frequencies.slice(0, opt.limit).forEach(({ word, hits }) => {
      rows.push({
        label: alias("word:" + word, word),
        depth: 0,
        parent: null,
        cells: [{ value: hits.length, result: { title: word, hits } }],
      });
    });
  } else {
    const pair = tab === "Co-occurrence",
      docs = tab === "Documents";
    const order =
      opt.kind === "Code tree"
        ? hierarchy(p)
        : data.rows.map(({ k }) => ({ k, depth: 0, parent: null }));
    if (tab === "Overview" && opt.kind === "Frequency bars")
      order.sort(
        (a, b) => data.rows[b.k].hits.length - data.rows[a.k].hits.length,
      );
    const shown = order.slice(0, opt.limit);
    const labels = shown.map(({ k }) =>
      alias("code:" + p.codes[k], p.codes[k]),
    );
    if (pair) {
      columns = labels;
      unit =
        "Assignment pairs · " +
        rule +
        (rule === "Containment" ? " · Row contains column" : "");
    }
    if (docs) {
      columns = data.columns.map(({ doc, j }) =>
        alias(
          "doc:" + (doc.id ?? j),
          opt.names ? doc.name : "Document " + (j + 1),
        ),
      );
      percent = metric === "Text coverage" || metric === "Share of assignments";
      unit =
        metric === "Presence"
          ? "Presence · 1 present, 0 absent"
          : metric + (percent ? " (%)" : "");
    }
    shown.forEach(({ k, depth, parent }, i) => {
      const { hits, name } = data.rows[k];
      const cells = pair
        ? shown.map(({ k: j }) =>
            k === j
              ? null
              : {
                  value: counts[k][j],
                  result: {
                    title: name + " × " + p.codes[j],
                    hits: [],
                    pair: [k, j] as [number, number],
                  },
                },
          )
        : docs
          ? data.columns.map(({ doc, cells }) => ({
              value: cells[k].values[metric],
              result: { title: name + " × " + doc.name, hits: cells[k].hits },
            }))
          : [{ value: hits.length, result: { title: name, hits } }];
      rows.push({ label: labels[i], cells, depth, parent });
    });
  }
  const max = rows.reduce(
    (n, r) => r.cells.reduce((m, c) => Math.max(m, c?.value ?? 0), n),
    0,
  );
  const subtitle = [
    unit,
    data.columns.length + " of " + p.docs.length + " documents",
    rows.length < total
      ? rows.length + " of " + total + (tab === "Words" ? " words" : " codes")
      : "",
  ]
    .filter(Boolean)
    .join("   ·   ");
  return { axes, rows, columns, subtitle, max, percent, total };
}
export function displayValue(n: number, percent: boolean) {
  return percent
    ? (n > 0 && n < 0.01 ? "<0.01" : String(Number(n.toFixed(2)))) + "%"
    : String(n);
}
export function shade(accent: string, amount: number) {
  const rgb = [1, 3, 5].map((i) =>
    Math.round(255 + (parseInt(accent.slice(i, i + 2), 16) - 255) * amount),
  );
  const linear = rgb.map((v) =>
    v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  );
  const luminance =
    linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  return {
    fill: "rgb(" + rgb.join(",") + ")",
    ink: luminance > 0.179 ? "#000000" : "#ffffff",
  };
}
