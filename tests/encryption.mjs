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
    let project = { docs: [], codes: [] };
    let opening = false;
    window.calls = [];
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args = {}) => {
        if (cmd === "project" && args.password === "zzzzzzzzzzzzzzzz")
          throw "Passphrase: too predictable.";
        window.calls.push([cmd, !!args.password, !!args.encryptedCopy]);
        if (cmd === "project" && !args.data) {
          opening = true;
          return { locked: true };
        }
        if (cmd === "project") project = JSON.parse(args.data);
        if (cmd === "unlock" && args.password !== "practice only 2026")
          throw Error("Could not unlock this project.");
        if (cmd === "unlock" && opening) {
          opening = false;
          return {
            data: project,
            path: "Test.ote",
            encrypted: true,
            notice:
              "This project is already open in another Ote window. Different encrypted file at a known path. An older revision of this project was opened.",
          };
        }
        if (cmd === "recovery")
          return args.action === "restore"
            ? { locked: true, restore: true }
            : {
                recent: [],
                copies: [
                  { path: "Test.ote", created: 1, id: 2, file: "backup.ote" },
                ],
                folder: "folder",
              };
        return { data: project, path: "Test.ote", encrypted: true };
      },
    };
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const fill = (value) =>
    page.getByLabel("Passphrase", { exact: true }).fill(value);
  const modal = page.locator(".passphrase");
  const menu = () => click("Project");
  await page.goto(server.resolvedUrls.local[0]);
  await click("New project");
  for (const [phrase, warning] of [
    ["too short", /at least 15 characters\.$/],
    [" trailing example", /Remove leading/],
    ["zzzzzzzzzzzzzzzz", /too predictable/],
  ]) {
    await fill(phrase);
    await page.getByLabel("Confirm passphrase").fill(phrase);
    await click("Encrypt & save");
    await page.getByText(warning).waitFor();
  }
  await fill("practice only 2026");
  await page.getByLabel("Confirm passphrase").fill("unmatched");
  await click("Encrypt & save");
  await page.getByText(/passphrases differ/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.calls), []);
  await page.getByLabel("Confirm passphrase").fill("practice only 2026");
  await click("Encrypt & save");
  await page.getByLabel("Encrypted project").waitFor();
  await menu();
  await click("Save as");
  await menu();
  await click("Open project");
  await fill("incorrect");
  await click("Unlock");
  await page.getByText(/Could not unlock/).waitFor();
  assert.equal(await page.getByText(/already open/).count(), 0);
  await fill("practice only 2026");
  await click("Unlock");
  await modal.waitFor({ state: "detached" });
  const notice = page.getByRole("alert");
  assert.match(
    await notice.innerText(),
    /already open.*Different encrypted file.*older revision/,
  );
  await notice.getByRole("button").click();
  await notice.waitFor({ state: "detached" });
  await menu();
  await click("Recent & backups");
  await page.getByText(/Restore copy ·/).click();
  await page.getByText("Restore encrypted backup").waitFor();
  await fill("practice only 2026");
  await click("Unlock");
  await modal.waitFor({ state: "detached" });
  assert.equal(await notice.count(), 0);
  await menu();
  await click("Copy with new passphrase");
  await click("Cancel");
  assert.deepEqual(await page.evaluate(() => window.calls.slice(0, 3)), [
    ["project", true, false],
    ["project", false, true],
    ["project", false, false],
  ]);
  assert.equal(
    await page.evaluate(() => localStorage.length + sessionStorage.length),
    0,
  );
  assert.deepEqual(errors, []);
  await menu();
  await click("Close project");
  await page
    .getByRole("button", { name: "New project", exact: true })
    .waitFor();
  console.log(
    "Passphrase checks, encrypted Save as, retry, open warnings, restore, cancel and close passed",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
