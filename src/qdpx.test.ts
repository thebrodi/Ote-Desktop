import test from "node:test";
import assert from "node:assert/strict";
import { offsets, exportWarnings, exclusiveEnd } from "./qdpx";

test("QDPX maps sparse Unicode boundaries without splitting surrogate pairs", () => {
  const text = "Å🌱\n日本語";
  const forward = offsets(text, new Set([0, 1, 2, 3, 7]), true);
  assert.equal(forward.has(2), false);
  assert.deepEqual(
    [...forward],
    [
      [0, 0],
      [1, 1],
      [3, 2],
      [7, 6],
    ],
  );
  const reverse = offsets(text, new Set(forward.values()));
  for (const [a, b] of forward) assert.equal(reverse.get(b), a);
});
test("exchange preview reports losses affecting documents and memos", () => {
  const issues = exportWarnings({
    docs: [{ name: "A", folder: "Intake", text: "X", marks: [] }],
    codes: [],
    memos: [
      {
        id: "1",
        title: "Draft",
        folder: "",
        project: false,
        tags: "",
        body: {
          type: "doc",
          content: [
            {
              type: "evidence",
              attrs: { original: "Lost", target: "missing", start: 0, end: 4 },
            },
          ],
        },
      },
    ],
  });
  assert(issues.some((s) => s.includes("A — folder")));
  assert(issues.some((s) => s.includes("Draft — a changed")));
});
test("automatic end positions use only verified exporter versions", () => {
  for (const origin of [
    "ATLAS.ti for Windows 9.1.3.0",
    "MAXQDA 2020 (Release 20.2.1)",
    "NVivo for Windows 20.1",
    "Ote 0.1 (exclusive)",
  ])
    assert(exclusiveEnd(origin));
  for (const origin of [
    "ATLAS.ti",
    "NVivo for Windows 20.10",
    "MAXQDA 2024",
    "Ote 0.1",
    "",
  ])
    assert(!exclusiveEnd(origin));
});
