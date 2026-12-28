const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const fs = await import("fs");
const buf = new Uint8Array(fs.readFileSync("/tmp/test-paper.pdf"));
try {
  const doc = await pdfjs.getDocument({ data: buf, useSystemFonts: true }).promise;
  const page = await doc.getPage(1);
  const tc = await page.getTextContent();
  console.log("OK pages:", doc.numPages, "first text:", tc.items.slice(0, 5).map(i => i.str).join(" "));
} catch (e) {
  console.error("FAILED:", e.message);
}
