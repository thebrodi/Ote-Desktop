import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd) => {
        if (cmd !== "project") return;
        const mark = { code: 0, start: 0, end: 4 };
        return {
          path: "fiction.ote",
          data: {
            codes: ["Topic", "Other"],
            docs: Array.from({ length: 6000 }, (_, i) => ({
              id: "s" + i,
              name: "Survey " + i,
              text: "Test " + i + " words here.".repeat(32),
              marks: [mark, { ...mark }, { code: 1, start: 6, end: 10 }],
            })),
          },
        };
      },
    };
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(server.resolvedUrls.local[0]);
  await click("Open project");
  await page.locator("article").waitFor();
  const notice = page.getByRole("alert");
  assert.match(
    await notice.innerText(),
    /Duplicate code assignments combined: 6000/,
  );
  await notice.getByRole("button").click();
  await notice.waitFor({ state: "detached" });
  assert.equal(
    await page.locator(".code-line small").first().innerText(),
    "6000",
  );
  assert.equal(await page.locator(".doc-title[draggable]").count(), 60);
  await click("Next documents");
  await page.getByTitle("Survey 60", { exact: true }).click();
  assert.match(await page.locator("article").innerText(), /^Test 60 /);
  await page.getByLabel("Find documents").fill("Survey 5999");
  await page.getByTitle("Survey 5999", { exact: true }).click();
  assert.match(await page.locator("article").innerText(), /^Test 5999 /);
  await click("Topic");
  await click("Next passages");
  assert.equal(
    await page.locator(".passage small").first().innerText(),
    "Survey 60",
  );
  await click("Compare");
  await page.locator(".excerpt-card").first().waitFor();
  await page.getByRole("button", { name: "Next excerpts" }).first().click();
  await page.getByLabel("Align by").selectOption("Document");
  await click("Next comparison rows");
  assert.match(
    await page.locator(".row-name").first().innerText(),
    /^Survey 30/,
  );
  await click("Analyse");
  await page.locator(".overview-table").waitFor();
  await click("Documents");
  await click("Next matrix columns");
  assert.equal(
    await page.locator(".matrix thead th").nth(1).innerText(),
    "Survey 40",
  );
  await click("Co-occurrence");
  await page.getByLabel("Pair rule").selectOption("Same paragraph");
  await page
    .locator(".matrix")
    .getByRole("button", { name: /Topic × Other · 6000/ })
    .waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "6,000 synthetic surveys: sidebar counts, navigation and matrix totals passed",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
