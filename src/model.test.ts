import test from "node:test";
import assert from "node:assert/strict";
import { recordReplacement } from "./changes";
import { pieces, edit } from "./model";
const d = {
  name: "test",
  text: "Ä 🌱\nhello!",
  marks: [
    { code: 0, start: 2, end: 6 },
    { memo: "note", start: 5, end: 10 },
  ],
};
test("overlap, Unicode and newline roundtrip", () => {
  const parts = pieces(JSON.parse(JSON.stringify(d)));
  assert.equal(parts.map((p) => p.text).join(""), d.text);
  assert.equal(parts.find((p) => p.marks.length === 2)?.text, "h");
});
test("unrelated insertion preserves both anchors", () => {
  const { doc, affected } = edit(d, "Hi " + d.text);
  assert.equal(affected, 0);
  assert.deepEqual(
    doc.marks.map((m) => doc.text.slice(m.start, m.end)),
    ["🌱\nh", "hello"],
  );
});
test("changes within and across passages", () => {
  assert.equal(edit(d, d.text.replace("hello", "heLlo")).affected, 1);
  assert.equal(edit(d, "Ä !").removed, 2);
});
test("two anonymisations leave all sixty intervening passages intact", () => {
  const lines = Array.from({ length: 60 }, (_, n) => "Paragraph " + n + " 🌱");
  const text = ["Maria began.", ...lines, "Maria ended."].join("\n");
  const marks = lines.map((s, code) => ({
    start: text.indexOf(s),
    end: text.indexOf(s) + s.length,
    code,
  }));
  const result = edit(
    { name: "Interview", text, marks },
    text.replaceAll("Maria", "P7"),
  );
  assert.equal(result.affected, 0);
  assert.deepEqual(
    result.doc.marks.map((m) => result.doc.text.slice(m.start, m.end)),
    lines,
  );
});
test("same-line edits keep annotations, saved quotations and memo evidence in place", () => {
  const text = "Anna 🌿 I felt alone. 🌱 Anna";
  const original = "I felt alone.";
  const start = text.indexOf(original),
    range = { start, end: start + original.length };
  const quotation = {
    ...range,
    original,
    collection: "Draft",
    note: "",
    kind: "Illustrative" as const,
  };
  const result = edit(
    {
      id: "a",
      name: "One",
      text,
      marks: [{ ...range, memo: "Annotation" }],
      quotations: [quotation],
    },
    text.replaceAll("Anna", "[P11]").replace("🌿", "🍁"),
    [
      {
        id: "memo",
        folder: "",
        tags: "",
        title: "Draft",
        project: true,
        body: {
          type: "doc",
          content: [
            { type: "evidence", attrs: { ...range, target: "a", original } },
          ],
        },
      },
    ],
  );
  assert.equal(result.affected, 0);
  for (const link of [
    result.doc.marks[0],
    result.doc.quotations![0],
    result.memos![0].body.content![0].attrs!,
  ]) {
    assert.equal(result.doc.text.slice(link.start, link.end), original);
  }
});
test("review shows the final words after multiple changes in a single link", () => {
  const text = "One two three four";
  const result = edit(
    { name: "d", text, marks: [{ start: 0, end: text.length, code: 0 }] },
    "One 2 three 4",
  );
  assert.equal(result.affected, 1);
  assert.equal(result.previews[0].before, text);
  assert.equal(result.previews[0].after, "One 2 three 4");
});
test("a replacement that shares letters retains its new ending", () => {
  const d = {
    name: "d",
    text: "Anna felt alone. Anna left.",
    marks: [{ code: 0, start: 5, end: 15 }],
  };
  assert.equal(
    edit(d, "Anna felt lonely. Anna left.").previews[0].after,
    "felt lonely",
  );
});

test("numbered pseudonyms, neighbouring names, punctuation and Unicode stay inside their own links", () => {
  const text = "🌱 Dr. Smith Li Anna-Liisa met Tapani Virtanen.\nLi went home.";
  const next =
    "🌱 [P1] Interviewee 12 P7 met Participant 1.\nInterviewee 12 went home.";
  const passages = [
    ["Dr. Smith", "[P1]"],
    ["Li", "Interviewee 12"],
    ["Anna-Liisa", "P7"],
    ["Li Anna-Liisa", "Interviewee 12 P7"],
    ["met", "met"],
    ["Tapani Virtanen", "Participant 1"],
    ["Tapani Virtanen.\nLi", "Participant 1.\nInterviewee 12"],
    ["went home.", "went home."],
  ];
  const marks = passages.map(([s], code) => ({
    start: text.indexOf(s),
    end: text.indexOf(s) + s.length,
    code,
  }));
  const r = edit({ name: "Example", text, marks }, next);
  assert.equal(r.removed, 0);
  assert.equal(r.affected, 6);
  assert.deepEqual(
    r.doc.marks.map((m) => next.slice(m.start, m.end)),
    passages.map((p) => p[1]),
  );
});

