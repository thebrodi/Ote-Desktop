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
  affectedReturns,
  detachSource,
  removeReturn,
  protectedSource,
} from "./collaboration";
import { activity } from "./activity";
import { exportWarnings } from "./qdpx";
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

const settings = { coding: false, allowNew: true, notes: false };

test("a partial return keeps only exact matches, skips changed and missing sources, and serializes no skipped metadata", () => {
  const base = study();
  base.docs.push(
    { id: "legacy-2", name: "WITHHELD filename", text: "same", marks: [] },
    { id: "c", name: "Changed", text: "WITHHELD words", marks: [] },
  );
  const copy = codingCopy(base, new Set(["a", "b", "legacy-2", "c"]), settings);
  copy.assignment!.coder = person("Alex");
  copy.codes.push("WITHHELD new label");
  copy.details![0].definition = "WITHHELD definition";
  copy.memos = [memo];
  copy.docs[0].marks = [
    { memo: "WITHHELD", start: 0, end: 1 },
    { code: 2, start: 4, end: 7 },
    { code: 0, start: 0, end: 3 },
  ];
  copy.docs[1].name = "WITHHELD interview";
  copy.docs[1].marks = [{ code: 1, start: 0, end: 1 }];
  const p = {
    codes: base.codes,
    docs: [
      base.docs[0],
      { ...base.docs[2], name: "renamed" },
      { ...base.docs[3], text: "redacted" },
    ],
  };
  const r = previewReturn(p, copy);
  assert.deepEqual(
    r.skipped.map((d) => d.reason),
    ["missing", "changed", "changed"],
  );
  assert.deepEqual(r.codes, ["Unnamed code 1", "A"]);
  assert.deepEqual(r.docs, [
    {
      id: "a",
      marks: [
        { code: 0, start: 4, end: 7 },
        { code: 1, start: 0, end: 3 },
      ],
    },
  ]);
  assert.equal(r.differences[0].coder, "WITHHELD definition");
  const next = importReturn(p, r, "Owner");
  assert.doesNotMatch(
    JSON.stringify(next),
    /WITHHELD|Secret body|skipped|differences/,
  );
  assert.equal(compareCoders(next, 0, 1).common, 1);
  copy.assignment!.coder = person("Alex");
  const second = importReturn(next, previewReturn(next, copy), "");
  assert.deepEqual(
    compareCoders(second, 1, 2).rows.map((r) => r.status),
    ["Same coding", "Different coding"],
  );
  copy.docs[1].marks[0].end = 100;
  assert.throws(() => previewReturn(p, copy), /invalid coding range/);
});

test("detach every linked layer on an owner edit or removal and restore the whole snapshot on Undo", () => {
  const p = study(),
    copy = codingCopy(p, new Set(["a", "b"]), settings);
  copy.assignment!.coder = person("Alex");
  copy.docs[0].marks = [{ code: 0, start: 0, end: 3 }];
  copy.docs[1].marks = [
    { code: 0, start: 0, end: 6 },
    { memo: "still here", start: 0, end: 6 },
  ];
  copy.memos = [
    {
      ...memo,
      body: {
        type: "doc",
        content: [
          {
            type: "evidence",
            attrs: { target: "a", start: 0, end: 3, original: "One" },
          },
        ],
      },
    },
  ];
  const first = importReturn(p, previewReturn(p, copy), "Owner");
  const single = returned(p, []);
  const team: Project = JSON.parse(
    JSON.stringify(importReturn(first, single, "")),
  );
  assert.equal(affectedReturns(team, p.docs[0]).length, 2);
  assert.equal(protectedSource(team, p.docs[0]), false);
  assert.throws(() => detachSource(copy, copy.docs[0]), /read-only/);
  const next = detachSource(team, p.docs[0]);
  const edited = {
    ...next,
    docs: [{ ...p.docs[0], text: "Two two three four five" }, p.docs[1]],
  };
  const removed = { ...next, docs: [p.docs[1]] };
  for (const candidate of [edited, removed]) {
    guardCoding(team, candidate);
    guardCoding(candidate, team, true);
    assert.equal(candidate.team!.returns.length, 1);
    assert.deepEqual(candidate.team!.returns[0].docs, [
      { id: "b", marks: copy.docs[1].marks },
    ]);
    assert.doesNotMatch(JSON.stringify(candidate.team), /One/);
    assert.equal(compareCoders(candidate, 0, 1).common, 1);
  }
  assert.equal(team.team!.returns.length, 2);
  assert.throws(
    () => guardCoding(copy, { ...copy, docs: removed.docs }, true),
    /unchanged/,
  );
});

