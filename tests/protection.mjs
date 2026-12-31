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
    let time = 0;
    const now = Date.now;
    Date.now = () => now() + time;
    window.elapse = (ms) => {
      time += ms;
      window.dispatchEvent(new Event("focus"));
    };
    let copies = Array.from({ length: 5 }, (_, i) => ({
      id: 5 - i,
      path: i === 4 ? "Elsewhere.ote" : "Plain.ote",
      created: 500 - i,
      file: "dir/Ote-" + i + ".ote",
      stamp: "sample",
      encrypted: false,
    }));
    window.deleted = [];
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        if (cmd === "project")
          return {
            path: args.password ? "Secret.ote" : "Plain.ote",
            encrypted: !!args.password,
            data: {
              docs: [{ name: "A", text: "A fictional transcript", marks: [] }],
              codes: [],
            },
          };
        if (cmd === "recovery") {
          if (args.action === "delete") {
            window.deleted.push(...args.selection.map((r) => r.id));
            copies = copies.filter((r) => !window.deleted.includes(r.id));
          }
          return { copies, recent: [], folder: "dir" };
        }
        if (
          cmd === "resume_project" &&
          args.password !== "fictional plum orbit archive"
        )
          throw "Check your passphrase";
      },
    };
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(server.resolvedUrls.local[0]);
  await click("Open project");
  await click("Project");
  await click("Save encrypted copy");
  for (const el of await page.locator(".passphrase input").all())
    await el.fill("fictional plum orbit archive");
  await click("Encrypt & save");
  await page.getByText("The original remains unencrypted at").waitFor();
  assert.equal(await page.locator(".backup-entry").count(), 4);
  await page.getByLabel("Keep latest").fill("2");
  await click("Review older backups");
  await click("Cancel");
  assert.deepEqual(await page.evaluate(() => window.deleted), []);
  await click("Review older backups");
  await click("Delete permanently");
  await page.getByText(/Deleted 2/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.deleted), [3, 2]);
  await page
    .getByRole("button", { name: "Delete", exact: true })
    .last()
    .click();
  await click("Delete permanently");
  await page.getByText(/Deleted 1/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.deleted), [3, 2, 4]);
  await page.getByTitle("Close backups").click();
  await click("Project");
  await page.getByLabel("Auto-lock").selectOption("1");
  await click("Lock now");
  const locked = page.locator(".lock-screen");
  const unlock = async (pass) => {
    await locked.getByLabel("Passphrase").fill(pass);
    await click("Unlock");
  };
  await page.keyboard.press("Escape");
  await unlock("wrong");
  await page.getByText("Check your passphrase").waitFor();
  assert.equal(await page.locator("article").isVisible(), false);
  await unlock("fictional plum orbit archive");
  await page.getByRole("switch", { name: "Edit text" }).click();
  const draft = page.getByLabel("Transcript text");
  await draft.fill("A fictional edit");
  await page.evaluate(() => window.elapse(61000));
  await locked.waitFor();
  assert.equal(await page.locator(".editor").isVisible(), false);
  await unlock("fictional plum orbit archive");
  assert.equal(await draft.inputValue(), "A fictional edit");
  await click("Cancel");
  await page.getByTitle("Memos", { exact: true }).click();
  const memo = page.getByLabel("Memo title");
  await memo.fill("Private fictional thought");
  await page.evaluate(() => window.elapse(61000));
  await locked.waitFor();
  assert.equal(
    await page.locator('[aria-label="Memo title"]').isVisible(),
    false,
  );
  await unlock("fictional plum orbit archive");
  assert.equal(await memo.inputValue(), "Private fictional thought");
  assert.deepEqual(errors, []);
  console.log(
    "Plaintext inventory, scoped cleanup, cancel, manual and idle lock, failed unlock and draft recovery passed",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
