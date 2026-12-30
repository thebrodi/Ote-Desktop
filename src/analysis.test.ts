import test from "node:test";
import assert from "node:assert/strict";
import {
  analyse,
  assign,
  corpus,
  covered,
  matrix,
  pairs,
  search,
  words,
} from "./analysis";
import type { Project } from "./model";
const p: Project = {
  codes: ["A", "B", "C"],
  docs: [
    {
      name: "One",
      group: "X, Y",
      participant: "P",
      text: "ab🌱cd\n\nef",
      marks: [
        { start: 0, end: 4, code: 0 },
        { start: 2, end: 6, code: 0 },
        { start: 0, end: 4, code: 0 },
        { start: 2, end: 4, code: 1 },
        { start: 8, end: 10, code: 1 },
        { start: 4, end: 6, code: 2 },
        { start: 0, end: 6, memo: "memo" },
      ],
    },
    { name: "Two", participant: "P", text: "x", marks: [] },
    {
      name: "Three",
      group: "Y",
      text: "a",
      marks: [{ code: 0, start: 0, end: 1 }],
    },
  ],
};
const data = analyse(p, corpus(p, "person:P"));
test("Unicode coverage unions overlaps, ignores duplicate assignments, counts empty interviews", () => {
  assert.equal(data.length, 10);
  assert.equal(data.rows[0].coverage, 50);
  assert.equal(data.rows[0].docs, 1);
  assert.equal(data.rows[0].hits.length, 2);
  assert.equal(data.columns[0].cells[0].values["Share of assignments"], 40);
  assert.equal(data.columns[1].cells[0].values.Presence, 0);
  assert.equal(
    covered("ab🌱cd", [
      { start: 0, end: 6 },
      { start: 1, end: 4 },
    ]),
    5,
  );
  assert.equal(corpus(p, "group:Y").length, 2);
  assert.equal(analyse(p, []).rows[0].coverage, 0);
});
test("overlap excludes touching edges, distance includes them, containment is directional", () => {
  assert.deepEqual(matrix(data, "Overlap", 0), [
    [0, 2, 1],
    [2, 0, 0],
    [1, 0, 0],
  ]);
  assert.equal(pairs(data, 0, 1, "Same document", 0, true).hits.length, 4);
  assert.equal(matrix(data, "Same paragraph", 0)[0][1], 2);
  assert.equal(matrix(data, "Within distance", 0)[1][2], 1);
  assert.equal(matrix(data, "Within distance", 2)[1][2], 2);
  assert.equal(matrix(data, "Containment", 0)[0][1], 2);
  assert.equal(matrix(data, "Containment", 0)[1][0], 0);
});
test("search treats phrases literally, supports Unicode boundaries and excludes zero-width matches", () => {
  const docs = [{ j: 0, text: "🌱 Tänään tänään! lit.* today" }];
  const find = (
    term: string,
    regex = false,
    whole = false,
    sensitive = false,
  ) => search(docs, { term, regex, whole, sensitive });
  assert.deepEqual(find("tänään", false, true), [
    { j: 0, start: 3, end: 9 },
    { j: 0, start: 10, end: 16 },
  ]);
  assert.equal(find("tänään", false, true, true).length, 1);
  assert.equal(find("lit.*")[0].end, 23);
  assert.equal(find("(?=t)", true).length, 0);
  assert.equal(find("tä.", true).length, 2);
  assert.throws(() => find("[", true));
});
test("frequency stopwords and review coding keep the original snapshot intact", () => {
  const docs = corpus(p, "");
  assert.equal(
    words(docs, "AB cd").some((x) => x.word === "ab"),
    false,
  );
  const hits = search(
    docs.map(({ doc, j }) => ({ text: doc.text, j })),
    { term: "a", regex: false, sensitive: false, whole: false },
  );
  const { next, added } = assign(p, "New", hits);
  assert.equal(added, 2);
  assert.equal(assign(next, "New", hits).added, 0);
  assert.equal(p.codes.length, 3);
  assert.equal(next.docs[2].marks.length, 2);
});
import { blankCondition, evaluate, queryError, type Query } from "./queries";
import { change, details, removeCode } from "./codebook";
test("queries count distinct starting ranges, preserve references and support exclusions", () => {
  const overlap = blankCondition(p, "A");
  const q: Query = {
    name: "Test",
    scope: "",
    code: "A",
    combine: "All",
    conditions: [overlap, { ...overlap, kind: "Group", value: "X" }],
  };
  const all = analyse(p, corpus(p, ""));
  assert.equal(evaluate(p, all, q).length, 2);
  const opposite = { ...q, conditions: [{ ...overlap, negate: true }] };
  assert.equal(evaluate(p, all, opposite).length, 1);
  assert.equal(
    evaluate(p, all, {
      ...q,
      combine: "Any",
      conditions: [...q.conditions, ...opposite.conditions],
    }).length,
    3,
  );
  const next = change({ ...p, queries: [q] }, 1, "New", details(p, 1));
  assert.equal(next.queries![0].conditions[0].value, "New");
  const deleted = removeCode(next, 1);
  assert.ok(queryError(deleted, deleted.queries![0]));
});
test("pair pages preserve order across documents", () => {
  const marks = Array.from({ length: 11 }, (_, i) =>
    [0, 1].map((code) => ({ code, start: i, end: i + 1 })),
  ).flat();
  const project = {
    codes: ["A", "B"],
    docs: [0, 1].map((n) => ({ name: "D" + n, text: "abcdefghijk", marks })),
  };
  const data = analyse(project, corpus(project, ""));
  const second = pairs(data, 0, 1, "Same document", 0, true, 100);
  assert.equal(second.count, 242);
  assert.equal(second.hits.length, 100);
  assert.equal(second.hits[20].j, 0);
  assert.equal(second.hits[21].j, 1);
  assert.equal(second.hits[21].other?.start, 0);
});
