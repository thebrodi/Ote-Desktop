export const encodings = [
  "utf-8",
  "utf-16le",
  "utf-16be",
  "windows-1252",
] as const;
export type Encoding = (typeof encodings)[number];
export function decodeText(bytes: Uint8Array, choice?: Encoding) {
  const encoding =
    choice ??
    (bytes[0] === 255 && bytes[1] === 254
      ? "utf-16le"
      : bytes[0] === 254 && bytes[1] === 255
        ? "utf-16be"
        : "utf-8");
  try {
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    if (text.includes("\u0000")) throw Error();
    return { text, encoding };
  } catch {
    throw Error(
      "Cannot read this text as " +
        encoding.toUpperCase() +
        ". Check the file encoding or save it as UTF-8.",
    );
  }
}
