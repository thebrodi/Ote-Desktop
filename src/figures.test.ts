import { test } from "node:test";
import assert from "node:assert/strict";
import { analyse, corpus, matrix, words } from "./analysis";
import { details } from "./codebook";
import {
  figure,
  displayValue,
  hierarchy,
  shade,
  type FigureInput,
  type Options,
} from "./figures";
import type { Project } from "./model";

const p: Project = {
  codes: ["Child", "Root", "Sibling", "Empty"],
  docs: [
    {
      name: "Private",
      id: "a",
      participant: "A",
      text: "apple pear",
      marks: [
        { code: 0, start: 0, end: 5 },
        { code: 0, start: 0, end: 5 },
        { code: 0, start: 4, end: 9 },
        { code: 1, start: 0, end: 10 },
      ],
    },
    {
      name: "Elsewhere",
      id: "b",
      text: "other",
      marks: [{ code: 2, start: 0, end: 5 }],
    },
  ],
};
p.details = p.codes.map((_, k) => ({
  ...details(p, k),
  parent: k === 0 || k === 2 ? 1 : null,
}));
const docs = corpus(p, "person:A");
const data = analyse(p, docs);
const input: FigureInput = {
  p,
  data,
  tab: "Overview",
  metric: "Text coverage",
  rule: "Containment",
  counts: matrix(data, "Containment", 0),
  frequencies: words(docs, "pear"),
};
const options: Options = {
  kind: "Frequency bars",
  limit: 30,
  labels: {},
  names: false,
};
test("frequency bars use direct distinct passages and preserve source positions", () => {
  const chart = figure(input, { ...options, limit: 2 });
  assert.match(chart.subtitle, /1 of 2 documents.*2 of 4 codes/);
  assert.deepEqual(
    chart.rows.map((r) => r.cells[0]?.value),
    [2, 1],
  );
  assert.equal(chart.rows[0].cells[0]?.result.hits[1].start, 4);
  const vocab = figure(
    { ...input, tab: "Words" },
    { ...options, kind: "Word frequencies" },
  );
  assert.deepEqual(
    vocab.rows.map((r) => r.label),
    ["apple"],
  );
});
test("trees put parents first without aggregating child counts", () => {
  assert.deepEqual(
    hierarchy(p).map((n) => [n.k, n.parent]),
    [
      [1, null],
      [0, 0],
      [2, 0],
      [3, null],
    ],
  );
  const tree = figure(input, { ...options, kind: "Code tree" });
  assert.equal(tree.rows[0].cells[0]?.value, 1);
  assert.equal(tree.rows[2].cells[0]?.value, 0);
});
test("document coverage uses the union of overlapping ranges and keeps IDs out of default labels", () => {
  const result = figure(
    { ...input, tab: "Documents" },
    { ...options, kind: "Document heatmap", labels: { "code:Child": "Topic" } },
  );
  assert.deepEqual(result.columns, ["Document 1"]);
  assert.equal(result.rows[0].label, "Topic");
  assert.equal(result.rows[0].cells[0]?.value, 90);
  assert.equal(result.rows[0].cells[0]?.result.hits.length, 2);
  assert.equal(p.codes[0], "Child");
  assert.equal(displayValue(0.001, true), "<0.01%");
  assert.equal(shade("#000000", 1).ink, "#ffffff");
  assert.equal(shade("#ffffff", 1).ink, "#000000");
});
test("directional pair heatmaps retain row and column identities and omit diagonal comparisons", () => {
  const result = figure(
    { ...input, tab: "Co-occurrence" },
    { ...options, kind: "Pair heatmap" },
  );
  assert.equal(result.rows[0].cells[0], null);
  assert.equal(result.rows[0].cells[1]?.value, 0);
  assert.equal(result.rows[1].cells[0]?.value, 2);
  assert.deepEqual(result.rows[1].cells[0]?.result.pair, [1, 0]);
});
