import { test } from "node:test";
import assert from "node:assert/strict";
import { assignments, details, change, removeCode, fork } from "./codebook";
import type { Project } from "./model";
const p: Project = {
  codes: ["A", "B", "C"],
  docs: [
    {
      name: "one",
      text: "🌱abc",
      marks: [
        { code: 0, start: 0, end: 2 },
        { code: 1, start: 0, end: 2 },
        { memo: "stay", start: 0, end: 2 },
        { code: 2, start: 0, end: 3 },
      ],
    },
    { name: "two", text: "abc", marks: [{ code: 0, start: 0, end: 2 }] },
  ],
};
test("move and rename keep marks and reject cycles", () => {
  const next = change(p, 0, "New", {
    ...details(p, 0),
    parent: 1,
    color: "Rose",
    definition: "example",
  });
  assert.deepEqual(next.docs, p.docs);
  assert.equal(details(next, 0).definition, "example");
  assert.throws(() => change(next, 1, "B", { ...details(next, 1), parent: 0 }));
  assert.throws(() => removeCode(next, 1, 0));
  assert.throws(() => change(next, 1, "New", details(next, 1)));
});
test("merge promotes children to target and deduplicates exactly matching spans", () => {
  const tree = change(p, 2, "C", { ...details(p, 2), parent: 0 });
  const merged = removeCode(tree, 0, 1);
  assert.deepEqual(merged.codes, ["B", "C"]);
  assert.equal(details(merged, 1).parent, 0);
  assert.equal(assignments(merged, 0).length, 2);
  assert.equal(assignments(merged, 1).length, 1);
  assert.deepEqual(merged.docs[0].marks[1], p.docs[0].marks[2]);
  const deleted = removeCode(tree, 0);
  assert.equal(details(deleted, 1).parent, null);
  assert.equal(assignments(deleted, 0).length, 1);
});
test("split moves only chosen passages, duplicate preserves original", () => {
  const split = fork(p, 0, "D", new Set(["1-0"]));
  assert.equal(assignments(split, 0)[0].doc.name, "one");
  assert.equal(assignments(split, 3)[0].doc.name, "two");
  const dup = fork(p, 0, "Copy");
  assert.equal(assignments(dup, 3).length, 2);
  assert.equal(assignments(dup, 0).length, 2);
  assert.equal(p.codes.length, 3);
});
test("pin follows a renamed or reindexed code and is not copied", () => {
  const pinned = change(p, 1, "Renamed", {
    ...details(p, 1),
    shortcut: 3,
    lastUsed: 8,
  });
  assert.throws(() =>
    change(pinned, 0, "A", { ...details(p, 0), shortcut: 3 }),
  );
  const next = removeCode(fork(pinned, 1, "New"), 0);
  assert.equal(details(next, 0).shortcut, 3);
  assert.equal(details(next, 2).shortcut, undefined);
  assert.equal(details(next, 2).lastUsed, undefined);
});
