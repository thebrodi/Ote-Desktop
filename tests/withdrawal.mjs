import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 850, height: 550 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    const data = {
      docs: [
        {
          id: "a",
          name: "A.txt",
          text: "FictionalName",
          marks: [{ code: 0, start: 0, end: 13 }],
        },
        { id: "b", name: "B.txt", text: "A different interview", marks: [] },
      ],
      codes: ["FictionalName"],
      history: [
        { event: "Transcript edit · FictionalName", date: "2026-01-01" },
      ],
    };
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        if (cmd === "project") {
          if (!args.data) return { path: "Study.ote", data, encrypted: true };
          window.copy = args;
          return {
            path: "New.ote",
            data: JSON.parse(args.data),
            encrypted: true,
          };
        }
        if (cmd === "recovery") {
          if (args.action === "recent" || args.action === "restore")
            return null;
          if (args.action === "delete") window.deleted = true;
          return {
            folder: "local",
            recent: [{ id: 2, path: "Study.ote" }],
            copies: [
              {
                id: 1,
                path: "Study.ote",
                file: "Ote-abc123.ote",
                encrypted: true,
                stamp: "old",
                created: 23,
              },
            ],
            unlisted: [
              { file: "Ote-xyz123.ote", encrypted: false },
              { file: "Ote-xxx456.ote", encrypted: null },
            ],
            unavailable: ["offline-folder"],
          };
        }
        if (cmd === "close_project") return false;
        if (cmd === "save") {
          window.latest = args;
          if (!window.rescue) throw Error("Cancelled recovery");
          if (args.path === "New.ote")
            return { path: "Rescue.ote", backupWarning: "Missed final backup" };
          return null;
        }
      },
    };
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(server.resolvedUrls.local[0]);
  await click("Open project");
  await page.getByTitle("Manage document A.txt").click();
  await click("Remove document");
  await page.getByText(/previous revision, backups/).waitFor();
  await click("Withdrawal copy…");
  await page.getByLabel(/Replace “FictionalName”/).fill("Topic");
  await click("Create encrypted copy");
  await page
    .locator(".passphrase")
    .getByRole("button", { name: "Cancel" })
    .click();
  assert.equal(await page.evaluate(() => window.copy), undefined);
  await click("Create encrypted copy");
  for (const field of await page.locator(".passphrase input").all())
    await field.fill("fictional ocean paper river cloud");
  await click("Encrypt & save");
  await page.getByText("Withdrawal copy saved").waitFor();
  const copy = await page.evaluate(() => window.copy);
  assert.equal(copy.copyFrom, "Study.ote");
  assert.ok(copy.password);
  assert.doesNotMatch(copy.data, /FictionalName|A\.txt/);
  assert.deepEqual(JSON.parse(copy.data).codes, ["Topic"]);
  await page.getByText(/Unencrypted header.*Ote-xyz123/).waitFor();
  await page.getByText(/Unknown or incomplete.*Ote-xxx456/).waitFor();
  await page.getByText(/Could not check offline-folder/).waitFor();
  await click("Check again");
  assert.equal(
    await page.getByRole("button", { name: "Delete", exact: true }).count(),
    1,
  );
  assert.equal(await page.evaluate(() => window.deleted), undefined);
  await page.getByTitle("Close backups").click();
  assert.equal(await page.getByTitle("Undo").isDisabled(), true);
  await click("Project");
  await click("Recent & backups");
  await click("Study.ote");
  await page.getByText(/Restore copy ·/).click();
  await page.getByTitle("Close backups").click();
  await click("Project");
  await click("Close project");
  const edit = page.getByRole("switch", { name: "Edit text" });
  const draft = page.getByLabel("Transcript text");
  await edit.click();
  await draft.fill("The pending correction");
  await click("Save & return");
  await page.getByText(/Cancelled recovery/).waitFor();
  assert.equal(await draft.inputValue(), "The pending correction");
  await page.evaluate(() => (window.rescue = true));
  await click("Save & return");
  await page.getByText(/Missed final backup/).waitFor();
  assert.equal(
    await page.locator("article").textContent(),
    "The pending correction",
  );
  assert.equal(await page.getByTitle("Undo").isDisabled(), true);
  await edit.click();
  await draft.fill("Second change");
  await click("Save & return");
  await page.locator("article").waitFor();
  assert.equal(await page.evaluate(() => window.latest.path), "Rescue.ote");
  assert.deepEqual(errors, []);
  console.log(
    "Withdrawal, unlisted backup isolation, cancelled switches and pending draft recovery passed",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
