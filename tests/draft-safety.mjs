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
    "Transcript and memo quit prompts passed including failed saves and linked text review",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
