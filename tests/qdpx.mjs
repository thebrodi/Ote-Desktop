import { chromium } from "playwright";
import { preview } from "vite";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 850, height: 550 } });
page.setDefaultTimeout(4500);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const original = {
  codes: ["Parent & group", "Child"],
  details: ["Rose", "Blue"].map((color, i) => ({
    color,
    parent: i ? 0 : null,
    definition: "abc <def>",
    inclusion: "",
    exclusion: "",
    example: "",
    sets: ["Test set"],
  })),
  docs: [
    {
      id: "a",
      name: "Test <1>",
      participant: "007",
      group: "North, West",
      attributes: [
        { name: "Age", type: "Number", value: "23" },
        { name: "Key", type: "Text", value: "003" },
      ],
      text: "🌱 Hyvää\n東京!",
      marks: [
        { code: 0, start: 0, end: 8 },
        { code: 1, start: 3, end: 8 },
        { code: 0, start: 3, end: 8 },
        { memo: "A & B", start: 3, end: 8 },
        { code: 1, start: 9, end: 10 },
      ],
    },
  ],
  memos: [
    {
      id: "m",
      project: true,
      tags: "",
      folder: "",
      title: "Test memo",
      body: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "A note" }] },
          {
            type: "evidence",
            attrs: { target: "a", start: 3, end: 8, original: "Hyvää" },
          },
        ],
      },
    },
  ],
};
try {
  await page.addInitScript((p) => {
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        if (cmd === "export_qdpx") {
          window.archive = args.data;
          return true;
        }
        if (cmd === "project") {
          if (args.data) window.loaded = JSON.parse(args.data);
          return { path: "test.ote", data: window.loaded || p };
        }
      },
    };
  }, original);
  await page.goto(server.resolvedUrls.local[0]);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const exchange = async () => {
    const menu = page.getByRole("button", { name: "Project", exact: true });
    if (await menu.isVisible()) await menu.click();
    await page.getByTitle("REFI-QDA Project (.qdpx)").click();
  };
  const upload = (buffer) =>
    page.locator(".exchange input[type=file]").setInputFiles({
      name: "test.qdpx",
      mimeType: "application/zip",
      buffer: Buffer.from(buffer),
    });
  await click("Open project");
  await exchange();
  await click("Export current project");
  await click("Save QDPX");
  const archive = new Uint8Array(await page.evaluate(() => window.archive));
  const files = unzipSync(archive);
  assert(Object.keys(files).some((path) => path.startsWith("sources/")));
  const xml = strFromU8(files["project.qde"]);
  assert.match(xml, /startPosition="2" endPosition="6"/);
  if (process.env.REFI_XSD)
    execFileSync(
      "xmllint",
      ["--noout", "--schema", process.env.REFI_XSD, "-"],
      { input: xml },
    );
  await exchange();
  await upload(archive);
  await page
    .getByText("1 document · 2 codes · 4 assignments · 1 annotation · 1 memo")
    .waitFor();
  await click("Save as Ote project");
  await click("Use unencrypted file");
  const p = await page.evaluate(() => window.loaded);
  assert.deepEqual(p.codes, original.codes);
  assert.deepEqual(p.details, original.details);
  const d = p.docs[0];
  for (const field of ["text", "name", "participant", "group", "attributes"])
    assert.deepEqual(d[field], original.docs[0][field]);
  for (const m of original.docs[0].marks)
    assert(
      d.marks.some(
        (x) =>
          x.start === m.start &&
          x.end === m.end &&
          x.memo === m.memo &&
          x.code === m.code,
      ),
    );
  assert.equal(p.memos[0].project, true);
  assert.equal(p.memos[0].body.content.at(-1).attrs.original, "Hyvää");
  assert.equal(p.memos[0].body.content.length, 2);
  await exchange();
  await click("Export current project");
  await page.getByLabel("End position").selectOption("exclusive");
  await click("Save QDPX");
  const second = new Uint8Array(await page.evaluate(() => window.archive));
  await exchange();
  await upload(second);
  await click("Save as Ote project");
  await click("Use unencrypted file");
  const again = await page.evaluate(() => window.loaded);
  assert.deepEqual(again.docs[0].marks, d.marks);
  assert.equal(again.memos[0].body.content.length, 2);
  const other = xml
    .replace('origin="Ote 0.1"', 'origin="Test fixture"')
    .replace(/endPosition="\d+"/, 'endPosition="99999"');
  await exchange();
  await upload(zipSync({ ...files, "project.qde": strToU8(other) }));
  await page.getByText(/skipped invalid range/).waitFor();
  assert(
    await page
      .getByRole("button", { name: "Save as Ote project" })
      .isDisabled(),
  );
  await page.getByLabel("End position").selectOption("exclusive");
  await page.getByRole("checkbox").check();
  await click("Back");
  const fixture =
    '<Project xmlns="urn:QDA-XML:project:1.0" name="Independent"><CodeBook><Codes><Code name="A" guid="00000000-0000-0000-0000-000000000001" isCodable="true"/></Codes></CodeBook><Sources><TextSource guid="00000000-0000-0000-0000-000000000002" plainTextPath="internal://sample.txt" name="Test"><PlainTextSelection guid="00000000-0000-0000-0000-000000000003" startPosition="3" endPosition="6"><Coding guid="00000000-0000-0000-0000-000000000004"><CodeRef targetGUID="00000000-0000-0000-0000-000000000001"/></Coding></PlainTextSelection></TextSource><TextSource guid="00000000-0000-0000-0000-000000000005" name="Offline" plainTextPath="absolute:///outside.txt"/></Sources></Project>';
  const duplicated = fixture.replace(
    /<Coding .*?<\/Coding>/,
    (coding) => coding + coding.replace("000004", "000006"),
  );
  if (process.env.REFI_XSD)
    execFileSync(
      "xmllint",
      ["--noout", "--schema", process.env.REFI_XSD, "-"],
      { input: duplicated },
    );
  await upload(
    zipSync({
      "custom.qde": strToU8(duplicated),
      "sources/sample.txt": strToU8("🌱\r\nword!"),
    }),
  );
  await page.getByText(/Offline — skipped/).waitFor();
  await page.getByText(/Duplicate code assignments combined: 1/).waitFor();
  assert.equal(
    await page.locator(".exchange-passages mark").innerText(),
    "word",
  );
  await page.getByRole("checkbox").check();
  await click("Save as Ote project");
  await click("Use unencrypted file");
  const imported = await page.evaluate(() => window.loaded);
  assert.equal(imported.docs[0].text, "🌱\nword!");
  assert.deepEqual(imported.docs[0].marks, [{ start: 3, end: 7, code: 0 }]);
  await exchange();
  await upload(
    zipSync({ "project.qde": strToU8("<!DOCTYPE Project><Project/>") }),
  );
  await page.getByText(/Unsupported XML declaration/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "QDPX passed XML and archive checks, Unicode, nested codes, shared passages, notes, attributes, cases, sets and invalid offsets",
  );
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(0, 800), errors);
  throw e;
} finally {
  await browser.close();
  server.httpServer.close();
}
