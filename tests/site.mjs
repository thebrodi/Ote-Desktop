import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const issues = [];
    page.on("pageerror", (error) => issues.push(String(error)));
    page.on("requestfailed", (r) => issues.push(r.url()));
    const open = async (filename) => {
      await page.goto(new URL("../docs/" + filename, import.meta.url).href);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    };
    await open("index.html");
    await page.screenshot({ path: "/tmp/ote-home-" + width + ".png" });
    const ids = await page
      .locator("a[href*='#']")
      .evaluateAll((links) => links.map((a) => a.hash.slice(1)));
    for (const name of ["Analyse", "Compare", "Code"]) {
      await page.getByRole("button", { name, exact: true }).click();
      await page.locator("figure img").evaluate((img) => img.decode());
    }
    await open("guide.html");
    for (const id of ids) assert.equal(await page.locator("#" + id).count(), 1);
    await page.getByRole("searchbox").fill("recovery");
    assert(await page.locator("#saving-and-recovery").isVisible());
    assert(!(await page.locator("#compare").isVisible()));
    assert.deepEqual(issues, []);
    console.log(width, "site passed");
  }
} finally {
  await browser.close();
}
