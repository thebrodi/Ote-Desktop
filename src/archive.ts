import { unzipSync, strFromU8 } from "fflate";
export const maxBytes = 64 * 1024 * 1024;
export function unpack(bytes: Uint8Array, include: (name: string) => boolean) {
  if (bytes.length > maxBytes) throw Error("Choose a file under 64 MB.");
  let total = 0;
  const seen = new Set<string>();
  return unzipSync(bytes, {
    filter: (entry) => {
      const name = entry.name.toLowerCase();
      if (
        name.startsWith("/") ||
        name.includes("\\") ||
        name.split("/").includes("..") ||
        seen.has(name) ||
        name.includes("\0")
      )
        throw Error("Unsafe or duplicate archive path.");
      seen.add(name);
      if (
        seen.size > 10000 ||
        !Number.isSafeInteger(entry.originalSize) ||
        entry.originalSize < 0 ||
        (total += entry.originalSize) > maxBytes
      )
        throw Error(
          "Archive exceeds the import limit of 64 MB expanded or 10,000 files.",
        );
      return include(name);
    },
  });
}
export function xmlText(bytes: Uint8Array) {
  const xml = strFromU8(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw Error("Unsupported XML declaration.");
  return xml;
}
