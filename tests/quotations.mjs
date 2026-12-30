import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1180, height: 780 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.setDefaultTimeout(4500);
try {
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        if (cmd === "export_quotations") {
          window.exported = args;
          return true;
        }
        if (cmd === "print_document") return;
        if (args.data) localStorage.data = args.data;
        if (cmd === "project")
          return { data: JSON.parse(localStorage.data), path: "Library.ote" };
      },
    };
  });
  await page.goto(server.resolvedUrls.local[0]);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const byLabel = (name) => page.getByLabel(name, { exact: true });
  await click("Try a sample comparison");
  async function select(start, end) {
    await page.locator("article").evaluate(
      (el, [a, b]) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const r = new Range();
        while (walker.nextNode()) {
          const n = walker.currentNode;
          if (a >= 0 && a < n.length) r.setStart(n, a);
          if (b <= n.length) {
            r.setEnd(n, b);
            break;
          }
          a -= n.length;
          b -= n.length;
        }
        const s = getSelection();
        s.removeAllRanges();
        s.addRange(r);
        el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      },
      [start, end],
    );
  }
  const title = (name) =>
    page.getByTitle(name, { exact: true }).first().click();
  await title("Save quotation");
  await byLabel("Collection").fill("Manuscript");
  await byLabel("Role").selectOption("Counterexample");
  await byLabel("Note").fill("Private reminder");
  await click("Save");
  await title("Quotation collections");
  await click("Preview export");
  assert.doesNotMatch(
    await page.locator(".quote-grid").innerText(),
    /Private reminder/,
  );
  await byLabel("Note").check();
  await click("Save DOCX");
  assert.equal(await page.evaluate(() => window.exported.format), "docx");
  await byLabel("Export format").selectOption("xlsx");
  await click("Save XLSX");
  assert.equal(await page.evaluate(() => window.exported.format), "xlsx");
  await byLabel("Export format").selectOption("pdf");
  await page.emulateMedia({ media: "print" });
  assert.match(await page.locator("body").innerText(), /Private reminder/);
  assert.doesNotMatch(
    await page.locator("body").innerText(),
    /Compare|Export format|Manuscript preview/,
  );
  await page.emulateMedia({ media: "screen" });
  await title("Back to collection");
  await title("Open quotation in transcript");
  await page.locator("article [data-active]").first().waitFor();
  const toggle = page.getByRole("switch", { name: "Edit text" });
  await toggle.click();
  const editor = byLabel("Transcript text");
  const original = await page.evaluate(
    () =>
      JSON.parse(localStorage.data).docs.flatMap((d) => d.quotations || [])[0]
        .original,
  );
  await editor.fill(
    (await editor.inputValue()).replace(original, "Replacement wording"),
  );
  await toggle.click();
  await click("Save changes");
  await title("Quotation collections");
  assert(
    await page.getByRole("button", { name: "Preview export" }).isDisabled(),
  );
  await title("Edit quotation");
  await click("Use current wording");
  await click("Save");
  await page
    .locator(".qitem blockquote")
    .filter({ hasText: "Replacement wording" })
    .waitFor();
  await title("Remove quotation");
  await click("Remove");
  await title("Close");
  await page.setViewportSize({ width: 850, height: 550 });
  await select(0, 8);
  await page.locator(".floating").getByTitle("Save quotation").click();
  await byLabel("Collection").fill("Second");
  await click("Save");
  await title("Quotation collections");
  assert.equal(await page.locator(".qitem").count(), 1);
  assert.deepEqual(errors, []);
  console.log(
    "Quotation collection, source review, export and narrow selection passed",
  );
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(0, 800), errors);
  throw e;
} finally {
  await browser.close();
  server.httpServer.close();
}
