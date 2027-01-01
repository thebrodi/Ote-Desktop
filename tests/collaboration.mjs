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
  await page.locator("dialog").getByText("Shared documents · 1").waitFor();
  assert.match(await page.locator(".team-docs").innerText(), /Interview A/);
  assert.doesNotMatch(
    await page.locator(".team-docs").innerText(),
    /Interview B/,
  );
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
  await page.getByText(/Saved quotations stay in your copy/).waitFor();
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
  await page.getByTitle("Quotation collections").click();
  await page.getByText(/Saved quotations stay in this copy/).waitFor();
  await page.getByTitle("Close", { exact: true }).click();
  await page.locator("article").focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Topic");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.copy.docs[0].marks.length === 1);
  await page.evaluate(() => {
    window.copy.docs[0].quotations = [
      {
        start: 0,
        end: 3,
        collection: "Book",
        kind: "Illustrative",
        note: "local",
        original: "One",
      },
    ];
    window.copy.details[0].definition = "Revised by coder";
  });
  await page.evaluate(() => (window.useCopy = false));
  await menu("Open project");
  await menu("Import coding");
  await page.locator(".passphrase input").fill(password);
  await click("Unlock");
  await page.getByText("Saved quotations left in the copy · 1").waitFor();
  await page.getByText("Returned · Revised by coder").waitFor();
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
  await page.getByTitle("Manage Topic", { exact: true }).click();
  await page.getByLabel("Code name", { exact: true }).fill("topic");
  await page.getByText(/Renaming this code can change/).waitFor();
  await page.locator("dialog").getByRole("button", { name: "Cancel" }).click();
  await menu("Project exchange · QDPX");
  await click("Export current project");
  await page.getByText(/Imported coder returns are omitted/).waitFor();
  await page.getByTitle("Close exchange").click();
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
  const receive = async () => {
    await menu("Import coding");
    await page.locator(".passphrase input").fill(password);
    await click("Unlock");
  };
  const undo = () => page.getByTitle("Undo", { exact: true }).click();
  const redo = () => page.getByTitle("Redo", { exact: true }).click();
  await page.evaluate(() =>
    window.copy.docs[1].marks.push({ code: 0, start: 0, end: 3 }),
  );
  await receive();
  await page.getByText(/entire previous return/).waitFor();
  await click("Cancel");
  assert.equal(
    await page.evaluate(
      () => window.study.team.returns[1].docs[1].marks.length,
    ),
    0,
  );
  await receive();
  await click("Replace coding");
  await page.waitForFunction(
    () => window.study.team.returns[1].docs[1].marks.length === 1,
  );
  await page.getByTitle("Remove return from Anna · 1").click();
  await click("Cancel");
  assert.equal(await page.evaluate(() => window.study.team.returns.length), 2);
  await page.getByTitle("Remove return from Anna · 1").click();
  await click("Remove return");
  await page.waitForFunction(() => window.study.team.returns.length === 1);
  assert.equal(
    await page.evaluate(
      () =>
        window.study.team.returns[0].coder.id ===
        window.copy.assignment.coder.id,
    ),
    true,
  );
  await page.getByTitle("Remove return from Anna", { exact: true }).click();
  await click("Remove return");
  await page.waitForFunction(() => !window.study.team);
  await undo();
  await undo();
  await menu("Open project");
  const edit = page.getByRole("switch", { name: "Edit text" });
  await edit.click();
  await page.getByLabel("Transcript text").fill("One two three. Revised.");
  await click("Save & return");
  await page.getByText(/Saving removes this interview/).waitFor();
  await click("Keep editing");
  await click("Cancel");
  assert.equal(await page.evaluate(() => window.study.team.returns.length), 2);
  await edit.click();
  await page.getByLabel("Transcript text").fill("One two three. Revised.");
  await click("Save & return");
  await click("Save changes");
  await page.waitForFunction(() => window.study.team.returns.length === 1);
  assert.deepEqual(
    await page.evaluate(() =>
      window.study.team.returns[0].docs.map((d) => d.id),
    ),
    ["b"],
  );
  await undo();
  await page.waitForFunction(() => window.study.team.returns.length === 2);
  await redo();
  await page.waitForFunction(() => window.study.team.returns.length === 1);
  await undo();
  await page.getByTitle("Manage document Interview A").click();
  await click("Remove document");
  await page.getByText(/returns by Anna · 1, Anna · 2/).waitFor();
  await click("Remove");
  await page.waitForFunction(() => window.study.docs.length === 1);
  assert.equal(await page.evaluate(() => window.study.team.returns.length), 1);
  await page.evaluate(() => {
    window.copy.docs[1].marks.push(
      { code: 0, start: 3, end: 6 },
      { memo: "WITHDRAWN", start: 0, end: 1 },
    );
    window.copy.details[0].definition = "WITHDRAWN";
  });
  await receive();
  await page.getByText("Interview A · missing").waitFor();
  await page.getByText(/Only coding ranges/).waitFor();
  await click("Replace coding");
  await page.waitForFunction(
    () => window.study.team.returns[0].docs[0].marks.length === 2,
  );
  assert.doesNotMatch(
    await page.evaluate(() => JSON.stringify(window.study.team)),
    /WITHDRAWN|Interview A/,
  );
  await page.getByTitle("Remove return from Anna", { exact: true }).click();
  await click("Remove return");
  await page.getByLabel("Compare by").waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  console.log(
    "Offline coding, return review, corrected and partial imports, removal, owner edits and undo/redo passed",
  );
} catch (e) {
  console.error(errors, (await page.locator("body").innerText()).slice(-400));
  throw e;
} finally {
  await browser.close();
  server.httpServer.close();
}
