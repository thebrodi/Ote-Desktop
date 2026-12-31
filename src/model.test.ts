import test from "node:test";
import assert from "node:assert/strict";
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
