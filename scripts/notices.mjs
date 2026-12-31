// Run from the repository root after npm ci. Cargo resolves both target graphs.
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
const read = (file) => readFileSync(file, "utf8");
const packages = new Map(),
  texts = new Map();
function add(label, folder, license, fallback, link) {
  if (packages.has(label)) return;
  const paths = readdirSync(folder)
    .filter((f) => /^(licen[sc]e|copying|unlicense|notice)([._-]|$)/i.test(f))
    .sort()
    .map((f) => join(folder, f))
    .filter((f) => statSync(f).isFile());
  if (!paths.length && fallback)
    paths.push("scripts/licenses/" + fallback + ".txt");
  if (!paths.length) throw Error("Missing license for " + label);
  const ids = paths.map((path) => {
    const text = read(path)
      .replaceAll("\r\n", "\n")
      .replace(/[ \t]+$/gm, "")
      .trim();
    if (!texts.has(text)) texts.set(text, texts.size + 1);
    return texts.get(text);
  });
  packages.set(label, [license, link, ids]);
}
for (const [dir, entry] of Object.entries(
  JSON.parse(read("package-lock.json")).packages,
)) {
  if (!dir || entry.dev || entry.optional) continue;
  const info = JSON.parse(read(join(dir, "package.json")));
  add(
    "npm " + info.name + " " + info.version,
    dir,
    entry.license || info.license,
    null,
    "https://www.npmjs.com/package/" + info.name + "/v/" + info.version,
  );
}
for (const target of ["aarch64-apple-darwin", "x86_64-pc-windows-msvc"]) {
  const cargo = (cmd, ...args) =>
    execFileSync(
      "cargo",
      [cmd, "--manifest-path", "src-tauri/Cargo.toml", "--locked", ...args],
      { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
    );
  const tree = new Set(
    cargo("tree", "--target", target, "-e", "normal,build", "--prefix", "none")
      .split("\n")
      .map((line) => line.split(" ").slice(0, 2).join(" ")),
  );
  for (const p of JSON.parse(
    cargo("metadata", "--format-version", "1", "--filter-platform", target),
  ).packages) {
    if (!p.source || !tree.has(p.name + " v" + p.version)) continue;
    const fallback =
      p.name === "selectors" ? "MPL-2.0" : p.repository?.split("/").at(-1);
    add(
      "Rust " + p.name + " " + p.version,
      dirname(p.manifest_path),
      p.license,
      fallback,
      "https://crates.io/crates/" + p.name + "/" + p.version,
    );
  }
}
const lines = [
  "Ote third-party notices",
  "Includes web dependencies and the macOS and Windows Rust build graphs. Some components are platform-specific or only used at build time. The numbers after each package refer to the license texts below.",
  "",
];
for (const [name, [license, url, ids]] of [...packages].sort(([a], [b]) =>
  a.localeCompare(b, "en"),
))
  lines.push(name + " · " + license + " · [" + ids.join(", ") + "]", url, "");
for (const [text, id] of texts) lines.push("[" + id + "]", text, "");
const result = lines.join("\n");
if (/\/Users\/|\\Users\\|\x00/.test(result))
  throw Error("Unexpected local path or binary notice");
writeFileSync("public/licenses/third-party.txt", result);
console.log(packages.size + " dependencies, " + texts.size + " notice texts");
