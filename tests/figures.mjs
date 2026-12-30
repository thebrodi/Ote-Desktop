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
        if (cmd === "print_document") {
          window.printed = true;
          return;
        }
        if (cmd === "export_figure") {
          window.figure = args;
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
  const art = page.locator(".figure-paper svg");
  const open = () => click("Create figure"),
    close = () => click("Close figure");
  await open();
  await art.getByRole("button", { name: "Belonging · 4", exact: true }).click();
  assert.equal(await page.locator(".proof-list .proof").count(), 4);
  await open();
  await byLabel("Chart type").selectOption("Code tree");
  assert.match(await art.textContent(), /Code hierarchy/);
  await close();
  await byLabel("Analysis scope").selectOption("person:Elina");
  await click("Documents");
  await open();
  assert.match(await art.textContent(), /2 of 4 documents/);
  assert.doesNotMatch(await art.textContent(), /Elina/);
  await byLabel("Use document names").check();
  assert.match(await art.textContent(), /Elina/);
  await byLabel("Use document names").uncheck();
  await byLabel("Figure title").fill("Stories & perspectives 🌱");
  await byLabel("Custom colour").fill("#1d7580");
  await page.getByText("Edit labels", { exact: true }).click();
  await byLabel("Label for Belonging").fill("Community");

  await click("Save SVG");
  await page.getByText("Figure saved.").waitFor();
  const svg = await page.evaluate(() =>
    new TextDecoder().decode(new Uint8Array(window.figure.data)),
  );
  assert.match(svg, /Stories &amp; perspectives 🌱/);
  assert.match(svg, /Community/);
  assert.doesNotMatch(
    svg,
    /Elina|Belonging|participant|tabindex|script|Library.ote/,
  );
  assert(
    await page.evaluate(
      (xml) =>
        !new DOMParser()
          .parseFromString(xml, "image/svg+xml")
          .querySelector("parsererror"),
      svg,
    ),
  );
  await byLabel("Figure format").selectOption("png");
  await click("Save PNG");
  await page.getByText("Figure saved.").waitFor();
  const png = await page.evaluate(() => window.figure.data.slice(0, 24));
  assert.deepEqual(png.slice(0, 8), [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(
    Buffer.from(png).readUInt32BE(16),
    3 * Number(await art.getAttribute("width")),
  );
  await byLabel("Figure format").selectOption("pdf");
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator("#print-figure svg").isVisible(), true);
  assert.equal(await page.locator("header").isVisible(), false);
  const pdf = await page.pdf({ printBackground: true });
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: new Uint8Array(pdf) });
  const doc = await task.promise;
  assert.equal(doc.numPages, 1);
  const content = await (await doc.getPage(1)).getTextContent();
  const printed = content.items.map((s) => s.str).join(" ");
  assert.match(printed, /Community/);
  assert.doesNotMatch(printed, /Belonging|Elina|Library.ote|Create figure/);
  await task.destroy();
  await page.emulateMedia({ media: "screen" });
  await click("Print / Save PDF");
  assert(await page.evaluate(() => window.printed));
  await byLabel("Chart type").selectOption("Distribution bars");
  assert.equal(await art.locator("g[role=button]").count(), 6);
  await close();
  await click("Co-occurrence");
  await open();
  await art
    .getByRole("button", {
      name: "Belonging × Small gestures · 1",
      exact: true,
    })
    .click();
  assert.equal(await page.locator(".proof .result-link").count(), 2);
  await click("Words");
  await page.setViewportSize({ width: 850, height: 550 });
  await open();
  await byLabel("Rows shown").fill("5");
  assert.equal(await art.locator("g[role=button]").count(), 5);
  assert(
    await page
      .locator(".figure-editor")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Figure types, scope, evidence, labels, privacy, SVG, PNG and print layout passed",
  );
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(0, 700), errors);
  throw e;
} finally {
  await browser.close();
  server.httpServer.close();
}
