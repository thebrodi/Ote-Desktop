import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        if (cmd === "project")
          return {
            path: "Study.ote",
            data: {
              codes: ["Topic"],
              docs: [
                { id: "a", name: "Sample", text: "One two three.", marks: [] },
              ],
            },
          };
        if (cmd === "save") {
          await new Promise((r) => setTimeout(r, 60));
          window.saved = JSON.parse(args.data);
        }
      },
    };
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.getByRole("button", { name: "Open project", exact: true }).click();
  await page.locator("article").focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
  assert.equal(await page.evaluate(() => getSelection().toString()), "One");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Topic");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.saved);
  assert.deepEqual(
    await page.evaluate(() =>
      window.saved.docs[0].marks.map((m) => [m.start, m.end, m.code]),
    ),
    [[0, 3, 0]],
  );
  await page.locator("article:focus").waitFor();
  await page.keyboard.press("Shift+ArrowRight");
  assert.equal(await page.evaluate(() => getSelection().toString()), " ");
  console.log("Keyboard coding and focus restoration passed");
} finally {
  await browser.close();
  server.httpServer.close();
}
