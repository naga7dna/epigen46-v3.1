import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

/**
 * GET /api/papers/fulltext?url=<pdf url>
 * Downloads an open-access PDF and extracts its full text server-side so
 * the user can READ THE WHOLE PAPER inside epigen46 (Req 3/4 v2): in the
 * details modal and in the annotation workspace.
 * Returns { text, pages, truncated } — text is capped at ~90k chars to
 * stay light for the client and the AI context.
 */

type PdfDocLike = {
  numPages: number;
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>;
};

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const url = (searchParams.get("url") ?? "").trim();

  if (!url || !/^https?:\/\//i.test(url)) {
    return NextResponse.json({ error: "valid url required" }, { status: 400 });
  }
  /* only follow PDFs from known scholarly hosts to avoid abuse */
  const allowed = [
    "semanticscholar.org",
    "arxiv.org",
    "ncbi.nlm.nih.gov",
    "europepmc.org",
    "pmc.ncbi.nlm.nih.gov",
    "biorxiv.org",
    "medrxiv.org",
    "doi.org",
    "nature.com",
    "science.org",
    "cell.com",
    "thelancet.com",
    "plos.org",
    "frontiersin.org",
    "mdpi.com",
    "springer.com",
    "wiley.com",
    "sciencedirect.com",
  ];
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return NextResponse.json({ error: "invalid url" }, { status: 400 });
  }
  if (!allowed.some((h) => host === h || host.endsWith("." + h))) {
    return NextResponse.json({ error: "host not allowed" }, { status: 403 });
  }

  try {
    /* download the PDF (10 MB cap) */
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "epigen46-research/1.0 (open-access PDF reader)" },
    });
    clearTimeout(timer);
    if (!res.ok) return NextResponse.json({ error: "pdf-fetch-failed" }, { status: 502 });

    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "pdf-too-large" }, { status: 413 });
    }
    const isPdf =
      buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46; /* %PDF */
    if (!isPdf) return NextResponse.json({ error: "not-a-pdf" }, { status: 415 });

    /* extract text with pdf.js (legacy Node build). Under Next.js the worker
       file isn't at a stable bundled path, so point the fake-worker loader
       at the bare module specifier — Node resolves it from node_modules. */
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    (pdfjs as unknown as { GlobalWorkerOptions: { workerSrc: string } }).GlobalWorkerOptions.workerSrc =
      "pdfjs-dist/legacy/build/pdf.worker.mjs";
    const getDocument = (pdfjs as unknown as {
      getDocument: (o: Record<string, unknown>) => { promise: Promise<PdfDocLike> };
    }).getDocument;
    const doc = await getDocument({ data: buf, useSystemFonts: true, isEvalSupported: false }).promise;
    const MAX_CHARS = 90000;
    let text = "";
    let pages = doc.numPages;
    let truncated = false;
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const pageText = tc.items.map((it: unknown) => (typeof (it as { str?: string }).str === "string" ? (it as { str: string }).str : "")).join(" ");
      if (text.length + pageText.length > MAX_CHARS) {
        text += " " + pageText.slice(0, MAX_CHARS - text.length);
        pages = i;
        truncated = true;
        break;
      }
      text += "\n\n" + pageText;
    }
    text = text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (!text) return NextResponse.json({ error: "no-text-layer" }, { status: 422 });

    return NextResponse.json({ text, pages, truncated });
  } catch (e) {
    console.error("[fulltext] extraction failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "extraction-failed" }, { status: 500 });
  }
}