test("an explicit replacement follows coder ID and order across reopen, then removal keeps the other same-name coder", () => {
  const p = study(),
    copy = codingCopy(p, new Set(["a"]), settings);
  copy.assignment!.coder = person("Alex");
  copy.docs[0].marks = [{ start: 0, end: 3, code: 0 }];
  const first = importReturn(p, previewReturn(p, copy), "Owner");
  const second = returned(p, [], "b");
  const team: Project = JSON.parse(
    JSON.stringify(importReturn(first, second, "")),
  );
  team.team!.returns[0].docs[0].marks = [{ code: 0, end: 3, start: 0 }];
  assert.throws(() => previewReturn(team, copy), /already imported/);
  copy.docs[0].marks.push({ start: 4, end: 7, code: 1 });
  const preview = previewReturn(team, copy);
  assert.equal(preview.replacing, 0);
  assert.throws(() => importReturn(team, preview, ""), /already imported/);
  const replaced = importReturn(team, preview, "", true);
  assert.deepEqual(people(replaced), people(team));
  assert.equal(replaced.team!.returns[0].docs[0].marks.length, 2);
  assert.equal(activity(team, replaced), "Coding replacement · Alex");
  assert.equal(
    activity(replaced, structuredClone(team), -1),
    "Undo · Coding replacement · Alex",
  );
  const remaining = removeReturn(replaced, preview.coder.id);
  assert.equal(activity(replaced, remaining), "Coding return removal · Alex");
  assert.equal(
    activity(remaining, structuredClone(replaced), -1),
    "Undo · Coding return removal · Alex",
  );
  assert.equal(remaining.team!.returns.length, 1);
  assert.equal(remaining.team!.returns[0].coder.id, second.coder.id);
  assert.throws(() => removeReturn(remaining, remaining.team!.owner.id));
  const alone = removeReturn(remaining, second.coder.id);
  assert.equal(alone.team, undefined);
  checkTeam(JSON.parse(JSON.stringify(alone)));
  assert.equal(alone.docs, team.docs);
});

test("the preview discloses rule differences, local quotations and QDPX omissions", () => {
  const p = study(),
    copy = codingCopy(p, new Set(["a"]), settings);
  copy.assignment!.coder = person("Jo");
  copy.docs[0].quotations = p.docs[0].quotations;
  Object.assign(copy.details![0], {
    definition: "Topic B",
    inclusion: "Sometimes",
    exclusion: "Only weekends",
  });
  const preview = previewReturn(p, copy);
  assert.equal(preview.quotations, 1);
  assert.deepEqual(
    preview.differences.map((x) => x.field),
    ["definition", "inclusion", "exclusion"],
  );
  assert.equal(preview.differences[0].owner, "Topic");
  const stored = importReturn(p, preview, "Owner");
  assert.doesNotMatch(
    JSON.stringify(stored.team),
    /quotations|differences|Secret/,
  );
  assert.ok(exportWarnings(stored).some((x) => x.includes("coder returns")));
  assert.ok(exportWarnings(p).every((x) => !x.includes("coder returns")));
  assert.equal(details(stored, 0).definition, "Topic");
});

test("notes included in a copy keep valid excerpts and omit removed or changed wording at any depth", () => {
  const p = study();
  const cite = (target: string, original: string) => ({
    type: "evidence",
    attrs: { target, start: 0, end: 3, original },
  });
  p.memos = [
    {
      ...memo,
      body: {
        type: "doc",
        content: [
          {
            type: "blockquote",
            content: [
              cite("a", "One"),
              cite("a", "STALE"),
              cite("REMOVED", "STALE"),
            ],
          },
        ],
      },
    },
  ];
  const copy = codingCopy(p, new Set(["a", "b"]), { ...settings, notes: true });
  assert.doesNotMatch(JSON.stringify(copy), /STALE|REMOVED/);
  assert.match(JSON.stringify(copy.memos), /One/);
  assert.match(JSON.stringify(p), /STALE/);
  assert.deepEqual(copy.assignment!.memoIds, ["memo"]);
});

test("a partial replacement discloses earlier coding that would be lost and never attaches to altered text", () => {
  const p = study(),
    copy = codingCopy(p, new Set(["a", "b"]), settings);
  copy.assignment!.coder = person("Rae");
  copy.docs[0].marks = [{ code: 0, start: 0, end: 3 }];
  copy.docs[1].marks = [{ code: 0, start: 0, end: 6 }];
  const imported = importReturn(p, previewReturn(p, copy), "Owner");
  copy.docs[0].text = "Altered transcript";
  const review = previewReturn(imported, copy);
  assert.deepEqual(review.displaced, ["First"]);
  assert.deepEqual(review.skipped, [{ name: "First", reason: "changed" }]);
  assert.deepEqual(
    review.docs.map((d) => d.id),
    ["b"],
  );
  assert.equal(imported.team!.returns[0].docs.length, 2);
  const corrected = importReturn(imported, review, "", true);
  assert.equal(compareCoders(corrected, 0, 1).common, 1);
  assert.doesNotMatch(
    JSON.stringify(corrected.team),
    /Altered|First|displaced/,
  );
});
