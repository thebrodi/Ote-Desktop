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

  const title = (name) =>
    page.getByTitle(name, { exact: true }).first().click();
  await title("Memo");
  await byLabel("Memo title").fill("Belonging");
  await byLabel("Memo folder").fill("Themes");
  await byLabel("Memo tags").fill("welcome, welcome, social");
  await page.getByText("Project memo", { exact: true }).click();
  await page.locator(".tiptap p").last().click();
  await page.keyboard.type("An important moment.");
  await title("Bold");
  await page.keyboard.type(" Why?");
  await title("Bold");
  assert.match(
    await page.locator(".tiptap").innerText(),
    /An important moment/,
  );
  await page.keyboard.type("@");
  await page
    .locator(".memo-picker button")
    .filter({ hasText: "Small gestures" })
    .first()
    .click();

  await click("Save memo");
  await page.reload();
  await click("Open project");
  await title("Memos");
  await page.locator(".citation").waitFor();
  assert.equal(await byLabel("Memo tags").inputValue(), "welcome, social");
  assert.equal(await page.locator(".mention").innerText(), "@Small gestures");
  assert.match(await page.locator(".tiptap strong").first().innerText(), /Why/);
  await page.locator(".citation").click();
  await page.locator("article [data-active]").first().waitFor();
  await title("Open linked memo");
  await title("Close memos");
  await click("Compare");
  await page
    .locator(".excerpt-card")
    .nth(1)
    .getByTitle("Memo", { exact: true })
    .click();
  await byLabel("Attach passage to").selectOption({ label: "Belonging" });
  assert.equal(await page.locator(".citation").count(), 2);
  await click("Save memo");
  await page.setViewportSize({ width: 850, height: 550 });
  await title("Memos");
  assert.equal(await page.locator(".citation").count(), 2);
  assert.equal(await page.locator(".memo-entry").count(), 1);
  assert(
    await page
      .locator(".memo-page")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await title("New memo");
  await byLabel("Memo title").fill("Second memo");
  await title("Table");
  assert.equal(await page.locator(".tiptap table td").count(), 2);
  await title("Close memos");
  await click("Cancel");
  await click("Save memo");
  await title("Memos");
  assert.equal(await page.locator(".tiptap table td").count(), 2);
  await byLabel("Search memos").fill("social");
  await page.locator(".memo-entry").click();
  await title("Delete memo");
  await click("Delete");
  await title("Close memos");
  await title("Undo");
  await title("Memos");
  assert.equal(await page.locator(".memo-entry").count(), 2);
  assert.deepEqual(errors, []);
  console.log(
    "Memos passed formatting, linked evidence, references, draft protection, deletion and undo",
  );
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(0, 800), errors);
  throw e;
} finally {
  await browser.close();
  server.httpServer.close();
}
