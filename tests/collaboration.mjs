import { chromium } from "playwright";
import { preview } from "vite";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 980, height: 660 } });
page.setDefaultTimeout(5000);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const menu = async (name) => {
  await click("Project");
  await click(name);
};
try {
  await page.addInitScript(() => {
    window.study = {
      docs: [
        {
          id: "a",
          name: "Interview A",
          text: "One two three.",
          marks: [
            { start: 0, end: 3, code: 0 },
            { start: 4, end: 7, memo: "sensitive" },
          ],
        },
        { id: "b", name: "Interview B", text: "sensitive", marks: [] },
      ],
      codes: ["Topic"],
      history: [{ date: "now", event: "sensitive" }],
    };
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        if (cmd === "project")
          return {
            path: window.useCopy ? "Anna.ote" : "Study.ote",
            data: structuredClone(window.useCopy ? window.copy : window.study),
          };
        if (cmd === "share_coding") {
          window.copy = JSON.parse(args.data);
          window.secure = !!args.password;
          return true;
        }
        if (cmd === "save") {
          if (window.useCopy) window.copy = JSON.parse(args.data);
          else window.study = JSON.parse(args.data);
          return null;
        }
        if (cmd === "import_coding")
          return args.password
            ? { data: structuredClone(window.copy) }
            : { locked: true };
      },
    };
  });
  await page.goto(server.resolvedUrls.local[0]);
  await click("Open project");
  await menu("Share for coding");
  assert.equal(
    await page.getByLabel("Include existing coding").isChecked(),
    false,
  );
  const notes = page.getByLabel("Include memos and annotations");
  assert.equal(await notes.isChecked(), false);
  await notes.check();
  assert.equal(
    await page.getByLabel("Include existing coding").isChecked(),
    false,
  );
  await page.getByText("Documents ·", { exact: false }).first().click();
  await page.getByLabel("Interview B").uncheck();
  assert.equal(await notes.isDisabled(), true);
  assert.equal(await notes.isChecked(), false);
  await page.getByLabel("Allow new codes").uncheck();
  await click("Export copy");
  const password = "fictional long sample words";
  for (const input of await page.locator(".passphrase input").all())
    await input.fill(password);
  await click("Encrypt & save");
  await click("Done");
  assert.equal(await page.evaluate(() => window.secure), true);
  assert.equal(
    await page.evaluate(() =>
      JSON.stringify(window.copy).includes("sensitive"),
    ),
    false,
  );
  assert.equal(await page.evaluate(() => window.study.team), undefined);
  await page.evaluate(() => (window.useCopy = true));
  await menu("Open project");
  await page.getByLabel("Your name or initials").fill("Anna");
  await click("Start coding");
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.equal(
    await page.getByTitle("Undo", { exact: true }).isDisabled(),
    true,
  );
  assert.equal(
    await page.getByRole("switch", { name: "Edit text" }).isDisabled(),
    true,
  );
  assert.equal(
    await page.getByTitle("Create code", { exact: true }).isDisabled(),
    true,
  );
  await page.locator("article").focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Topic");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.copy.docs[0].marks.length === 1);
  await page.evaluate(() => (window.useCopy = false));
  await menu("Open project");
  await menu("Import coding");
  await page.locator(".passphrase input").fill(password);
  await click("Unlock");
  await page.getByLabel("Your name or initials").fill("Peter");
  await click("Import coding");
  await page.locator(".team-row").waitFor();
  assert.equal(await page.locator(".team-row p").count(), 2);
  assert.equal(
    await page.locator(".team-source small").innerText(),
    "Same coding",
  );
  await page.getByLabel("Coding filter").selectOption("Different coding");
  await page.getByText("No matching coded passages").waitFor();
  await page.getByLabel("Compare by").selectOption("Codes");
  await page.getByLabel("Align by").waitFor();
  await menu("Import coding");
  await page.locator(".passphrase input").fill(password);
  await click("Unlock");
  await page.getByText(/already imported/).waitFor();
  assert.equal(await page.evaluate(() => window.study.team.returns.length), 1);
  await page.getByRole("alert").getByRole("button").click();
  await page.getByTitle("Undo", { exact: true }).click();
  await page.getByLabel("Compare by").waitFor({ state: "hidden" });
  await page.getByTitle("Redo", { exact: true }).click();
  await page.getByLabel("Compare by").selectOption("Coders");
  await page.locator(".team-source").click();
  await page.locator("article [data-active]").first().waitFor();
  await menu("Share for coding");
  await page.getByLabel("Include existing coding").check();
  await page.getByLabel("Include memos and annotations").check();
  await page.getByLabel("Protect with passphrase").uncheck();
  await click("Export copy");
  await click("Done");
  assert.equal(await page.evaluate(() => window.copy.docs[0].marks.length), 2);
  assert.equal(await page.evaluate(() => window.copy.team), undefined);
  await page.evaluate(() => (window.useCopy = true));
  await menu("Open project");
  await page.getByLabel("Your name or initials").fill("Anna");
  await click("Start coding");
  await page.locator("dialog").waitFor({ state: "hidden" });
  assert.equal(await page.getByTitle("Remove code from passage").count(), 0);
  assert.equal(
    await page.getByTitle("Create code", { exact: true }).isEnabled(),
    true,
  );
  await page.locator("article").focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
  await click("New code");
  await page.getByLabel("Code name", { exact: true }).fill("Support");
  await page.getByLabel("Code name", { exact: true }).press("Enter");
  await page.waitForFunction(() => window.copy.docs[0].marks.length === 3);
  await page.evaluate(() => {
    window.useCopy = false;
    window.secure = false;
  });
  await menu("Open project");
  await menu("Import coding");
  await page.locator(".passphrase input").fill(password);
  await click("Unlock");
  await click("Import coding");
  await page.getByLabel("Left coder").selectOption("1");
  assert.match(
    await page.getByLabel("Right coder").locator("option:checked").innerText(),
    /Anna · 2/,
  );
  assert.equal(await page.locator(".team-row").count(), 2);
  assert.equal(
    await page.evaluate(
      () => window.study.team.returns[1].docs[0].marks.length,
    ),
    1,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Independent copy, encrypted prompts, coder identity, comparison, duplicate import and undo/redo passed",
  );
} catch (e) {
  console.error(errors, (await page.locator("body").innerText()).slice(-400));
  throw e;
} finally {
  await browser.close();
  server.httpServer.close();
}
