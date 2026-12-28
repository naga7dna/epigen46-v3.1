const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const fs = await import("fs");
const buf = new Uint8Array(fs.readFileSync("/tmp/p26115.pdf"));
const doc = await pdfjs.getDocument({ data: buf }).promise;
console.log("reported numPages:", doc.numPages);
const page = await doc.getPage(1);
const tc = await page.getTextContent();
console.log("first text:", tc.items.slice(0, 4).map(i => i.str).join(" ").slice(0, 100));
