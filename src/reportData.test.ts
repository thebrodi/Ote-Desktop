import test from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import { office } from "./office";
import { archive, csv } from "./reportData";
import { words } from "./analysis";
import { xmlText } from "./archive";
test("archival links, multilingual text and literal spreadsheet cells", () => {
  const p = {
    docs: [
      {
        id: "sample",
        name: "One",
        marks: [{ start: 0, end: 2, code: 0 }],
        text: "🌱",
      },
    ],
    codes: ["Topic"],
  };
  const zip = unzipSync(archive(p));
  assert.deepEqual(JSON.parse(strFromU8(zip["project.json"])), p);
  assert.match(
    strFromU8(zip["Coded passages.csv"]),
    /🌱,Topic,One,,0,2,🌱,,sample,0/,
  );
  assert.match(csv([["=value"]]), /'=value/);
  const sheet = unzipSync(office([Array(27).fill("Heading")], "xlsx"));
  assert.match(strFromU8(sheet["xl/worksheets/sheet1.xml"]), /AA1/);
});
test("normalised stopwords and XML input policy", () => {
  assert.equal(
    words([{ j: 0, doc: { text: "Å", marks: [], name: "One" } }], "A\u030A")
      .length,
    0,
  );
  assert.throws(
    () => xmlText(new TextEncoder().encode("<!DOCTYPE example>")),
    /declaration/,
  );
});
