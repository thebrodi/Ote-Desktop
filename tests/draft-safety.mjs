import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 850, height: 550 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    window.isTauri = true;
    window.calls = [];
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: "main" } },
      transformCallback: () => 123,
      invoke: async (cmd, args) => {
        if (cmd === "watch_close") {
          window.requestQuit = () => args.sink.onmessage(null);
          return;
        }
        if (cmd === "project")
          return {
            path: "Study.ote",
            data: {
              codes: ["Isolation"],
              docs: [
                {
                  name: "Interview",
                  id: "a",
                  text: "Anna felt alone. Anna left.",
                  marks: [{ code: 0, start: 5, end: 15 }],
                },
              ],
            },
          };
        if (cmd === "save") {
          if (window.failSave) throw Error("Disk full");
          window.saved = JSON.parse(args.data);
        }
        if (cmd === "save" || cmd === "quit_app") window.calls.push(cmd);
      },
    };
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const quit = () => page.evaluate(() => window.requestQuit());
  const calls = () => page.evaluate(() => window.calls);
  const start = async () => {
    await page.goto(server.resolvedUrls.local[0]);
    await click("Open project");
    await page.locator("article").waitFor();
  };
  const edit = async (text) => {
    await page.getByRole("switch", { name: "Edit text" }).click();
    await page.getByLabel("Transcript text").fill(text);
  };
  const select = async () => {
    await page.locator("article").focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowRight");
    await page.locator(".floating").waitFor();
  };
  const savedAndQuit = async () => {
    await page.waitForFunction(() => window.calls.includes("quit_app"));
    assert.deepEqual(await calls(), ["save", "quit_app"]);
    return page.evaluate(() => window.saved);
  };
  await start();
  await select();
  await page.getByTitle("Add annotation").click();
  const note = page.locator(".overlay textarea");
  await note.fill("A fictional annotation");
  await quit();
  await click("Keep editing");
  assert.equal(await note.inputValue(), "A fictional annotation");
  await page.evaluate(() => (window.failSave = true));
  await quit();
  await click("Save & quit");
  await page.getByText(/Disk full/).waitFor();
  assert.deepEqual(await calls(), []);
  assert.equal(await note.inputValue(), "A fictional annotation");
  await page.evaluate(() => (window.failSave = false));
  await quit();
  await click("Save & quit");
  assert.deepEqual((await savedAndQuit()).docs[0].marks.at(-1), {
    start: 0,
    end: 4,
    memo: "A fictional annotation",
  });
  await page.evaluate(() => (window.calls = []));
  await page.getByTitle("Edit annotation").click();
  await note.fill("Revised note");
  await quit();
  await click("Save & quit");
  const updated = (await savedAndQuit()).docs[0].marks;
  assert.equal(updated.length, 2);
  assert.deepEqual(updated.at(-1), { start: 0, end: 4, memo: "Revised note" });
  await start();
  await select();
  await click("New code");
  const name = page.getByLabel("Code name", { exact: true });
  await name.fill("A second code");
  await quit();
  await page.getByRole("button", { name: "Keep editing" }).waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  assert.equal(await name.inputValue(), "A second code");
  await quit();
  await click("Save & quit");
  const coded = await savedAndQuit();
  assert.equal(coded.codes[1], "A second code");
  assert.deepEqual(coded.docs[0].marks.at(-1), { start: 0, end: 4, code: 1 });
  await start();
  await click("Compare");
  await page
    .locator(".excerpt-card")
    .first()
    .getByTitle("Add annotation")
    .click();
  const compare = page.getByLabel("Passage annotation");
  await compare.fill("Still thinking");
  await click("Code");
  await quit();
  await click("Keep editing");
  assert.equal(await compare.inputValue(), "Still thinking");
  await quit();
  await click("Discard & quit");
  assert.deepEqual(await calls(), ["quit_app"]);
  await start();
  await click("Analyse");
  await click("Queries");
  await click("Condition");
  await click("Code");
  await quit();
  await click("Keep editing");
  await page.getByLabel("Combine conditions").waitFor();
  assert.deepEqual(await calls(), []);
  await start();
  await edit("Anna felt lonely. Anna left.");
  await click("Save & return");
  await click("Adjust");
  const area = page.getByLabel("Transcript text");
  assert.deepEqual(
    await area.evaluate((el) => [el.selectionStart, el.selectionEnd]),
    [5, 16],
  );
  await area.evaluate((el) => el.setSelectionRange(10, 16));
  await click("Use selection");
  await page.getByText("After · lonely", { exact: true }).waitFor();
  await quit();
  await click("Save & quit");
  await click("Save changes & quit");
  assert.deepEqual((await savedAndQuit()).docs[0].marks, [
    { start: 10, end: 16, code: 0 },
  ]);
  await start();
  await page.getByRole("switch", { name: "Edit text" }).click();
  await area.evaluate((el) => el.setSelectionRange(5, 15));
  await page.keyboard.type("Participant 1");
  await quit();
  await click("Save & quit");
  await page.getByText("After · Participant 1", { exact: true }).waitFor();
  await click("Save changes & quit");
  assert.deepEqual((await savedAndQuit()).docs[0].marks, [
    { start: 5, end: 18, code: 0 },
  ]);
  await start();
  await edit("P1 felt alone. P1 left.");
  await quit();
  await click("Keep editing");
  assert.deepEqual(await calls(), []);
  await quit();
  await click("Save & quit");
  await page.waitForFunction(() => window.calls.length === 2);
  assert.deepEqual(await calls(), ["save", "quit_app"]);
  assert.equal(
    await page.evaluate(() => {
      const d = window.saved.docs[0];
      return d.text.slice(d.marks[0].start, d.marks[0].end);
    }),
    "felt alone",
  );
  await start();
  await edit("Anna felt lonely. Anna left.");
  await quit();
  await click("Save & quit");
  const changes = await page.locator(".link-changes").innerText();
  assert.match(changes, /Before · felt alone/);
  assert.match(changes, /After · felt lonely/);
  await page.evaluate(() => (window.failSave = true));
  await click("Save changes & quit");
  await page.getByText(/Disk full/).waitFor();
  assert.deepEqual(await calls(), []);
  await click("Keep editing");
  await quit();
  await click("Discard & quit");
  assert.deepEqual(await calls(), ["quit_app"]);
  await start();
  await page.getByTitle("Memos", { exact: true }).click();
  await page.getByLabel("Memo title").fill("Unsaved thought");
  await quit();
  await click("Cancel");
  assert.deepEqual(await calls(), []);
  await quit();
  await click("Save memo");
  await page.waitForFunction(() => window.calls.length === 2);
  assert.deepEqual(await calls(), ["save", "quit_app"]);
  assert.equal(
    await page.evaluate(() => window.saved.memos[0].title),
    "Unsaved thought",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Quit checks passed for transcripts, coding, annotations, Compare, queries, memos, failed saves and corrected links",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
