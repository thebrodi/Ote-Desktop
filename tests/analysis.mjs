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
        if (cmd === "export_csv") {
          window.csv = args.data;
          return true;
        }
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
  await click("Analyse");
  await click("Belonging · 4 passages");
  assert.equal(await page.locator(".proof-list .proof").count(), 4);
  await page.locator(".result-link").first().click();
  await page.locator("article [data-active]").first().waitFor();
  await click("Analyse");
  await byLabel("Analysis scope").selectOption("person:Elina");
  await page.getByText("2 of 4 documents").waitFor();
  await click("Belonging · 3 passages");
  await click("Documents");
  await byLabel("Measure").selectOption("Text coverage");
  assert.equal(await page.locator(".matrix tbody td").count(), 6);
  await page.locator(".matrix td button").first().click();
  await click("Co-occurrence");
  await click("Belonging × Small gestures · 1");
  assert.equal(await page.locator(".proof .result-link").count(), 2);
  await byLabel("Pair rule").selectOption("Same document");
  await click("Belonging × Small gestures · 6");
  assert.equal(await page.locator(".proof").count(), 6);
  await byLabel("Analysis scope").selectOption("");
  await page.getByTitle("Export CSV").click();
  await page.getByText(/protective apostrophe/).waitFor();
  await click("Save CSV");
  assert.match(await page.evaluate(() => window.csv), /Belonging,,7,2/);
  await click("Queries");
  await click("Condition");
  await page.getByText("1 passage · 1 of 4 documents").waitFor();
  await byLabel("Condition target").selectOption("Uncertainty");
  await page
    .getByText(/Sam · Week 1 · ¶/)
    .first()
    .waitFor();
  await click("Save query");
  await byLabel("Query name").fill("Belonging and uncertainty");
  await click("Save");
  await page.reload();
  await click("Open project");
  await click("Analyse");
  await click("Queries");
  await byLabel("Saved queries").selectOption("Belonging and uncertainty");
  await page.getByText("1 passage · 1 of 4 documents").waitFor();
  await click("Words");
  await click("Stopwords");
  await page.locator("textarea[aria-label=Stopwords]").fill("interviewer the");
  await click("Save");
  await byLabel("Filter words").fill("interviewer");
  await page.getByText("No matching words.").waitFor();
  await click("Search");
  await byLabel("Find text").fill("card");
  await click("Find");
  await byLabel("Select match 1").waitFor();
  await page.locator(".result-link").first().click();
  await page.locator("article [data-active]").first().waitFor();
  assert.equal(
    (await page.locator("article [data-active]").allTextContents()).join(""),
    "card",
  );
  await click("Analyse");
  await byLabel("Select match 1").check();
  await click("Code selected (1)");
  await byLabel("Code name").fill("Objects");
  await click("Apply code");
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  assert.ok(
    await page.evaluate(() =>
      JSON.parse(localStorage.data).codes.includes("Objects"),
    ),
  );
  await page.getByTitle("Undo").click();
  assert.ok(
    !(await page.evaluate(() =>
      JSON.parse(localStorage.data).codes.includes("Objects"),
    )),
  );
  await byLabel("Select match 1").check();
  await click("Code");
  await page.getByTitle("Manage document Elina · Week 1").click();
  await click("Remove document");
  await click("Remove");
  await click("Analyse");
  assert.equal(await page.locator(".find-results .proof").count(), 0);
  await page.getByTitle("Undo").click();
  await byLabel("Find text").fill("[");
  await page.getByText("Regex", { exact: true }).click();
  await click("Find");
  await page.getByRole("alert").waitFor();
  await page.getByRole("alert").locator("button").click();
  await page.setViewportSize({ width: 850, height: 550 });
  await click("Overview");
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Analyse passed counts, filters, source navigation, search coding, undo, export preview and narrow layout",
  );
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(0, 800), errors);
  throw e;
} finally {
  await browser.close();
  server.httpServer.close();
}
