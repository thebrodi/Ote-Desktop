import { mkdtemp, mkdir, writeFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";
import { zipSync, strToU8 } from "fflate";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
const zip = (data) =>
  zipSync(
    Object.fromEntries(Object.entries(data).map(([k, v]) => [k, strToU8(v)])),
  );
const file = (name, body) => ({
  name,
  mimeType: "application/octet-stream",
  buffer: Buffer.from(body),
});
const word = zip({
  "word/document.xml":
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Helsinki</w:t></w:r></w:p><w:p><w:r><w:t>Hyvää päivää</w:t></w:r></w:p></w:body></w:document>',
});
const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const xlsx = zip({
  "xl/workbook.xml":
    '<workbook xmlns="' +
    ns +
    '" xmlns:r="' +
    rel +
    '"><sheets><sheet name="People" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels":
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
    rel +
    '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  "xl/worksheets/sheet1.xml":
    '<worksheet xmlns="' +
    ns +
    '"><dimension ref="A1:B2"/><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>ID</t></is></c><c r="B1" t="inlineStr"><is><t>Age</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>E1</t></is></c><c r="B2" t="n"><v>32</v></c></row></sheetData></worksheet>',
});
const page = await browser.newPage({ viewport: { width: 1180, height: 780 } });
page.setDefaultTimeout(5000);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
try {
  await page.setContent("<p>Selectable passage</p>");
  const pdf = await page.pdf();
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        if (args.data) localStorage.data = args.data;
        if (cmd === "project")
          return { data: JSON.parse(localStorage.data), path: "Test.ote" };
      },
    };
  });
  await page.goto(server.resolvedUrls.local[0]);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const title = (name) => page.getByTitle(name, { exact: true }).click();
  const upload = async (files) => {
    await page
      .locator("aside")
      .first()
      .getByRole("button", { name: "Import", exact: true })
      .click();
    await page.locator("input[type=file]").first().setInputFiles(files);
    await page.locator(".preview, .issue").first().waitFor();
  };
  await click("New project");
  await click("Use unencrypted file");
  await upload([file("Legacy.txt", new Uint8Array([99, 97, 102, 233]))]);
  await page.getByLabel("Encoding for Legacy.txt").selectOption("windows-1252");
  await page.getByText("café", { exact: true }).waitFor();
  await click("Cancel");
  const revisions = zip({
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body><w:p><w:pPr><w:tabs><w:tab/></w:tabs></w:pPr>
        <w:moveFrom><w:r><w:t>co</w:t></w:r></w:moveFrom>
        <w:moveTo><w:r><w:t>co</w:t></w:r></w:moveTo>
        <w:r><w:noBreakHyphen/><w:t>operate</w:t><w:tab/>
          <w:txbxContent><w:p><w:r><w:t>BOX</w:t></w:r></w:p></w:txbxContent>
          <w:t>after</w:t><w:footnoteReference/><w:commentReference/>
        </w:r></w:p></w:body></w:document>`,
  });
  await upload([file("Revisions.docx", revisions)]);
  assert.equal(
    await page.locator(".preview-text").textContent(),
    "co‑operate\tBOXafter",
  );
  const notes = await page.locator(".issue").innerText();
  for (const note of [/tracked/i, /text boxes/i, /footnotes/i, /comments/i])
    assert.match(notes, note);
  await click("Cancel");
  await upload([
    file("One.docx", word),
    file("One.txt", "Helsinki\r\nHyvää päivää"),
    file("Reading.pdf", pdf),
    file("Survey.csv", 'ID,Group,Question 1\nE1,Library,"Hello, world 🌿"'),
  ]);
  assert.equal(await page.getByLabel("Include One.txt").isChecked(), false);
  await page.getByLabel("Code answers by question").check();
  await page.getByLabel("Destination folder").fill("Study / Intake");
  await click("Reading.pdf");
  await page.getByText("Selectable passage").waitFor();
  await click("Import selected");
  await page.locator("article").waitFor();
  assert.equal(
    await page.locator("article").textContent(),
    "Helsinki\nHyvää päivää",
  );
  await upload([file("Participants.xlsx", xlsx)]);
  await page.getByLabel("Map Age").selectOption("Number");
  await click("Import selected");
  await title("Favourite E1");
  await title("Favourites");
  assert.equal(await page.locator(".doc-title[draggable]").count(), 1);
  await click("Clear filters");
  await title("Filter documents");
  await page.getByLabel("Filter attribute").selectOption("Age");
  await page.getByLabel("Operator").selectOption("≥");
  await page.getByLabel("Filter value").fill("30");
  assert.equal(await page.locator(".doc-title[draggable]").count(), 1);
  await click("Clear filters");
  await title("New folder");
  await page.getByLabel("Folder name").fill("Reviewed");
  await click("Save");
  await page
    .locator('.doc-title[title="E1"]')
    .dragTo(page.locator('.doc-title[title="Reviewed"]'));
  await title("Manage document E1");
  assert.equal(await page.getByLabel("Folder path").inputValue(), "Reviewed");
  await page.getByLabel("Document name").fill("Interview");
  await click("Save");
  await page.reload();
  await click("Open project");
  await title("Interview");
  assert.equal(
    await page.locator(".passage em").textContent(),
    "Hello, world 🌿",
  );
  await title("Manage document Interview");
  await click("Remove document");
  await click("Remove");
  await page.getByTitle("Undo").click();
  await page.getByTitle("Manage document Interview").waitFor();
  await page.setViewportSize({ width: 850, height: 550 });
  await page.waitForFunction(
    () => document.querySelector("aside").clientWidth < 220,
  );
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(
      new File(["Plain text note"], "Note.md", { type: "text/markdown" }),
    );
    dt.items.add(new File(["Unsupported"], "Skip.abc"));
    document
      .querySelector("fieldset")
      .dispatchEvent(
        new DragEvent("drop", { bubbles: true, dataTransfer: dt }),
      );
  });
  await page.getByText("Skip.abc", { exact: false }).waitFor();
  await page.getByLabel("Include Note.md").waitFor();
  await click("Cancel");
  await click("Import");
  const folder = await mkdtemp(join(tmpdir(), "ote-test-"));
  await mkdir(join(folder, "Interviews"));
  const transcript = join(folder, "Interviews", "Elina.txt");
  await writeFile(
    transcript,
    "A fictional interview for the folder import test.",
  );
  try {
    await page.locator("input[webkitdirectory]").setInputFiles(folder);
    await page.getByLabel("Include Elina.txt").waitFor();
    await click("Import selected");
    await page
      .locator('.doc-title[title="' + basename(folder) + '/Interviews"]')
      .waitFor();
  } finally {
    await unlink(transcript);
    await rmdir(join(folder, "Interviews"));
    await rmdir(folder);
  }
  assert.deepEqual(errors, []);
  console.log(
    "Library passed including Word, PDF, CSV, XLSX, duplicate detection, filters, folders, coding links and undo",
  );
} catch (e) {
  console.error(
    (await page.locator("body").innerText()).slice(0, 1100),
    errors,
  );
  throw e;
} finally {
  await browser.close();
  server.httpServer.close();
}
