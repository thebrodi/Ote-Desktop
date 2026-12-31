// Local public fixtures only. No project content is written or logged.
import { chromium } from "playwright";
import { preview } from "vite";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const files = process.argv.slice(2);
assert(files.length, "Pass the downloaded sample paths as arguments.");
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const file of files) {
    const page = await browser.newPage();
    page.setDefaultTimeout(60000);
    await page.addInitScript(() => {
      window.__TAURI_INTERNALS__ = {
        invoke: async (cmd, args) => {
          if (cmd === "project") {
            window.project = JSON.parse(args.data);
            return { path: "sample.ote", data: window.project };
          }
          if (cmd === "export_qdpx") {
            const bytes = Uint8Array.from(args.data);
            const chunks = [];
            for (let k = 0; k < bytes.length; k += 16384)
              chunks.push(String.fromCharCode(...bytes.subarray(k, k + 16384)));
            window.exported = btoa(chunks.join(""));
            return true;
          }
        },
      };
    });
    await page.goto(server.resolvedUrls.local[0]);
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const exchange = async () => {
      const menu = page.getByRole("button", { name: "Project", exact: true });
      if (await menu.isVisible()) await menu.click();
      await page.getByTitle("REFI-QDA Project (.qdpx)").click();
    };
    const load = async (buffer) => {
      await exchange();
      await page.locator(".exchange input[type=file]").setInputFiles({
        name: "sample.qdpx",
        mimeType: "application/zip",
        buffer,
      });
      await page
        .locator(".exchange select, .exchange [role=alert]")
        .first()
        .waitFor();
      if (await page.locator(".exchange [role=alert]").count())
        throw Error("Archive rejected");
      const check = page.locator(".exchange input[type=checkbox]");
      if (await check.count()) await check.check();
      const issues = await page.locator(".exchange li").count();
      await click("Save as Ote project");
      await click("Use unencrypted file");
      await page.locator(".exchange").waitFor({ state: "detached" });
      return {
        issues,
        project: await page.evaluate(() => JSON.stringify(window.project)),
      };
    };
    const { issues, project } = await load(readFileSync(file));
    const result = JSON.parse(
      execFileSync("python3", ["tests/vendor_check.py", resolve(file)], {
        input: project,
        encoding: "utf8",
      }),
    );
    console.log({ ...result, issues });
    if (result.missing || result.extra || result.textErrors) {
      process.exitCode = 1;
      await page.close();
      continue;
    }
    await exchange();
    await click("Export current project");
    await click("Save QDPX");
    const output = Buffer.from(
      await page.evaluate(() => window.exported),
      "base64",
    );
    if (process.env.REFI_XSD) {
      const xml = execFileSync(
        "python3",
        [
          "-c",
          "import io,sys,zipfile;sys.stdout.buffer.write(zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())).read('project.qde'))",
        ],
        { input: output, maxBuffer: 64000000 },
      );
      execFileSync(
        "xmllint",
        ["--noout", "--schema", process.env.REFI_XSD, "-"],
        { input: xml, stdio: ["pipe", "ignore", "pipe"] },
      );
    }
    const again = await load(output);
    function normal(raw) {
      const p = JSON.parse(raw);
      return JSON.stringify([
        p.codes,
        p.details.map((d) => [d.parent, d.definition, d.color]),
        p.docs.map((d) => [
          d.name,
          d.text,
          d.marks.map((m) => [m.start, m.end, m.code, m.memo]).sort(),
          d.attributes,
          d.group,
        ]),
      ]);
    }
    assert(
      normal(project) === normal(again.project),
      "Round trip changed imported text, assignments, annotations, hierarchy or metadata",
    );
    console.log("Ote round trip passed");
    await page.close();
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
