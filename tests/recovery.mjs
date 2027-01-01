import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 850, height: 550 } });
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    const p = {
      docs: [],
      codes: ["One", "Two"],
      details: [null, 0].map((parent) => ({
        parent,
        color: "Rose",
        sets: ["Group"],
        definition: "Å",
        inclusion: "",
        exclusion: "",
        example: "",
      })),
    };
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, a) => {
        if (cmd === "project")
          return { path: "Study.ote", data: a.data ? JSON.parse(a.data) : p };
        if (cmd === "recovery")
          return a.action === "restore"
            ? { path: "Restored.ote", data: p, encrypted: false }
            : {
                folder: "Local",
                recent: [],
                copies: [
                  { path: "Study.ote", id: 1, created: 1, file: "Copy.ote" },
                ],
              };
        if (cmd === "export_report") {
          window.book = a.data;
          return true;
        }
        if (cmd === "save") window.saved = JSON.parse(a.data);
      },
    };
  });
  await page.goto(server.resolvedUrls.local[0]);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Recent & backups");
  await page.getByText(/Restore copy ·/).click();
  await click("Project");
  await click("Reports & archive");
  await page.getByLabel("Export format").selectOption("qdc");
  await click("Export QDC");
  await page.getByText("Saved", { exact: true }).last().waitFor();
  const buffer = Buffer.from(await page.evaluate(() => window.book));
  if (process.env.QDC_XSD)
    execFileSync("xmllint", ["--noout", "--schema", process.env.QDC_XSD, "-"], {
      input: buffer,
    });
  await page.getByText("Import a QDC codebook").click();
  await page
    .locator('input[accept=".qdc"]')
    .setInputFiles({ name: "test.qdc", mimeType: "application/xml", buffer });
  await click("Add 2 codes");
  const saved = await page.evaluate(() => window.saved);
  assert.deepEqual(saved.codes, ["One", "Two", "One (2)", "Two (2)"]);
  assert.equal(saved.details[3].parent, 2);
  assert.deepEqual(saved.details[3].sets, ["Group"]);
  assert.equal(saved.history.length, 1);
  console.log("Restore, QDC and history passed");
} finally {
  await browser.close();
  server.httpServer.close();
}
