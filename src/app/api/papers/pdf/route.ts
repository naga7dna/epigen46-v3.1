import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

/**
 * GET /api/papers/pdf?url=<pdf url>
 * Proxies an open-access PDF through our own origin so pdf.js can load it
 * without CORS problems, and so the browser never leaks a Referer to the
 * publisher. Same allowlist as /api/papers/fulltext.
 */

const ALLOWED = [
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

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const url = (searchParams.get("url") ?? "").trim();
  if (!url || !/^https?:\/\//i.test(url)) {
    return NextResponse.json({ error: "valid url required" }, { status: 400 });
  }
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return NextResponse.json({ error: "invalid url" }, { status: 400 });
  }
  if (!ALLOWED.some((h) => host === h || host.endsWith("." + h))) {
    return NextResponse.json({ error: "host not allowed" }, { status: 403 });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "epigen46-research/1.0 (open-access PDF reader)" },
    });
    clearTimeout(timer);
    if (!res.ok) return NextResponse.json({ error: "pdf-fetch-failed" }, { status: 502 });

    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (bytes.byteLength > 25 * 1024 * 1024) {
      return NextResponse.json({ error: "pdf-too-large" }, { status: 413 });
    }
    const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
    if (!isPdf) return NextResponse.json({ error: "not-a-pdf" }, { status: 415 });

    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(bytes.byteLength),
        /* cached for an hour — re-opening a paper is instant */
        "Cache-Control": "private, max-age=3600",
        "Content-Disposition": "inline",
      },
    });
  } catch {
    return NextResponse.json({ error: "proxy-failed" }, { status: 500 });
  }
}
