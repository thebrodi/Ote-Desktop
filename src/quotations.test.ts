import test from "node:test";
import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";
import read from "read-excel-file/node";
import { edit, type Project, type Quotation } from "./model";
import { changeQuote, entries, table } from "./quotations";
import { office } from "./office";
const q: Quotation = {
  collection: "Draft",
  start: 3,
  end: 8,
  original: "A & B",
  kind: "Illustrative",
  note: "=1+1",
};
const p: Project = {
  codes: ["Topic"],
  docs: [
    {
      name: "Private",
      participant: "007",
      text: "🌱 A & B!",
      marks: [
        { code: 0, start: 3, end: 4 },
        { memo: "Private", start: 4, end: 8 },
      ],
      quotations: [q],
    },
  ],
};
test("quotation anchors follow edits and preserve deleted evidence", () => {
  const d = p.docs[0];
  const moved = edit(d, "Added " + d.text).doc;
  assert.equal(moved.quotations![0].start, 9);
  assert.deepEqual(
    table({ ...p, docs: [moved] }, entries({ ...p, docs: [moved] }), [
      "Codes",
    ])[1],
    ["A & B", "Illustrative", "Topic"],
  );
  for (const text of ["🌱 revised!", "🌱 !"]) {
    const changed = { ...p, docs: [edit(d, text).doc] };
    assert.equal(entries(changed)[0].q.original, q.original);
    assert.throws(() => table(changed, entries(changed), []), /Review/);
  }
});
test("collections are independent and removing a quotation preserves codes", () => {
  assert.throws(() => changeQuote(p, 0, undefined, { ...q }), /already/);
  const second = changeQuote(p, 0, undefined, { ...q, collection: "Other" });
  assert.equal(entries(second).length, 2);
  const removed = changeQuote(second, 0, q);
  assert.equal(entries(removed).length, 1);
  assert.deepEqual(removed.docs[0].marks, p.docs[0].marks);
});
test("Office packages omit hidden metadata and keep identifiers and formula-like notes literal", async () => {
  const rows = table(p, entries(p), []);
  assert.deepEqual(rows[1], ["A & B", "Illustrative"]);
  const xml = strFromU8(unzipSync(office(rows, "docx"))["word/document.xml"]);
  assert.match(xml, /A &amp; B/);
  assert.doesNotMatch(xml, /Private|Draft|007|Topic|=1/);
  const full = table(p, entries(p), ["Participant", "Note"]);
  const [sheet] = await read(Buffer.from(office(full, "xlsx")));
  assert.deepEqual(sheet.data, full);
  assert.throws(() => office([["X"], ["a".repeat(32768)]], "xlsx"), /Excel/);
});
