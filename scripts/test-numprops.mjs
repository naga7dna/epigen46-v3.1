/* reproduce what the browser does: getDocument({ url }) via proxy */
const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const doc = await pdfjs.getDocument({ url: "http://localhost:3000/api/papers/pdf?url=https%3A%2F%2Farxiv.org%2Fpdf%2F2603.02799v1" }).promise;
console.log("numPages via url:", doc.numPages);