test("a reused pseudonym between a removal and insertion goes to review even if the spelling still matches", () => {
  const text =
    "Helsinki city Maria city asked well alone Anna-Liisa was I Tapani Virtanen me.";
  const start = text.indexOf("Maria");
  const next =
    "Maria city P7 city asked well alone Anonymous Person was I P7 me.";
  const d = {
    name: "Notes",
    text,
    marks: [{ start, end: start + 5, code: 0 }],
  };
  const proposed = edit(d, next);
  assert.equal(proposed.previews[0].before, "Maria");
  const fixed = edit(
    d,
    next,
    undefined,
    new Map([[0, { start: 11, end: 13 }]]),
  );
  assert.equal(fixed.previews[0].after, "P7");
  assert.deepEqual(fixed.doc.marks, [{ code: 0, start: 11, end: 13 }]);
});

test("a researcher can correct individual proposed deletions and restore a coding, annotation or quotation", () => {
  const text = "🌱 Anna spoke",
    span = { start: 3, end: 7 };
  const d = {
    id: "a",
    name: "A",
    text,
    marks: [
      { ...span, code: 0 },
      { ...span, memo: "Annotation" },
    ],
    quotations: [
      {
        ...span,
        original: "Anna",
        kind: "Illustrative" as const,
        note: "",
        collection: "A",
      },
    ],
  };
  const next = "🌱 spoke";
  const memo = {
    id: "m",
    folder: "",
    project: true,
    tags: "",
    title: "A",
    body: {
      type: "doc",
      content: [
        { type: "evidence", attrs: { ...span, original: "Anna", target: "a" } },
      ],
    },
  };
  assert.equal(edit(d, next, [memo]).removed, 2);
  const fixed = edit(
    d,
    next,
    [memo],
    new Map([0, 1, 2, 3].map((i) => [i, { start: 3, end: 8 }])),
  );
  assert.equal(fixed.removed, 0);
  assert.deepEqual(
    fixed.previews.map((p) => p.after),
    Array(4).fill("spoke"),
  );
  assert.equal(fixed.doc.quotations![0].original, "Anna");
  assert.equal(fixed.memos![0].body.content![0].attrs!.original, "Anna");
  assert.throws(
    () => edit(d, next, [memo], new Map([[0, { start: 1, end: 3 }]])),
    /complete passage/,
  );
});

test("selected occurrences are exact even when a pseudonym already belongs to someone else", () => {
  const text = "🌱 Anna Maria Anna.";
  const d = {
    name: "A",
    text,
    marks: [
      { code: 0, start: 3, end: 7 },
      { code: 1, start: 8, end: 13 },
      { code: 2, start: 14, end: 18 },
    ],
  };
  const a = "🌱 Anna P Anna.";
  const b = "🌱 Anna P7 Anna.";
  const c = "🌱 Maria P7 Anna.";
  let recorded = recordReplacement([], { start: 8, end: 13 }, text, a);
  recorded = recordReplacement(recorded, { start: 9, end: 9 }, a, b);
  recorded = recordReplacement(recorded, { start: 3, end: 7 }, b, c);
  const r = edit(d, c, undefined, undefined, recorded);
  assert.deepEqual(
    r.doc.marks.map((m) => c.slice(m.start, m.end)),
    ["Maria", "P7", "Anna"],
  );
  assert.equal(r.affected, 2);
  assert.equal(
    recordReplacement([], { start: 0, end: text.length }, text, c),
    undefined,
  );
  assert.equal(recordReplacement([], { start: 3, end: 7 }, text, a), undefined);
});

test("deleting one of two identical words reviews both possible occurrences unless the editor captured which one", () => {
  const text = "Lee Lee.",
    next = "Lee.";
  const d = {
    name: "A",
    text,
    marks: [
      { code: 0, start: 0, end: 3 },
      { code: 1, start: 4, end: 7 },
    ],
  };
  assert.equal(edit(d, next).affected, 2);
  const recorded = recordReplacement([], { start: 0, end: 4 }, text, next);
  const r = edit(d, next, undefined, undefined, recorded);
  assert.deepEqual(r.doc.marks, [{ code: 1, start: 0, end: 3 }]);
});
