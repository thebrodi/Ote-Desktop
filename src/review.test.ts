import test from "node:test";
import assert from "node:assert/strict";
import { activity } from "./activity";
import { decodeText } from "./textEncoding";
import { office } from "./office";
import { csv } from "./reportData";
test("activity names affected items without copying their text", () => {
  const before = {
    docs: [{ id: "a", name: "Interview", text: "private", marks: [] }],
    codes: [],
  };
  const after = { ...before, docs: [{ ...before.docs[0], text: "revised" }] };
  assert.equal(activity(before, after), "Transcript edit · Interview");
  assert.equal(
    activity(after, before, -1),
    "Undo · Transcript edit · Interview",
  );
  assert.equal(
    activity(before, { ...before, codes: ["Topic"] }),
    "Code creation · Topic",
  );
});
test("encoding errors and marked UTF-16", () => {
  for (const data of [
    [255, 254, 233, 0],
    [254, 255, 0, 233],
  ])
    assert.equal(decodeText(Uint8Array.from(data)).text, "é");
  assert.throws(
    () => decodeText(Uint8Array.of(233)),
    /Check the file encoding/,
  );
});
test("Office errors locate the source even with the document column hidden", () => {
  for (const format of ["docx", "xlsx"] as const)
    assert.throws(
      () => office([["Text"], ["ab\x07"]], format, () => "Interview"),
      /Interview.*Row 2.*Text.*U\+0007 at position 3/,
    );
});
test("CSV protects multiline dialogue", () =>
  assert.ok(csv([["-Hi\nHello"]]).includes("'-Hi")));
