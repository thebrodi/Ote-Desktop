import { unpack, xmlText } from "./archive";

// unpack filters and checks duplicates in lower case but keeps the original
// ZIP entry names. Apply the same convention when looking up style parts.
export function documentParts(
  bytes: Uint8Array,
  include: (name: string) => boolean,
) {
  const parts: Record<string, Uint8Array | undefined> = {};
  for (const [name, data] of Object.entries(unpack(bytes, include)))
    parts[name.toLowerCase()] = data;
  return parts;
}

export function parsePart(bytes: Uint8Array, description: string) {
  const tree = new DOMParser().parseFromString(
    xmlText(bytes),
    "application/xml",
  );
  if (tree.getElementsByTagNameNS("*", "parsererror").length)
    throw Error(
      "Unreadable " + description + ". Use a checked plain-text copy.",
    );
  return tree.documentElement;
}

export function child(el: Element | undefined, ns: string, name: string) {
  if (!el) return;
  for (const c of el.children)
    if (c.namespaceURI === ns && c.localName === name) return c;
}

// A hidden style can be defined in a different XML part or inherited several
// levels up. Resolve each chain once. Prefer omission for ambiguous styling.
function styleIndex() {
  const parents = new Map<string, string>();
  const flags = new Map<string, number>();
  function add(name: string, parent: string | null, hidden: number) {
    if (parent) parents.set(name, parent);
    flags.set(name, (flags.get(name) ?? 0) | hidden);
  }
  function lookup(name: string | null) {
    if (!name) return 0;
    if (!parents.has(name)) return flags.get(name) ?? 0;
    const visited = new Set<string>();
    for (let id: string | undefined = name; id; id = parents.get(id)) {
      if (visited.has(id))
        throw Error("Circular text styles. Use a checked plain-text copy.");
      visited.add(id);
    }
    let bits = 0;
    for (const id of [...visited].reverse()) {
      bits |= flags.get(id) ?? 0;
      parents.delete(id);
      flags.set(id, bits);
    }
    return bits;
  }
  return { add, lookup };
}

const off = /^(0|off|false)$/i;
export function wordVisibility(
  ns: string,
  files: ReturnType<typeof documentParts>,
) {
  const styles = files["word/styles.xml"];
  const rels = files["word/_rels/document.xml.rels"];
  // Never silently fall back to visible text if the document points to
  // a stylesheet we did not read. No relationship is fetched.
  if (rels) {
    const root = parsePart(rels, "Word relationships");
    for (const rel of root.children) {
      if (!rel.getAttribute("Type")?.endsWith("/styles")) continue;
      const target = rel.getAttribute("Target")?.toLowerCase();
      if (
        !styles ||
        !target ||
        !["styles.xml", "./styles.xml", "/word/styles.xml"].includes(target) ||
        rel.getAttribute("TargetMode") === "External"
      )
        throw Error(
          "Cannot verify Word styles. Use a checked plain-text copy.",
        );
    }
  }
  const index = styleIndex();
  const defaults = new Map<string, string>();
  const kinds = ["vanish", "webHidden", "specVanish"];
  const conditional = 1 << kinds.length;
  function properties(props?: Element, inherited = 0) {
    if (!props) return inherited;
    for (const prop of props.children) {
      if (prop.namespaceURI !== ns) continue;
      const i = kinds.indexOf(prop.localName);
      if (i < 0) continue;
      const mask = 1 << i;
      if (off.test(prop.getAttributeNS(ns, "val") ?? "")) inherited &= ~mask;
      else inherited |= mask;
    }
    return inherited;
  }
  let base = 0;
  if (styles) {
    const root = parsePart(styles, "Word styles");
    if (root.namespaceURI !== ns || root.localName !== "styles")
      throw Error("Unrecognised Word styles. Use a checked plain-text copy.");
    const runDefaults = child(child(root, ns, "docDefaults"), ns, "rPrDefault");
    base = properties(child(runDefaults, ns, "rPr"));
    for (const style of root.getElementsByTagNameNS(ns, "style")) {
      const id = style.getAttributeNS(ns, "styleId");
      if (!id) continue;
      const type = style.getAttributeNS(ns, "type");
      if (type && !off.test(style.getAttributeNS(ns, "default") ?? "0"))
        defaults.set(type, id);
      const parent =
        child(style, ns, "basedOn")?.getAttributeNS(ns, "val") ?? null;
      let flags = properties(child(style, ns, "rPr"));
      for (const part of style.children) {
        if (
          part.namespaceURI === ns &&
          part.localName === "tblStylePr" &&
          properties(child(part, ns, "rPr"))
        )
          flags |= conditional;
      }
      index.add(id, parent, flags);
    }
  }
  function style(props: Element | undefined, tag: string, type: string) {
    const ref = child(props, ns, tag)?.getAttributeNS(ns, "val");
    return index.lookup(ref ?? defaults.get(type) ?? null);
  }
  return {
    table(el: Element) {
      const flags = style(child(el, ns, "tblPr"), "tblStyle", "table");
      if (flags & conditional)
        throw Error(
          "Conditional hidden table text. Use a checked plain-text copy.",
        );
      return flags;
    },
    paragraph: (el: Element) =>
      base | style(child(el, ns, "pPr"), "pStyle", "paragraph"),
    run(el: Element, inherited: number) {
      const props = child(el, ns, "rPr");
      return (
        properties(props, inherited | style(props, "rStyle", "character")) !== 0
      );
    },
  };
}

export const officeNS = "urn:oasis:names:tc:opendocument:xmlns:office:1.0";
export const textNS = "urn:oasis:names:tc:opendocument:xmlns:text:1.0";
const styleNS = "urn:oasis:names:tc:opendocument:xmlns:style:1.0";
export function odtVisibility(content: Element, styles?: Uint8Array) {
  const index = styleIndex();
  function collect(root: Element) {
    for (const item of root.getElementsByTagNameNS(styleNS, "*")) {
      if (item.localName !== "style" && item.localName !== "default-style")
        continue;
      const family = item.getAttributeNS(styleNS, "family");
      if (family !== "paragraph" && family !== "text") continue;
      const name = item.getAttributeNS(styleNS, "name") ?? "";
      const base = item.getAttributeNS(styleNS, "parent-style-name") ?? "";
      const display = child(item, styleNS, "text-properties")?.getAttributeNS(
        textNS,
        "display",
      );
      index.add(
        family + "/" + name,
        name ? family + "/" + base : null,
        Number(display === "none"),
      );
    }
  }
  if (styles) {
    const root = parsePart(styles, "OpenDocument styles");
    if (root.namespaceURI !== officeNS || root.localName !== "document-styles")
      throw Error(
        "Unrecognised OpenDocument styles. Use a checked plain-text copy.",
      );
    collect(root);
  }
  collect(content);
  return (el: Element, paragraph: boolean) => {
    const display = el.getAttributeNS(textNS, "display");
    const hidden = el.getAttributeNS(textNS, "is-hidden");
    if (display === "none" || (hidden !== null && !off.test(hidden)))
      return true;
    if (
      (display === "condition" ||
        el.localName === "hidden-text" ||
        el.localName === "hidden-paragraph") &&
      hidden === null
    )
      return true;
    const family = paragraph ? "paragraph/" : "text/";
    const styles = [
      el.getAttributeNS(textNS, "style-name"),
      el.getAttributeNS(textNS, "cond-style-name"),
      ...(el.getAttributeNS(textNS, "class-names") ?? "").split(/\s+/),
    ];
    return (
      styles.some((name) => name && index.lookup(family + name)) ||
      !!index.lookup(family)
    );
  };
}
