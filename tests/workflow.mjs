import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  page.on("pageerror", console.error);
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        if (args.data) localStorage.project = args.data;
        if (cmd === "project")
          return { data: JSON.parse(localStorage.project), path: "test.ote" };
      },
    };
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(server.resolvedUrls.local[0]);
  await click("New project");
  await click("Use unencrypted file");
  await page.getByRole("main").getByText("Import", { exact: true }).click();
  await page
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "Elina.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("🌱 Hyvää päivää\r\nHello there"),
    });
  await click("Import selected");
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
  for (const [a, b, name] of [
    [0, 9, "First"],
    [3, 15, "Second"],
  ]) {
    await select(a, b);
    await click("New code");
    await page.getByRole("textbox").fill(name);
    await click("Save");
  }
  await select(3, 8);
  await click("Add annotation");
  await page.getByRole("textbox").fill("Sample memo");
  await click("Save");
  await page.locator(".passage").nth(2).waitFor();
  await page.getByTitle("Undo").click();
  await page.getByTitle("Redo").click();
  await page.locator(".passage").nth(2).waitFor();
  await page.reload();
  await click("Open project");
  await page.locator(".passage").nth(2).waitFor();
  assert.deepEqual(await page.locator(".passage em").allTextContents(), [
    "🌱 Hyvää ",
    "Hyvää päivää",
    "Hyvää",
  ]);
  await page.getByTitle("Edit annotation").click();
  await page.getByLabel("Edit annotation").fill("Revised note");
  await click("Save");
  await page.getByText("Annotation · Revised note").click();
  await page.locator("[data-active]").first().waitFor();
  const remove = page.getByTitle("Remove code from passage").first();
  await remove.click();
  await page
    .getByText("Do you really want to remove “First” from this passage?")
    .waitFor();
  await click("Cancel");
  assert.equal(await page.locator(".passage").count(), 3);
  await remove.click();
  await click("Remove");
  await page.locator(".passage").nth(2).waitFor({ state: "detached" });
  assert.deepEqual(await page.locator(".passage em").allTextContents(), [
    "Hyvää päivää",
    "Hyvää",
  ]);
  const toggle = page.getByRole("switch", { name: "Edit text" });
  await toggle.click();
  const editor = page.getByLabel("Transcript text");
  for (const width of [850, 1180]) {
    await page.setViewportSize({ width, height: 780 });
    await page.waitForFunction(
      () => document.querySelector(".reader").clientWidth >= 410,
    );
    const header = page.locator(".reader nav");
    assert.equal(await header.getByRole("button").count(), 2);
    assert.equal(await page.locator(".reader .tools").count(), 0);
    assert.ok(
      await header.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          [...el.querySelectorAll("button")].every(
            (b) => b.offsetHeight <= el.clientHeight,
          ),
      ),
    );
  }
  const initial = await editor.inputValue();
  await editor.fill("Changed");
  await click("Cancel");
  assert.equal(await page.locator("article").textContent(), initial);
  await toggle.click();
  await editor.fill("Prefix " + initial);
  await toggle.click();
  await page.locator("article").waitFor();
  assert.equal(
    await page.locator("article").textContent(),
    "Prefix " + initial,
  );
  assert.deepEqual(await page.locator(".passage em").allTextContents(), [
    "Hyvää päivää",
    "Hyvää",
  ]);
  await toggle.click();
  await editor.fill("");

  await toggle.click();
  await page.getByText("2 will be removed.").waitFor();
  await click("Keep editing");
  assert.equal(await editor.inputValue(), "");
  await click("Cancel");
  await toggle.click();
  const changed = ("Prefix " + initial).replace("Hyvää", "Hyväää");
  await editor.fill(changed);
  await toggle.click();
  await click("Save changes");
  await page.locator("article").waitFor();
  assert.equal(await page.locator("article").textContent(), changed);
  assert.equal(await toggle.getAttribute("aria-checked"), "false");
  await page.getByTitle("Undo").click();
  await toggle.click();
  await editor.fill("Test " + initial);
  await page.evaluate(() => {
    const api = window.__TAURI_INTERNALS__;
    const invoke = api.invoke;
    api.invoke = async () => {
      api.invoke = invoke;
      throw Error("Test save failure");
    };
  });
  await click("Save & return");
  await page.getByRole("alert").waitFor();
  assert.equal(await editor.inputValue(), "Test " + initial);
  await click("Save & return");
  await page.locator("article").waitFor();
  assert.equal(await page.locator("article").textContent(), "Test " + initial);
  await page.getByTitle("Change colour of Second").click();
  assert.equal(await page.locator(".swatches button").count(), 16);
  await page.getByTitle("Rose", { exact: true }).click();
  await page.getByTitle("Manage Second").click();
  await page.getByLabel("Code name").fill("Greeting");
  await page.getByLabel("Definition").fill("Welcoming someone");
  await click("Save");

  const row = (name) => page.locator(".code-label").filter({ hasText: name });
  await row("Greeting").dragTo(row("First"));
  await page.getByTitle("Toggle subcodes of First").waitFor();
  await page.reload();
  await click("Open project");
  await page.getByTitle("Toggle subcodes of First").waitFor();
  await page.getByTitle("Change colour of Greeting").click();
  assert.equal(
    await page.getByTitle("Rose", { exact: true }).getAttribute("aria-pressed"),
    "true",
  );
  await page.getByTitle("Open codebook").click();
  await page.getByText("Welcoming someone", { exact: true }).waitFor();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Greeting" })
    .click();
  await click("Duplicate");
  await click("Duplicate code");
  await page.getByTitle("Manage Greeting copy").click();
  await click("Merge");
  await page.getByLabel("Merge into").selectOption({ label: "Greeting" });
  await click("Merge code");
  await page.getByTitle("Manage Greeting", { exact: true }).click();
  await click("Split");
  await page.getByLabel("Code name").fill("Morning");
  await page.getByRole("checkbox").check();
  await click("Split code");
  await page.getByTitle("Manage Morning").click();
  await click("Delete");
  await click("Delete code");
  await page.getByTitle("Manage Morning").waitFor({ state: "detached" });
  await page.getByTitle("Undo").click();
  await page.getByTitle("Manage Morning").waitFor();
  assert.deepEqual(await page.locator(".passage em").allTextContents(), [
    "Hyvää päivää",
    "Hyvää",
  ]);
  await page.getByTitle("Manage Morning").click();
  await page.getByLabel("Number shortcut").selectOption("3");
  await click("Save");
  await page.reload();
  await click("Open project");
  await page.locator("article").waitFor();
  await select(0, 4);
  await page.keyboard.press("3");
  await page.locator(".passage").nth(2).waitFor();
  await select(5, 7);
  await page.keyboard.press("r");
  await page.locator(".passage").nth(3).waitFor();
  await select(0, 7);
  await click("Find code");
  const search = page.getByRole("searchbox", { name: "Find code" });
  await search.pressSequentially("3r");
  assert.equal(await search.inputValue(), "3r");
  assert.equal(await page.locator(".passage").count(), 4);
  await search.fill("First");
  await search.press("Enter");
  await page.locator(".passage").nth(4).waitFor();
  const bars = page.locator(".stripe");
  assert.equal(await bars.count(), 4);
  await page.getByTitle("First · Adjust boundaries").click();
  await select(0, 8);
  await click("Apply");
  assert.equal(
    (await page.locator(".passage em").allTextContents()).at(-1),
    "Test 🌱 ",
  );
  await page.getByTitle("Undo").click();
  assert.equal(
    (await page.locator(".passage em").allTextContents()).at(-1),
    "Test 🌱",
  );
  await page.getByTitle("Show coding stripes").click();
  assert.equal(await bars.count(), 0);
  await page.getByTitle("Show highlights").click();
  assert.equal(
    await page
      .locator("article span")
      .first()
      .evaluate((s) => s.style.backgroundColor),
    "",
  );
  await page.getByTitle("Show highlights").click();
  await page.getByTitle("Show coding stripes").click();
  const width = () => page.locator(".reader").evaluate((e) => e.clientWidth);
  const before = await width();
  await click("Hide documents");
  await click("Hide codes");
  assert.ok((await width()) > before + 300);
  await click("Show documents");
  await click("Show codes");
  const handle = page.getByRole("separator", { name: "Resize documents" });
  const pos = await handle.boundingBox();
  await page.mouse.move(pos.x + 2, pos.y + 30);
  await page.mouse.down();
  await page.mouse.move(pos.x + 72, pos.y + 30, { steps: 5 });
  await page.mouse.up();
  assert.ok((await width()) < before - 50);
  await page
    .getByRole("separator", { name: "Resize codes" })
    .press("ArrowLeft");
  assert.ok((await width()) < before - 75);
  await page.setViewportSize({ width: 850, height: 550 });
  await page.waitForFunction(
    () => document.querySelector(".reader").clientWidth >= 410,
  );
  await select(0, 4);
  assert.equal(await page.locator(".reader .tools").count(), 0);
  assert.ok(
    await page
      .locator(".floating")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().right <=
          el.parentElement.getBoundingClientRect().right,
      ),
  );
  await page.getByTitle("Clear selection").click();
  await page.reload();
  await page.getByText("Try a fictional interview").click();
  const transcript = page.locator("article");
  const text = await transcript.textContent();
  await transcript.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await select(text.length - 30, text.length - 2);
  await page.locator(".floating").waitFor();
  await page.locator(".code-label").first().click();
  await bars.first().waitFor();
  const y = await bars.first().evaluate((el) => el.getBoundingClientRect().top);
  assert.ok(y > 116 && y < 550);
  await transcript.evaluate((el) => (el.scrollTop -= 70));
  await page.waitForFunction(
    (top) =>
      document.querySelector(".stripe").getBoundingClientRect().top > top + 60,
    y,
  );
  await page.reload();
  await click("Try a sample comparison");
  await page.getByLabel("Align by").selectOption("Participant");
  await page.getByText("2 documents").waitFor();
  assert.equal(await page.getByText("No match").count(), 2);
  console.log("UI workflow passed with simulated native dialogs and storage");
} finally {
  await browser.close();
  server.httpServer.close();
}
