import { test } from "node:test";
import assert from "node:assert/strict";
import {
  moveFolder,
  folders,
  matches,
  mapSheet,
  mergeImport,
  identify,
  validAttribute,
  type Sheet,
} from "./documents";
import { column, hits } from "./comparison";
const doc = {
  name: "A",
  participant: "S",
  folder: "Field/Interviews",
  group: "East, Online",
  text: "Hi",
  marks: [{ code: 0, start: 0, end: 2 }],
};
const p = identify({ codes: ["Hi"], docs: [doc, { ...doc, name: "B" }] });
test("folder moves and group queries keep their original assignments", () => {
  const next = moveFolder(p, "Field", "Phase 1/Field");
  assert.deepEqual(folders(next), [
    "Phase 1",
    "Phase 1/Field",
    "Phase 1/Field/Interviews",
  ]);
  assert.throws(() => moveFolder(p, "Field", "Field/Child"));
  assert.equal(
    hits(next, { ...column(1, "Hi"), source: "group:Online" }).length,
    2,
  );
  assert.equal(
    hits(
      { ...next, docs: next.docs.slice(1) },
      { ...column(2, "Hi"), source: "doc:legacy-0" },
    ).length,
    0,
  );
});
const sheet: Sheet = {
  title: "people",
  rows: [
    ["Participant", "Age", "Consent", "Date"],
    ["S", "20", "Yes", "2026-03-04"],
    ["N", "bad", "No", "2026-02-28"],
  ],
  roles: ["Participant ID", "Number", "Boolean", "Date"],
  structural: false,
  update: true,
  folder: "",
};
test("metadata updates every matching interview, reports invalid rows and preserves coding", () => {
  const { entries, errors } = mapSheet(p, sheet);
  assert.equal(entries.length, 2);
  assert.equal(errors.length, 1);
  const d = mergeImport(p, entries).docs[1];
  assert.deepEqual(d.marks, doc.marks);
  assert.ok(matches(d, "Age", "≥", "9"));
  assert.ok(matches(d, "Consent", "=", "true"));
  assert.ok(matches(d, "Date", "≤", "2026-04-04"));
  assert.equal(
    validAttribute({ name: "Date", type: "Date", value: "2026-02-31" }),
    false,
  );
});
test("question coding is optional and excludes question headings", () => {
  const survey: Sheet = {
    ...sheet,
    update: false,
    rows: [
      ["ID", "Arrival", "Work"],
      ["Y", "🌱", "café"],
    ],
    roles: ["Participant ID", "Answer", "Answer"],
  };
  assert.equal(mapSheet(p, survey).entries[0].doc.marks.length, 0);
  const next = mergeImport(
    p,
    mapSheet(p, { ...survey, structural: true }).entries,
  );
  assert.deepEqual(next.codes, ["Hi", "Arrival", "Work"]);
  assert.equal(hits(next, column(0, "Work"))[0].text, "café");
});
