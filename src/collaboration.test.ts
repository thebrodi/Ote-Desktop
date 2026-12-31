import test from "node:test";
import assert from "node:assert/strict";
import {
  codingCopy,
  person,
  guardCoding,
  checkTeam,
  previewReturn,
  importReturn,
  people,
  compareCoders,
  notesFor,
} from "./collaboration";
import { details } from "./codebook";
import type { Project, Mark } from "./model";
const memo = {
  id: "memo",
  title: "Secret",
  tags: "",
  folder: "",
  project: true,
  body: {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Secret body" }] },
    ],
  },
};
function study(): Project {
  const p: Project = {
    docs: [
      {
        id: "a",
        name: "First",
        text: "One two three four five",
        marks: [
          { start: 0, end: 3, code: 0 },
          { start: 4, end: 7, code: 1 },
          { start: 8, end: 13, code: 1 },
          { start: 14, end: 18, code: 0 },
          { start: 0, end: 3, memo: "Secret" },
        ],
        participant: "Secret",
        attributes: [{ name: "Name", value: "Secret", type: "Text" }],
        quotations: [
          {
            collection: "Secret",
            start: 0,
            end: 3,
            original: "One",
            kind: "Illustrative",
            note: "Secret",
          },
        ],
      },
      {
        id: "b",
        name: "Secret",
        text: "Secret text",
        marks: [{ start: 0, end: 6, code: 0 }],
      },
    ],
    codes: ["A", "B"],
    memos: [memo],
    history: [{ date: "now", event: "Secret" }],
    folders: ["Secret"],
  };
  p.details = [
    {
      ...details(p, 0),
      example: "Secret",
      definition: "Topic",
      sets: ["Secret"],
    },
  ];
  return p;
}
function returned(p: Project, marks: Mark[], id = "a") {
  const copy = codingCopy(p, new Set([id]), {
    coding: false,
    allowNew: true,
    notes: false,
  });
  copy.assignment!.coder = person("Alex");
  copy.docs[0].marks = marks;
  return previewReturn(p, copy);
}
test("a blind copy excludes history, annotations, prior returns, examples, memos, attributes and unselected interviews", () => {
  const p = study(),
    first = returned(p, []);
  first.coder.name = "Secret";
  const source = importReturn(p, first, "Secret");
  const copy = codingCopy(source, new Set(["a"]), {
    coding: false,
    allowNew: true,
    notes: false,
  });
  assert.equal(JSON.stringify(copy).includes("Secret"), false);
  assert.equal(copy.details![0].definition, "Topic");
  assert.deepEqual(copy.docs[0].marks, []);
  assert.equal(p.docs[0].marks.length, 5);
});
test("shared baselines are never attributed to the recipient, including memos", () => {
  const p = study();
  const copy = codingCopy(p, new Set(["a", "b"]), {
    coding: true,
    allowNew: true,
    notes: true,
  });
  const edited = structuredClone(copy);
  edited.assignment!.coder = person("Alex");
  edited.codes.push("New");
  edited.docs[0].marks.push(
    { code: 2, start: 19, end: 23 },
    { memo: "Added", start: 0, end: 3 },
  );
  edited.memos!.push({ ...memo, id: "new", title: "Added memo" });
  guardCoding(copy, edited);
  const r = previewReturn(p, edited);
  assert.equal(r.docs[0].marks.length, 2);
  assert.equal(r.docs[1].marks.length, 0);
  assert.deepEqual(
    r.memos.map((m) => m.title),
    ["Added memo"],
  );
  const next = importReturn(p, r, "Alex");
  assert.deepEqual(
    notesFor(next, 1).map((n) => n.title),
    ["Added memo", "First"],
  );
  assert.equal(next.docs, p.docs);
  const noNotes = codingCopy(p, new Set(["a"]), {
    coding: true,
    allowNew: true,
    notes: false,
  });
  assert.equal(JSON.stringify(noNotes).includes("Secret"), false);
  edited.docs[0].marks.shift();
  assert.throws(() => guardCoding(copy, edited), /read-only/);
});
test("different people with identical names stay separate, repeated files do not", () => {
  const p = study(),
    a = returned(p, []),
    b = returned(p, [], "b");
  const one = importReturn(p, a, "Alex");
  const two = importReturn(one, b, "");
  assert.equal(new Set(people(two).map((x) => x.label)).size, 3);
  assert.throws(() => importReturn(two, a, ""), /already imported/);
  assert.equal(compareCoders(two, 1, 2).common, 0);
  assert.deepEqual(compareCoders(two, 1, 2).rows, []);
});
test("only common documents enter comparison and partial overlaps remain different", () => {
  const p = study();
  const next = importReturn(
    p,
    returned(p, [
      { start: 0, end: 3, code: 0 },
      { start: 4, end: 7, code: 0 },
      { start: 8, end: 12, code: 1 },
      { start: 19, end: 23, code: 1 },
    ]),
    "Sam",
  );
  const { rows, common } = compareCoders(next, 0, 1);
  assert.equal(common, 1);
  assert.deepEqual(
    rows.map((row) => row.status),
    [
      "Same coding",
      "Different coding",
      "Different coding",
      "Only one coder",
      "Only one coder",
    ],
  );
  assert.equal(rows[2].sides[1][0].end, 12);
  const changed = structuredClone(next);
  changed.docs[0].text = "changed";
  assert.throws(() => guardCoding(next, changed), /unchanged/);
});
test("refuse changed text, incompatible codebooks and invalid return data", () => {
  const p = study(),
    copy = codingCopy(p, new Set(["a"]), {
      coding: false,
      allowNew: false,
      notes: false,
    });
  assert.throws(() => previewReturn(p, copy), /saved by a coder/);
  copy.assignment!.coder = person("Alex");
  copy.codes.push("Extra");
  assert.throws(() => checkTeam(copy), /fixed/);
  copy.codes.pop();
  copy.docs[0].text += "!";
  assert.throws(() => previewReturn(p, copy), /changed/);
  const next = importReturn(p, returned(p, []), "Sam");
  next.team!.returns[0].docs[0].marks.push({ start: 0, end: 999, code: 0 });
  assert.throws(() => checkTeam(next), /invalid coding range/);
});

test("notes can travel without existing coding and stay out of the recipient’s contributions", () => {
  const p = study(),
    settings = { coding: false, allowNew: true, notes: true };
  assert.throws(() => codingCopy(p, new Set(["a"]), settings), /all documents/);
  const copy = codingCopy(p, new Set(["a", "b"]), settings);
  assert.equal(copy.memos?.length, 1);
  assert.deepEqual(
    copy.docs[0].marks,
    p.docs[0].marks.filter((m) => "memo" in m),
  );
  assert.deepEqual(copy.docs[1].marks, []);
  copy.assignment!.coder = person("Alex");
  const result = previewReturn(p, copy);
  assert.deepEqual(result.docs[0].marks, []);
  assert.deepEqual(result.memos, []);
});
