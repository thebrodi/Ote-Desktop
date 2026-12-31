import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        if (cmd === "project")
          return { path: "Study.ote", data: JSON.parse(args.data) };
      },
    };
  });
  await page.goto(server.resolvedUrls.local[0]);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Try a sample comparison");
  for (const width of [850, 1180]) {
    await page.setViewportSize({ width, height: width === 850 ? 550 : 780 });
    for (const name of ["Code", "Compare", "Analyse"]) {
      await click(name);
      await page.evaluate(() => document.fonts.ready);
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= window.innerWidth &&
            document.querySelector("header").scrollWidth <= window.innerWidth,
        ),
        name,
      );
      await page.screenshot({
        path: join(tmpdir(), "ote-audit-" + name + width + ".png"),
      });
    }
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
