import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
import { chromium } from "playwright";
import { preview } from "vite";

function fixture(name, parts) {
  return {
    name,
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync(
        Object.fromEntries(
          Object.entries(parts).map(([k, v]) => [k, strToU8(v)]),
        ),
      ),
    ),
  };
}
const wordNS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const odf = "urn:oasis:names:tc:opendocument:xmlns:";
const odtNS =
  'xmlns:o="' +
  odf +
  'office:1.0" xmlns:t="' +
  odf +
  'text:1.0" xmlns:s="' +
  odf +
  'style:1.0"';
const odt = (body, styles = "") =>
  `<o:document-content ${odtNS}>${styles}<o:body><o:text>${body}</o:text></o:body></o:document-content>`;
const docx = (body, ns = wordNS) =>
  `<x:document xmlns:x="${ns}"><x:body>${body}</x:body></x:document>`;
const styleRef = (target) =>
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="${target}"/></Relationships>`;
const odtFile = fixture("Revised.odt", {
  "content.xml": odt(
    `
 <t:tracked-changes><t:changed-region><t:deletion>
 <t:p>PRIVATE deletion</t:p></t:deletion></t:changed-region></t:tracked-changes>
 <t:h>Interview</t:h>
 <t:p>Before<o:annotation><t:p>PRIVATE comment<t:s t:c="99999999"/></t:p>
 <o:creator>PRIVATE author</o:creator></o:annotation><t:s t:c="2"/><t:change-start/>
 <t:span>now</t:span><t:change-end/><o:annotation-end/><t:note>
 <t:note-citation>1</t:note-citation><t:note-body><t:p>PRIVATE footnote</t:p></t:note-body></t:note>
 <t:tab/>after<t:line-break/><t:span t:style-name="Derived">PRIVATE style</t:span>done.</t:p>
 <t:section t:display="none"><t:p>PRIVATE section</t:p></t:section>
 <t:p><t:span t:class-names="Standard Hidden">PRIVATE class</t:span>OK.</t:p>
 <t:p>PRIVATE earlier<t:hidden-paragraph t:is-hidden="true"/></t:p>
 <t:p><t:hidden-text t:is-hidden="true">PRIVATE field</t:hidden-text>Visible.</t:p>`.replaceAll(
      ">\n <",
      "><",
    ),
    '<o:automatic-styles><s:style s:name="Derived" s:family="text" s:parent-style-name="Hidden"/></o:automatic-styles>',
  ),
  "styles.xml": `<o:document-styles ${odtNS}><o:styles><s:style s:name="Hidden" s:family="text"><s:text-properties t:display="none"/></s:style></o:styles></o:document-styles>`,
});
const wordFile = fixture("Interview.docx", {
  "word/document.xml": docx(`
 <x:p>
 <x:r><x:t>One </x:t></x:r>
 <x:r><x:rPr><x:vanish/></x:rPr><x:t>PRIVATE direct</x:t><x:tab/></x:r>
 <x:r><x:rPr><x:webHidden x:val="on"/></x:rPr><x:t>PRIVATE web</x:t></x:r>
 <x:r><x:rPr><x:rStyle x:val="Masked"/></x:rPr><x:t>PRIVATE inherited</x:t></x:r>
 <x:r><x:rPr><x:vanish x:val="0"/></x:rPr><x:t>two</x:t></x:r>
 <x:r><x:sym x:font="Wingdings" x:char="F04A"/><x:sym/></x:r>
 <x:r><x:rPr><x:rPrChange><x:rPr><x:vanish/></x:rPr></x:rPrChange></x:rPr><x:t> three</x:t></x:r>
 <x:del><x:r><x:delText>PRIVATE deleted</x:delText></x:r></x:del>
 <x:ins><x:r><x:t>.</x:t></x:r></x:ins>
 </x:p>
 <x:tbl><x:tr><x:trPr><x:del/></x:trPr><x:tc><x:p><x:r><x:t>PRIVATE row</x:t></x:r></x:p></x:tc></x:tr></x:tbl>
 <x:p><x:pPr><x:pStyle x:val="Redacted"/></x:pPr><x:r><x:t>PRIVATE paragraph</x:t></x:r>
 <x:r><x:rPr><x:vanish x:val="off"/></x:rPr><x:t>Visible.</x:t></x:r></x:p>`),
  "word/_rels/document.xml.rels": styleRef("Styles.xml"),
  "word/Styles.xml": `<w:styles xmlns:w="${wordNS}">
 <w:style w:type="character" w:styleId="Masked"><w:basedOn w:val="Hidden"/></w:style>
 <w:style w:type="character" w:styleId="Hidden"><w:rPr><w:vanish w:val="true"/></w:rPr></w:style>
 <w:style w:type="paragraph" w:styleId="Redacted"><w:rPr><w:vanish/></w:rPr></w:style>
 </w:styles>`,
  "word/header1.xml": "PRIVATE header",
  "word/footer2.xml": "PRIVATE footer",
});
const strictNS = "http://purl.oclc.org/ooxml/wordprocessingml/main";
const strict = fixture("Strict.docx", {
  "word/document.xml": docx(
    '<x:p><x:r><x:t>PRIVATE default</x:t></x:r><x:r><x:rPr><x:vanish x:val="false"/></x:rPr><x:t>Shown.</x:t></x:r></x:p>',
    strictNS,
  ),
  "word/styles.xml": `<w:styles xmlns:w="${strictNS}"><w:docDefaults><w:rPrDefault><w:rPr><w:vanish/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>`,
});
const server = await preview({ preview: { host: "127.0.0.1" } });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 850, height: 550 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    window.writes = [];
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        if (cmd === "project")
          return {
            data: { docs: [], codes: [] },
            path: "Study.ote",
            encrypted: true,
          };
        if (cmd === "save" || cmd === "share_coding") {
          window.writes.push(args.data);
          return cmd === "share_coding" ? true : null;
        }
      },
    };
  });
  await page.goto(server.resolvedUrls.local[0]);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const files = async (list) => {
    await page
      .locator("aside")
      .first()
      .getByRole("button", { name: "Import", exact: true })
      .click();
    await page
      .locator(".import-body input[type=file]")
      .first()
      .setInputFiles(list);
    await page.locator(".issue").first().waitFor();
  };
  const text = () => page.locator(".preview-text").textContent();
  await click("Open project");
  await files([odtFile, wordFile, strict]);
  assert.equal(
    await text(),
    "Interview\nBefore  now\tafter\ndone.\nOK.\nVisible.",
  );
  const notes = await page.locator(".issue").innerText();
  for (const pattern of [
    /Revised.odt · Tracked/,
    /Revised.odt · Comments/,
    /Revised.odt · Footnotes/,
    /Revised.odt · Hidden/,
    /Interview.docx · Hidden/,
    /Interview.docx · Headers and footers/,
    /Interview.docx · Font-specific symbols/,
    /Strict.docx · Hidden/,
  ])
    assert.match(notes, pattern);
  assert.equal(notes.match(/Interview.docx · Hidden/g).length, 1);
  assert.doesNotMatch(notes, /PRIVATE/);
  await click("Interview.docx");
  assert.equal(await text(), "One two three.\nVisible.");
  await click("Strict.docx");
  assert.equal(await text(), "Shown.");
  await click("Import selected");
  await page.locator("article").waitFor();
  await click("Project");
  await click("Share for coding");
  await page.getByLabel("Protect with passphrase").uncheck();
  await click("Export copy");
  await click("Done");
  const writes = await page.evaluate(() => window.writes);
  assert.equal(writes.length, 2);
  for (const data of writes) {
    assert.doesNotMatch(data, /PRIVATE/);
    assert.deepEqual(
      JSON.parse(data).docs.map((d) => d.text),
      [
        "Interview\nBefore  now\tafter\ndone.\nOK.\nVisible.",
        "One two three.\nVisible.",
        "Shown.",
      ],
    );
  }
  await files([
    fixture("Bad.odt", {
      "content.xml": odt('<t:p><t:s t:c="0"/>PRIVATE</t:p>'),
    }),
    fixture("Unreadable.docx", {
      "word/document.xml": docx("<x:p><x:r><x:t>PRIVATE</x:t></x:r></x:p>"),
      "word/styles.xml": "<broken>",
    }),
    fixture("MissingStyles.docx", {
      "word/document.xml": docx("<x:p><x:r><x:t>PRIVATE</x:t></x:r></x:p>"),
      "word/_rels/document.xml.rels": styleRef("styles.xml"),
    }),
    fixture("Conditional.docx", {
      "word/document.xml": docx(
        '<x:tbl><x:tblPr><x:tblStyle x:val="Mask"/></x:tblPr><x:tr><x:tc><x:p><x:r><x:t>PRIVATE</x:t></x:r></x:p></x:tc></x:tr></x:tbl>',
      ),
      "word/styles.xml": `<w:styles xmlns:w="${wordNS}"><w:style w:type="table" w:styleId="Mask"><w:tblStylePr w:type="firstRow"><w:rPr><w:vanish/></w:rPr></w:tblStylePr></w:style></w:styles>`,
    }),
    fixture("Loop.odt", {
      "content.xml": odt(
        '<t:p t:style-name="A">PRIVATE</t:p>',
        '<o:automatic-styles><s:style s:name="A" s:family="paragraph" s:parent-style-name="A"/></o:automatic-styles>',
      ),
    }),
    fixture("OnlyNotes.odt", {
      "content.xml": odt("<o:annotation><t:p>PRIVATE</t:p></o:annotation>"),
    }),
    fixture("Empty.docx", {
      "word/document.xml": docx(
        "<x:p><x:r><x:rPr><x:vanish/></x:rPr><x:t>PRIVATE</x:t></x:r></x:p>",
      ),
    }),
  ]);
  const problems = await page.locator(".issue").innerText();
  for (const problem of [
    /Invalid space count/,
    /Unreadable Word styles/,
    /Cannot verify Word styles/,
    /Conditional hidden table text/,
    /Circular text styles/,
    /No readable text/,
    /Hidden text omitted/,
  ])
    assert.match(problems, problem);
  assert.doesNotMatch(problems, /PRIVATE/);
  assert.equal(
    await page.getByRole("button", { name: "Import selected" }).isDisabled(),
    true,
  );
  assert.equal(await page.locator(".preview").count(), 0);
  await click("Cancel");
  assert.equal(await page.evaluate(() => window.writes.length), 2);
  assert.deepEqual(errors, []);
  console.log(
    "ODT and DOCX omissions, visibility, import notes, saved text, shared copies and invalid inputs passed",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
