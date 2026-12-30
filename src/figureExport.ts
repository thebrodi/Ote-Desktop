// Serialize only the artwork. Never include the editor, transcript or evidence objects.
export function artwork(svg: SVGSVGElement) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.querySelectorAll("[tabindex]").forEach((node) => {
    node.removeAttribute("tabindex");
    node.removeAttribute("role");
    node.removeAttribute("aria-label");
  });
  return new XMLSerializer().serializeToString(copy);
}
export async function renderFigure(svg: SVGSVGElement, format: "svg" | "png") {
  const xml = artwork(svg);
  if (format === "svg") return new TextEncoder().encode(xml);
  const scale = 3;
  const { width, height } = svg.viewBox.baseVal;
  if (
    width * scale > 16384 ||
    height * scale > 16384 ||
    width * height * scale * scale > 32000000
  )
    throw Error(
      "This figure is too large for PNG. Choose SVG or reduce the number of rows or documents.",
    );
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Unable to create PNG. Try SVG.");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw Error("Unable to create PNG. Try SVG.");
  return new Uint8Array(await blob.arrayBuffer());
}
