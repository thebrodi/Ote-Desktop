import { zipSync, strToU8 } from "fflate";
const ns = "http://schemas.openxmlformats.org/";
const rel = ns + "officeDocument/2006/relationships";
function links(type: string, target: string) {
  return `<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`;
}
function escapeXml(s: string) {
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.test(s))
    throw Error("Remove unsupported control characters before export.");
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
// Every cell is literal text, including participant IDs and formula-like input.
export function office(
  rows: string[][],
  format: "docx" | "xlsx",
  source?: (index: number) => string | undefined,
) {
  const documentColumn = rows[0].indexOf("Document");
  for (const [i, row] of rows.entries()) {
    for (const [k, value] of row.entries()) {
      const match = /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/.exec(value);
      if (!match) continue;
      const name = i && (source?.(i) || row[documentColumn]);
      const code = match[0]
        .charCodeAt(0)
        .toString(16)
        .toUpperCase()
        .padStart(4, "0");
      throw Error(
        (name ? "Document “" + name + "” · " : "") +
          "Row " +
          (i + 1) +
          " · " +
          (rows[0][k] || "Column " + (k + 1)) +
          " · unsupported character U+" +
          code +
          " at position " +
          (match.index + 1) +
          ". Correct the source before exporting.",
      );
    }
  }
  const word = format === "docx";
  const main = word ? "word/document.xml" : "xl/workbook.xml";
  const mime = "application/vnd.openxmlformats-officedocument.";
  const files: Record<string, string> = {
    "_rels/.rels": links("officeDocument", main),
    "[Content_Types].xml": `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/${main}" ContentType="${mime}${word ? "wordprocessingml.document" : "spreadsheetml.sheet"}.main+xml"/>${word ? "" : `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${mime}spreadsheetml.worksheet+xml"/>`}</Types>`,
  };
  if (word) {
    const paragraph = (s: string, bold = false) =>
      `<w:p><w:r><w:rPr>${bold ? "<w:b/>" : ""}</w:rPr><w:t xml:space="preserve">${escapeXml(s).replace(/\r?\n/g, '</w:t><w:br/><w:t xml:space="preserve">')}</w:t></w:r></w:p>`;
    // Stack optional fields so even a full selection fits a portrait page.
    const row = (a: string, b: string, head = false) =>
      `<w:tr>${head ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${[a, b].map((cell, i) => `<w:tc><w:tcPr><w:tcW w:w="${i ? 3400 : 5600}" w:type="dxa"/>${head ? '<w:shd w:fill="EDE4EF"/>' : ""}</w:tcPr>${paragraph(cell, head)}</w:tc>`).join("")}</w:tr>`;
    files[main] =
      `<w:document xmlns:w="${ns}wordprocessingml/2006/main"><w:body><w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders><w:insideH w:val="single" w:sz="4" w:color="DDD6DE"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="5600"/><w:gridCol w:w="3400"/></w:tblGrid>${row(rows[0][0], "Details", true)}${rows
        .slice(1)
        .map((r) =>
          row(
            r[0],
            r
              .slice(1)
              .map((s, k) => (s ? rows[0][k + 1] + " · " + s : ""))
              .filter(Boolean)
              .join("\n"),
          ),
        )
        .join("")}</w:tbl><w:p/></w:body></w:document>`;
  } else {
    const sheet = ns + "spreadsheetml/2006/main";
    files[main] =
      `<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="Ote" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    files["xl/_rels/workbook.xml.rels"] = links(
      "worksheet",
      "worksheets/sheet1.xml",
    );
    files["xl/worksheets/sheet1.xml"] =
      `<worksheet xmlns="${sheet}"><cols><col min="1" max="1" width="72" customWidth="1"/>${rows[0].length > 1 ? `<col min="2" max="${rows[0].length}" width="24" customWidth="1"/>` : ""}</cols><sheetData>${rows
        .map(
          (r, i) =>
            `<row r="${i + 1}">${r
              .map((v, k) => {
                if (v.length > 32767)
                  throw Error(
                    "An Excel cell exceeds 32,767 characters. Choose DOCX or fewer fields.",
                  );
                return `<c r="${column(k)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(v.replace(/_x[\da-f]{4}_/gi, (m) => "_x005F_" + m.slice(1)))}</t></is></c>`;
              })
              .join("")}</row>`,
        )
        .join("")}</sheetData></worksheet>`;
  }
  return zipSync(
    Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])),
  );
}

function column(k: number): string {
  if (k >= 16384) throw Error("Too many Excel columns");
  return (
    (k < 26 ? "" : column(Math.floor(k / 26) - 1)) +
    String.fromCharCode(65 + (k % 26))
  );
}
