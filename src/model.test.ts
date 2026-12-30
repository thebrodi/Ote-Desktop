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
