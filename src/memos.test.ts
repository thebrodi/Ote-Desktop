import test from "node:test";
import assert from "node:assert/strict";
import { edit, type Project } from "./model";
import { citation, evidence, label, nodes, saveMemo, type Memo } from "./memos";
import { change, details, removeCode } from "./codebook";
import { table, entries } from "./quotations";
const p: Project = {
  codes: ["First", "Next"],
  docs: [
    {
      id: "d",
      name: "Interview",
      text: "🌱 Hello world",
      marks: [
        { code: 0, start: 3, end: 8 },
        { memo: "Legacy", start: 3, end: 8 },
      ],
      quotations: [
        {
          start: 3,
          end: 8,
          collection: "Draft",
          original: "Hello",
          kind: "Illustrative",
          note: "",
        },
      ],
    },
  ],
};
const memo: Memo = {
  id: "m",
  title: "Test",
  project: false,
  tags: "tag, tag",
  folder: "Work",
  body: {
    type: "doc",
    content: [
      citation(p, { j: 0, start: 3, end: 8 }),
      {
        type: "paragraph",
        content: [
          { type: "reference", attrs: { kind: "code", target: "First" } },
        ],
      },
    ],
  },
};
const saved = saveMemo(p, memo);
test("linked passages retain their original wording through edits and deletion", () => {
  const d = p.docs[0];
  for (const [text, changed] of [
    ["🌱 " + d.text, false],
    ["🌱 Hi world", true],
    ["🌱  world", true],
  ] as const) {
    const result = edit(d, text, saved.memos);
    const source = evidence(
      { ...saved, docs: [result.doc] },
      result.memos![0].body.content![0],
    );
    assert.equal(source.changed, changed);
    assert.equal(source.original, "Hello");
    if (!changed) assert.equal(source.start, 6);
  }
  assert.equal(
    evidence({ ...saved, docs: [] }, memo.body.content![0]).changed,
    true,
  );
});
test("references follow renames and code merges without reusing a deleted code", () => {
  const renamed = change(saved, 0, "Renamed", details(saved, 0));
  const target = (project: Project) =>
    nodes(project.memos![0].body).find((n) => n.type === "reference")!.attrs!
      .target;
  assert.equal(target(renamed), "Renamed");
  assert.equal(target(removeCode(renamed, 0, 1)), "Next");
  assert.equal(target(removeCode(renamed, 0)), "");
  assert.equal(target(saved), "First");
  assert.equal(
    label(
      { ...saved, docs: [{ ...p.docs[0], name: "Updated" }] },
      { kind: "document", target: "d" },
    ),
    "Updated",
  );
  assert.equal(
    label(saveMemo(saved, { ...memo, title: "Updated" }), {
      kind: "memo",
      target: "m",
    }),
    "Updated",
  );
});
test("annotations and memo titles are separate opt-in export fields", () => {
  assert.equal(saved.memos![0].tags, "tag");
  assert.throws(() => saveMemo(saved, { ...memo, id: "second" }), /unique/);
  assert.deepEqual(table(saved, entries(saved), ["Annotations", "Memos"])[1], [
    "Hello",
    "Illustrative",
    "Legacy",
    "Test",
  ]);
  assert.deepEqual(table(saved, entries(saved), [])[1], [
    "Hello",
    "Illustrative",
  ]);
});
