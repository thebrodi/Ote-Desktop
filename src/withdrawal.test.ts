import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import {
  codingCopy,
  importReturn,
  person,
  previewReturn,
} from "./collaboration";
import type { Project } from "./model";
import { archive } from "./reportData";
import { quotedCodes, withdrawalCopy } from "./withdrawal";

function fixture(): Project {
  return {
    codes: ["Code 1", "WITHDRAWN", "Topic"],
    history: [{ date: "today", event: "Removed WITHDRAWN" }],
    folders: ["WITHDRAWN", "Other"],
    docs: [
      {
        id: "gone",
        name: "WITHDRAWN",
        folder: "WITHDRAWN",
        participant: "WITHDRAWN",
        text: "WITHDRAWN words",
        marks: [{ start: 0, end: 9, code: 1 }],
        quotations: [
          {
            start: 0,
            end: 9,
            original: "WITHDRAWN",
            kind: "Illustrative",
            note: "WITHDRAWN",
            collection: "A",
          },
        ],
      },
      {
        id: "keep",
        name: "B",
        folder: "Other",
        text: "retained",
        marks: [{ start: 0, end: 8, code: 1 }],
      },
    ],
    memos: [
      {
        title: "Notes",
        folder: "",
        project: true,
        tags: "",
        id: "notes",
        body: {
          type: "doc",
          content: [
            {
              type: "evidence",
              attrs: {
                target: "gone",
                start: 0,
                end: 9,
                original: "WITHDRAWN",
              },
            },
            {
              type: "paragraph",
              content: [
                {
                  type: "reference",
                  attrs: { kind: "document", target: "gone" },
                },
                {
                  type: "reference",
                  attrs: { kind: "code", target: "WITHDRAWN" },
                },
              ],
            },
            {
              type: "evidence",
              attrs: { target: "keep", start: 0, end: 8, original: "retained" },
            },
          ],
        },
      },
    ],
    queries: [
      {
        name: "Saved",
        code: "WITHDRAWN",
        combine: "All",
        scope: "",
        conditions: [],
      },
    ],
  };
}
test("withdrawal copy clears history, empty folders, original memo excerpts and reviewed in vivo names", () => {
  const p = fixture();
  const original = structuredClone(p);
  const labels = quotedCodes(p, 0);
  assert.deepEqual([...labels], [[1, "Code 2"]]);
  const output = withdrawalCopy(p, 0, labels);
  assert.deepEqual(p, original);
  assert.deepEqual(output.docs, [p.docs[1]]);
  assert.deepEqual(output.folders, ["Other"]);
  assert.equal(output.queries![0].code, "Code 2");
  assert.equal(output.memos![0].body.content![2].attrs?.original, "retained");
  assert.doesNotMatch(JSON.stringify(output), /WITHDRAWN|gone/);
  for (const bytes of Object.values(unzipSync(archive(output))))
    assert.doesNotMatch(strFromU8(bytes), /WITHDRAWN/);
  assert.doesNotMatch(
    JSON.stringify(
      codingCopy(output, new Set(["keep"]), {
        coding: true,
        notes: true,
        allowNew: true,
      }),
    ),
    /WITHDRAWN/,
  );
});
test("withdrawal checks labels and lets only the owner detach an imported interview", () => {
  const p = fixture();
  assert.throws(() => withdrawalCopy(p, 0, new Map([[1, "Topic"]])), /unique/);
  const copy = codingCopy(p, new Set(["gone"]), {
    coding: false,
    allowNew: true,
    notes: false,
  });
  copy.assignment!.coder = person("Coder");
  const returned = importReturn(p, previewReturn(p, copy), "Owner");
  assert.throws(() => withdrawalCopy(copy, 0, new Map()), /read-only/);
  const clean = withdrawalCopy(returned, 0, quotedCodes(returned, 0));
  assert.equal(clean.team, undefined);
  assert.doesNotMatch(JSON.stringify(clean), /WITHDRAWN|gone/);
});

test("a withdrawal cleans every return and limits old copies even if they only contain surviving interviews", () => {
  const original = fixture();
  const settings = { coding: false, allowNew: true, notes: false };
  const old = codingCopy(original, new Set(["keep"]), settings);
  old.assignment!.coder = person("A");
  old.docs[0].marks = [
    { code: 1, start: 0, end: 4 },
    { memo: "WITHDRAWN", start: 0, end: 1 },
  ];
  old.memos = original.memos;
  old.details![0].definition = "WITHDRAWN";
  old.codes.push("WITHDRAWN example");
  old.docs[0].marks.push({ code: 3, start: 5, end: 8 });
  const first = importReturn(original, previewReturn(original, old), "Owner");
  const both = codingCopy(original, new Set(["keep", "gone"]), settings);
  both.assignment!.coder = person("B");
  both.docs[1].marks = [{ code: 1, start: 0, end: 4 }];
  const team = importReturn(first, previewReturn(first, both), "");
  const clean = withdrawalCopy(team, 0, quotedCodes(team, 0));
  assert.doesNotMatch(JSON.stringify(clean), /WITHDRAWN|gone/);
  assert.equal(clean.team!.returns.length, 2);
  assert.deepEqual(clean.team!.returns[0].codes, ["Code 2", "Unnamed code 1"]);
  assert.deepEqual(clean.team!.returns[1].codes, ["Code 2"]);
  assert.equal(clean.team!.returns[0].docs[0].marks.length, 2);
  assert.equal(clean.team!.returns[0].memos.length, 0);
  assert.equal(clean.team!.returns[1].docs.length, 1);
  assert.equal(old.codes[1], "WITHDRAWN");
  // The new copy contains no trace of the old label. An old coding-only
  // subset may arrive later, without a missing document to signal a skip.
  old.assignment!.coder = person("C");
  const late = previewReturn(clean, old);
  assert.equal(late.limited, true);
  assert.deepEqual(late.skipped, []);
  assert.doesNotMatch(
    JSON.stringify(importReturn(clean, late, "")),
    /WITHDRAWN|gone/,
  );
  const fresh = codingCopy(clean, new Set(["keep"]), settings);
  fresh.assignment!.coder = person("D");
  fresh.docs[0].marks.push({ memo: "new words", start: 0, end: 1 });
  assert.equal(previewReturn(clean, fresh).limited, false);
  assert.equal(previewReturn(clean, fresh).docs[0].marks.length, 1);
});
