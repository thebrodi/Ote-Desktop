import test from "node:test";
import assert from "node:assert/strict";
import { column, rows, hits, context, revise } from "./comparison";
import type { Project } from "./model";
import { change, details } from "./codebook";
const doc = {
  name: "one",
  participant: "A",
  text: "Hi\n\n🌱 here\n\nBye\nNext",
  marks: [
    { code: 0, start: 4, end: 6 },
    { code: 1, start: 4, end: 6 },
    { memo: "note", start: 4, end: 8 },
  ],
};
const p: Project = {
  codes: ["A", "B", "C"],
  docs: [
    doc,
    { ...doc, name: "two", group: "remote" },
    { ...doc, name: "three", participant: "B", marks: [] },
    { ...doc, name: "four", participant: "C" },
  ],
};
test("alignment keeps every case and multiple interviews", () => {
  assert.deepEqual(
    rows(p, "Participant").map((x) => x.docs),
    [[0, 1], [2], [3]],
  );
  assert.equal(rows(p, "Document").length, 4);
  assert.deepEqual(
    hits(p, { ...column(1, "A"), source: "group:remote" }).map((h) => h.j),
    [1],
  );
  assert.equal(hits(p, column(0, null)).length, 3);
});
test("hierarchy, context, memo and exact range recoding", () => {
  const tree = change(p, 1, "B", { ...details(p, 1), parent: 0 });
  const found = hits(tree, { ...column(0, "A"), scope: "Both" });
  assert.equal(found.length, 3);
  const first = found[0];
  assert.equal(first.paragraph, 2);
  assert.deepEqual(first.notes, ["note"]);
  assert.deepEqual(context(doc, first, 1), ["Hi\n\n", " here\n\nBye"]);
  const next = revise(tree, { hit: first, remove: 0, add: 2, memo: "memo" });
  assert.deepEqual(hits(next, column(0, "C"))[0].codes, [1, 2]);
  assert.deepEqual(hits(next, column(0, "C"))[0].notes, ["note", "memo"]);
  assert.equal(hits(tree, column(0, "A")).length, 3);
});
