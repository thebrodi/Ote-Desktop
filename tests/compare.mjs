import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const ctx = await browser.newContext({
    viewport: { width: 1180, height: 780 },
  });
  ctx.setDefaultTimeout(4500);
  const errors = [];
  ctx.on("page", (page) =>
    page.on("pageerror", (e) => console.error(e) || errors.push(String(e))),
  );
  await ctx.addInitScript(() => {
    const label = () => location.search.slice(1) || "main";
    window.isTauri = true;
    const channels = new Map();
    function connect(id, sink) {
      const bus = new BroadcastChannel(id);
      channels.set(id, bus);
      bus.onmessage = (e) => sink.onmessage(e.data);
      return bus;
    }
    const texts = [
      "I watched from the doorway.",
      "She pulled out a chair for me.",
      "I still keep that welcome card.",
      "It took weeks before I felt at home.",
      "I walked straight over to the kettle.",
    ];
    const docs = ["Elina 01", "Elina 02", "Sam", "Kay"].map((name, j) => {
      const parts = Array.from(
        { length: 10 },
        (_, i) => texts[(i + j) % texts.length],
      );
      const text = parts.join("\n\n");
      let start = 0;
      const marks = [];
      parts.forEach((s, i) => {
        if (j !== 3) marks.push({ code: i % 2, start, end: start + s.length });
        start += s.length + 2;
      });
      return { name, text, marks, participant: ["E", "E", "S", "K"][j] };
    });
    window.__TAURI_INTERNALS__ = {
      metadata: {
        currentWindow: {
          get label() {
            return label();
          },
        },
      },
      transformCallback: () => 123,
      invoke: async (cmd, args) => {
        if (cmd === "project")
          return {
            data: {
              docs,
              codes: ["Belonging", "First impressions", "Small gestures"],
            },
            path: "Library.ote",
          };
        if (cmd === "save") {
          localStorage.project = args.data;
          return;
        }
        if (cmd === "detach") {
          connect(args.label, args.sink);
          window.open("/?" + args.label);
          return;
        }
        if (cmd === "join_comparison") {
          connect(label(), args.sink).postMessage({ type: "ready" });
          return;
        }
        if (cmd === "relay") {
          if (window.staleOnce && args.message.type === "edit") {
            args.message.revision--;
            window.staleOnce = false;
          }
          channels.get(args.label).postMessage(args.message);
          return;
        }
        if (cmd === "comparison_window" && args.action === "close") {
          channels.get(label()).postMessage({ type: "closed" });
          window.close();
        }
      },
    };
  });
  const page = await ctx.newPage();
  await page.goto(server.resolvedUrls.local[0]);
  const button = (root, name) =>
    root.getByRole("button", { name, exact: true });
  const click = (name) => button(page, name).click();
  async function checkMenu(target) {
    await target.evaluate((el) => {
      window.menuBlocked = false;
      window.addEventListener(
        "contextmenu",
        (event) => {
          window.menuBlocked = event.defaultPrevented;
        },
        { capture: true, once: true },
      );
      el.addEventListener("contextmenu", (event) => event.stopPropagation(), {
        once: true,
      });
    });
    await target.click({ button: "right" });
    assert.equal(await target.evaluate(() => window.menuBlocked), true);
    const result = await target.evaluate((el) => {
      const key = (key, extra = {}) =>
        el.dispatchEvent(
          new KeyboardEvent("keydown", {
            key,
            bubbles: true,
            cancelable: true,
            ...extra,
          }),
        );
      return [
        key("ContextMenu"),
        key("F10", { shiftKey: true }),
        key("c", { metaKey: true }),
        key("v", { ctrlKey: true }),
      ];
    });
    assert.deepEqual(result, [false, false, true, true]);
  }
  await click("Open project");
  await checkMenu(page.locator("article"));
  await click("Compare");
  const cols = page.locator(".compare-column");
  await cols.nth(1).waitFor();
  const first = cols.first();
  await first.locator(".evidence").evaluate((el) => (el.scrollTop = 215));
  const scroll = () =>
    first.locator(".evidence").evaluate((el) => el.scrollTop);
  await cols.nth(1).locator(".source-link").first().click();
  await page.locator("article [data-active]").first().waitFor();
  await click("Compare");
  assert.equal(await scroll(), 215);
  await click("Documents");
  await page.getByLabel("group for Sam").fill("North");
  await click("Save");
  const alignment = page.getByLabel("Align by");
  await alignment.selectOption("Participant");
  await page.getByText("2 documents").waitFor();
  assert.equal(await page.getByText("No match").count(), 2);
  await page.locator(".more").first().click();
  assert.equal(
    await page.locator(".evidence").first().locator(".excerpt-card").count(),
    10,
  );
  await page.locator(".more").first().click();
  await alignment.selectOption("Document");
  assert.equal(await page.locator(".row-name").count(), 4);
  await alignment.selectOption("Independent");
  await first.getByTitle("Column filters").click();
  await first.getByLabel("Filter source").selectOption("group:North");
  assert.equal(await first.locator(".excerpt-card").count(), 5);
  await first.getByLabel("Filter passages").fill("chair");
  assert.equal(await first.locator(".excerpt-card").count(), 1);
  await first.getByTitle("Clear filters").click();
  await first.getByTitle("Column filters").click();
  await click("Add column");
  await cols.nth(2).getByTitle("Move column left").click();
  assert.equal(
    await cols.nth(1).getByLabel("Compare code").inputValue(),
    "Small gestures",
  );
  await cols.nth(1).getByTitle("Remove column").click();
  await first.getByRole("separator").press("ArrowLeft");
  await first.getByLabel("Surrounding paragraphs").first().selectOption("1");
  await first.locator("blockquote span").first().waitFor();
  const card = first.locator(".excerpt-card").first();
  await button(card, "Recode").click();
  await card.getByLabel("Assign code").selectOption("1");
  await button(card, "Apply").click();
  await cols.nth(1).getByText("16 passages").waitFor();
  await first.locator(".evidence").evaluate((el) => (el.scrollTop = 150));
  const childP = ctx.waitForEvent("page");
  await cols.nth(1).getByTitle("Detach column").click();
  const child = await childP;
  const other = child.locator(".excerpt-card").first();
  await checkMenu(other.locator("blockquote"));
  await button(other, "Add annotation").click();
  await checkMenu(other.getByLabel("Passage annotation"));
  await other.getByLabel("Passage annotation").fill("Follow up");
  await button(child, "Return to main window").click();
  await button(child, "Keep editing").click();
  assert.equal(
    await other.getByLabel("Passage annotation").inputValue(),
    "Follow up",
  );
  await child.evaluate(() => (window.staleOnce = true));
  await button(other, "Save annotation").click();
  await other.getByText(/project changed/).waitFor();
  assert.equal(await first.getByText("Follow up").count(), 0);
  assert.equal(
    await other.getByLabel("Passage annotation").inputValue(),
    "Follow up",
  );
  await button(other, "Save annotation").click();
  await first.getByText("Follow up").waitFor();
  assert.equal(await scroll(), 150);
  await button(other, "Recode").click();
  await other.getByLabel("Assign code").selectOption("2");
  await button(other, "Apply").click();
  await first
    .locator(".co-labels")
    .first()
    .getByText("Small gestures")
    .waitFor();
  await page.getByTitle("Undo").click();
  await other
    .locator(".co-labels")
    .getByText("Small gestures")
    .waitFor({ state: "detached" });
  await button(child, "Return to main window").click();
  await cols.nth(1).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Compare workflow passed, including simulated desktop window relay",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
