import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 30;

/**
 * GET /api/papers/details?title=…&paperId=…
 * Fetch the COMPLETE record for one paper from Semantic Scholar: full
 * abstract (never truncated), DOI, open-access PDF url, full author list,
 * venue, publication date, citation count and fields-of-study.
 * (Req 4 v2: "clicking a paper should show the full abstract / full paper")
 */

type S2Details = {
  paperId?: string;
  title?: string;
  abstract?: string | null;
  year?: number | null;
  venue?: string | null;
  publicationDate?: string | null;
  citationCount?: number | null;
  authors?: { name?: string }[] | null;
  journal?: { name?: string } | null;
  externalIds?: Record<string, string> | null;
  openAccessPdf?: { url?: string } | null;
  fieldsOfStudy?: string[] | null;
  tldr?: { text?: string } | null;
};

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const title = (searchParams.get("title") ?? "").trim();
  const paperId = (searchParams.get("paperId") ?? "").trim();

  if (!title && !paperId) {
    return NextResponse.json({ error: "title or paperId required" }, { status: 400 });
  }

  const fields =
    "title,abstract,year,venue,publicationDate,citationCount,authors,journal,externalIds,openAccessPdf,fieldsOfStudy,tldr";

  /* match by paperId when we have a real S2 id, else title-match search */
  const url = paperId && !paperId.startsWith("s2-")
    ? `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(paperId)}?fields=${fields}`
    : `https://api.semanticscholar.org/graph/v1/paper/search/match?query=${encodeURIComponent(title)}&fields=${fields}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, 1200 + attempt * 1400));
        continue;
      }
      if (!res.ok) return NextResponse.json({ error: "not-found" }, { status: 404 });
      /* /search/match wraps the paper in { data: [...] } */
      const json = (await res.json()) as S2Details & { data?: S2Details[] };
      const p = json.data?.[0] ?? json;
      if (!p?.title) return NextResponse.json({ error: "not-found" }, { status: 404 });

      return NextResponse.json({
        details: {
          paperId: p.paperId,
          title: p.title,
          abstract: p.abstract ? p.abstract.replace(/\s+/g, " ").trim() : null,
          tldr: p.tldr?.text ?? null,
          year: p.year ?? null,
          venue: p.venue ?? null,
          journal: p.journal?.name ?? null,
          publicationDate: p.publicationDate ?? null,
          citationCount: p.citationCount ?? null,
          authors: (p.authors ?? []).map((a) => a.name).filter(Boolean),
          doi: p.externalIds?.DOI ?? null,
          pmid: p.externalIds?.PubMed ?? null,
          arxiv: p.externalIds?.ArXiv ?? null,
          pdfUrl: p.openAccessPdf?.url ?? null,
          fieldsOfStudy: p.fieldsOfStudy ?? [],
        },
      });
    } catch {
      /* retry */
    }
  }
  return NextResponse.json({ error: "semantic-scholar-unavailable" }, { status: 503 });
}
