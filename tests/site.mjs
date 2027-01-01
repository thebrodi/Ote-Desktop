import { join } from "node:path";
import { tmpdir } from "node:os";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";

import assert from "node:assert/strict";
const version = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url)),
).version;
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
      assert((await page.title()).includes(version));
      assert.doesNotMatch(
        await page.locator("body").innerText(),
        /fictional\s+(?:data|material)\s+(?:only|during the preview)/i,
      );
      assert(
        (await page.locator("footer").innerText()).includes("Ote " + version),
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    };
    await open("index.html");
    assert.equal(await page.locator(".intro p a").count(), 0);
    assert(
      await page
        .locator('.more a[href="guide.html#offline-coding"]')
        .isVisible(),
    );
    assert.equal(
      await page
        .getByRole("link", { name: "Release notes" })
        .getAttribute("href"),
      `https://github.com/thebrodi/Ote-Desktop/releases/tag/v${version}`,
    );
    assert.equal(
      await page
        .getByRole("link", { name: "Protect your research data" })
        .getAttribute("href"),
      "guide.html#research-data",
    );
    const downloads = ["Windows-x64.msi", "macOS-arm64.dmg"].map(
      (platform) =>
        `https://github.com/thebrodi/Ote-Desktop/releases/download/v${version}/Ote-${version}-${platform}`,
    );
    assert.deepEqual(
      await page
        .locator(".actions a.button")
        .evaluateAll((links) => links.map((a) => a.href)),
      downloads,
    );
    await page.screenshot({
      path: join(tmpdir(), "ote-home-" + width + ".png"),
    });
    const ids = await page
      .locator("a[href*='#']")
      .evaluateAll((links) => links.map((a) => a.hash.slice(1)));
    for (const name of ["Analyse", "Compare", "Code"]) {
      await page.getByRole("button", { name, exact: true }).click();
      await page.locator("figure img").evaluate((img) => img.decode());
    }
    await open("guide.html");
    assert.equal(
      await page.locator('#setup a[href$="-Guide.zip"]').getAttribute("href"),
      `https://github.com/thebrodi/Ote-Desktop/releases/download/v${version}/Ote-${version}-Guide.zip`,
    );
    const research = page.locator("#research-data");
    assert.match(await research.innerText(), /fully anonymised/i);
    assert.equal(await research.locator('a[href="#passphrases"]').count(), 1);
    assert.equal(
      await research.locator('a[href="#saving-and-recovery"]').count(),
      1,
    );
    await page.getByRole("searchbox").fill("pseudonymised");
    assert(await research.isVisible());
    await page.getByRole("searchbox").clear();
    assert.equal(
      await page
        .locator("#offline-coding a[href$='.zip']")
        .getAttribute("href"),
      `https://github.com/thebrodi/Ote-Desktop/releases/download/v${version}/Ote-${version}-coding-example.zip`,
    );
    for (const id of await page
      .locator("article a[href^='#']")
      .evaluateAll((links) => links.map((a) => a.hash))) {
      assert.equal(await page.locator(id).count(), 1);
    }
    assert.equal(
      await page
        .locator(
          '#setup a[href="https://github.com/thebrodi/Ote-Desktop/releases"]',
        )
        .count(),
      1,
    );
    await page.getByRole("searchbox").fill("Share for coding");
    assert(await page.locator("#offline-coding").isVisible());
    for (const url of downloads)
      assert.equal(await page.locator(`#setup a[href="${url}"]`).count(), 1);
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
