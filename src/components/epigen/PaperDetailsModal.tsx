"use client";

import { useEffect, useState } from "react";
import {
  BookOpenCheck,
  Bookmark,
  BookmarkCheck,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Network,
  Quote,
  Sparkles,
  X,
} from "lucide-react";
import type { Paper } from "@/lib/types";
import { useEpigenStore } from "@/lib/store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { SourceBadge } from "./PaperList";
import { PublicationLogo, pubKeyFromSource } from "./PublicationLogos";
import { LensIcon } from "./LensThrobber";
import PdfReader from "./PdfReader";

/**
 * PaperDetailsModal (Req 4 v3) — click any paper anywhere to open its FULL
 * details. On open we fetch the complete Semantic Scholar record: the
 * entire abstract (never truncated), DOI, TLDR, publication date and the
 * direct PDF link. When an open-access PDF exists, the "Full paper" tab
 * renders the REAL PDF — actual layout, figures and tables — with a
 * selectable text layer, page navigation and zoom.
 */

type FullDetails = {
  paperId?: string;
  title: string;
  abstract: string | null;
  tldr: string | null;
  year: number | null;
  venue: string | null;
  journal: string | null;
  publicationDate: string | null;
  citationCount: number | null;
  authors: string[];
  doi: string | null;
  pmid: string | null;
  arxiv: string | null;
  pdfUrl: string | null;
  fieldsOfStudy: string[];
};

export default function PaperDetailsModal() {
  const paper = useEpigenStore((s) => s.paperDetails);
  const closePaperDetails = useEpigenStore((s) => s.closePaperDetails);
  const savedPapers = useEpigenStore((s) => s.savedPapers);
  const setProject = useEpigenStore((s) => s.setProject);
  const setSavedPapers = useEpigenStore((s) => s.setSavedPapers);
  const setRelatedSeed = useEpigenStore((s) => s.setRelatedSeed);
  const setView = useEpigenStore((s) => s.setView);
  const openAnnotator = useEpigenStore((s) => s.openAnnotator);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  /* full details fetched on open */
  const [details, setDetails] = useState<FullDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [tab, setTab] = useState<"abstract" | "fulltext">("abstract");

  /* close on Escape + lock scroll */
  useEffect(() => {
    if (!paper) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closePaperDetails();
    }
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [paper, closePaperDetails]);

  /* fetch the FULL record whenever a new paper opens */
  useEffect(() => {
    if (!paper) return;
    setDetails(null);
    setTab("abstract");
    setDetailsLoading(true);
    let cancelled = false;
    (async () => {
      try {
        const params = new URLSearchParams({ title: paper.title });
        if (paper.id && !paper.id.startsWith("s2-")) params.set("paperId", paper.id);
        const res = await fetch(`/api/papers/details?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as { details?: FullDetails };
        if (!cancelled && data.details && data.details.title.toLowerCase() === paper.title.toLowerCase()) {
          setDetails(data.details);
        }
      } catch {
        /* keep showing the local record */
      } finally {
        if (!cancelled) setDetailsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [paper]);

  if (!paper) return null;

  const isSaved = savedPapers.some((p) => p.title === paper.title);
  const pubKey = pubKeyFromSource(paper.source);
  const pdfLink = paper.pdfUrl ?? details?.pdfUrl ?? (paper.url && /\.pdf($|\?)/i.test(paper.url) ? paper.url : null);
  const abstract = details?.abstract ?? paper.abstract ?? null;
  const authors = details?.authors?.length ? details.authors.join(", ") : paper.authors;
  const year = details?.year ?? paper.year;
  const citations = details?.citationCount ?? paper.citationCount;
  const journal = details?.journal ?? details?.venue ?? paper.journal ?? "";
  const citation = `${authors.split(",")[0]} et al., ${year}${journal ? `, ${journal}` : ""}`;

  async function toggleSave() {
    if (isSaved) {
      try {
        const existing = savedPapers.find((p) => p.title === paper!.title);
        await fetch(`/api/project?id=${existing?.id}`, { method: "DELETE" });
        const refreshed = await fetch("/api/project").then((r) => r.json());
        if (refreshed.project) setProject(refreshed.project);
        if (refreshed.savedPapers) setSavedPapers(refreshed.savedPapers);
        toast({ title: "Removed from project" });
      } catch {
        toast({ title: "Could not remove", variant: "destructive" });
      }
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...paper, pdfUrl: pdfLink ?? undefined }),
      });
      const data = await res.json();
      if (data.ok) {
        const refreshed = await fetch("/api/project").then((r) => r.json());
        if (refreshed.project) setProject(refreshed.project);
        if (refreshed.savedPapers) setSavedPapers(refreshed.savedPapers);
        toast({ title: "Saved to project", description: "Available in the Review stage." });
      }
    } catch {
      toast({ title: "Could not save paper", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  function copyCitation() {
    void navigator.clipboard.writeText(
      `${authors} (${year}). ${paper!.title}. ${journal}.`.trim()
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  function downloadPdf() {
    if (!pdfLink) return;
    const a = document.createElement("a");
    a.href = pdfLink;
    a.download = "";
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.click();
    toast({ title: "Opening PDF", description: "If the download didn't start, use “Read full paper”." });
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-6 bg-gray-900/40 backdrop-blur-sm animate-in fade-in"
      onClick={closePaperDetails}
      role="dialog"
      aria-modal="true"
      aria-label="Paper details"
    >
      <div
        className="bg-white w-full sm:max-w-2xl max-h-[92vh] sm:max-h-[85vh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden epi-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* header */}
        <div className="shrink-0 px-5 sm:px-7 pt-5 pb-4 border-b border-gray-100 bg-gradient-to-b from-blue-50/70 to-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {pubKey !== "default" && (
                <span className="w-16 h-11 rounded-xl bg-white border border-gray-200 flex items-center justify-center px-2 shrink-0 shadow-sm">
                  <PublicationLogo pub={pubKey} className="h-5" title />
                </span>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {paper.openAccess || pdfLink ? (
                    <span className="bg-green-100 text-green-700 text-[9px] font-bold px-2 py-0.5 rounded uppercase tracking-wide">
                      Open Access
                    </span>
                  ) : (
                    <span className="bg-gray-100 text-gray-500 text-[9px] font-bold px-2 py-0.5 rounded uppercase tracking-wide">
                      Paywalled
                    </span>
                  )}
                  {paper.isNew && (
                    <span className="bg-blue-100 text-blue-700 text-[9px] font-bold px-2 py-0.5 rounded uppercase tracking-wide">
                      New
                    </span>
                  )}
                  <SourceBadge source={paper.source} size="xs" />
                </div>
                <p className="text-[11px] text-gray-400 mt-1">
                  {citation}
                  {detailsLoading && <span className="ml-2 text-blue-400">fetching full record…</span>}
                </p>
              </div>
            </div>
            <button
              onClick={closePaperDetails}
              className="p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors shrink-0"
              aria-label="Close paper details"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <h2 className="text-lg sm:text-xl font-semibold text-gray-900 leading-snug mt-2.5 font-serif-epi">
            {paper.title}
          </h2>

          {/* tabs */}
          <div className="flex items-center gap-1 mt-3">
            <TabBtn active={tab === "abstract"} onClick={() => setTab("abstract")}>
              Details & abstract
            </TabBtn>
            {pdfLink && (
              <TabBtn active={tab === "fulltext"} onClick={() => setTab("fulltext")}>
                Full paper
              </TabBtn>
            )}
          </div>
        </div>

        {/* body */}
        <div className="flex-1 overflow-y-auto epi-scroll px-5 sm:px-7 py-5 space-y-5">
          {tab === "abstract" ? (
            <>
              {/* meta grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  ["Year", String(year)],
                  ["Citations", String(citations)],
                  ["Journal", journal || "—"],
                  ["Source", paper.source ?? "—"],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-gray-200 bg-gray-50/60 px-3 py-2.5">
                    <p className="text-[9.5px] font-bold text-gray-400 uppercase tracking-wide">{k}</p>
                    <p className="text-[12.5px] font-semibold text-gray-800 mt-0.5 truncate" title={v}>
                      {v}
                    </p>
                  </div>
                ))}
              </div>

              {/* identifiers */}
              {(details?.doi || details?.pmid || details?.arxiv || details?.publicationDate) && (
                <div className="flex flex-wrap gap-2">
                  {details?.doi && (
                    <a
                      href={`https://doi.org/${details.doi}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-blue-600 hover:underline bg-blue-50 border border-blue-100 rounded-lg px-2.5 py-1"
                    >
                      DOI: {details.doi}
                    </a>
                  )}
                  {details?.pmid && (
                    <a
                      href={`https://pubmed.ncbi.nlm.nih.gov/${details.pmid}/`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-teal-700 hover:underline bg-teal-50 border border-teal-100 rounded-lg px-2.5 py-1"
                    >
                      PubMed: {details.pmid}
                    </a>
                  )}
                  {details?.arxiv && (
                    <a
                      href={`https://arxiv.org/abs/${details.arxiv}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-red-700 hover:underline bg-red-50 border border-red-100 rounded-lg px-2.5 py-1"
                    >
                      arXiv: {details.arxiv}
                    </a>
                  )}
                  {details?.publicationDate && (
                    <span className="text-[11px] text-gray-500 bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1">
                      Published {details.publicationDate}
                    </span>
                  )}
                </div>
              )}

              {/* AI TLDR */}
              {details?.tldr && (
                <div className="bg-gradient-to-r from-blue-50 to-cyan-50 border border-blue-100 rounded-xl px-4 py-3">
                  <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wide flex items-center gap-1 mb-1">
                    <Sparkles className="w-3 h-3" /> AI one-line summary
                  </p>
                  <p className="text-[13px] text-gray-600 leading-relaxed">{details.tldr}</p>
                </div>
              )}

              {/* full abstract */}
              <div>
                <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wide mb-2">Abstract</p>
                {abstract ? (
                  <p className="text-[13.5px] leading-relaxed text-gray-600 font-serif-epi">{abstract}</p>
                ) : detailsLoading ? (
                  <p className="text-[13px] text-gray-400 flex items-center gap-2">
                    <LensIcon className="text-blue-400" /> Fetching the full abstract…
                  </p>
                ) : (
                  <p className="text-[13px] text-gray-400 italic">
                    No abstract available for this paper. Open the full text to read more.
                  </p>
                )}
              </div>

              {/* authors — full list when fetched */}
              <div>
                <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wide mb-2">
                  Authors{details?.authors?.length ? ` (${details.authors.length})` : ""}
                </p>
                <p className="text-[13px] text-gray-600 leading-relaxed">{authors}</p>
              </div>

              {/* actions */}
              <div className="flex flex-wrap gap-2 pt-1">
                {pdfLink ? (
                  <>
                    <a
                      href={pdfLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl transition-colors"
                    >
                      <BookOpenCheck className="w-4 h-4" /> Read full paper
                    </a>
                    <button
                      onClick={downloadPdf}
                      className="flex items-center gap-1.5 border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-[13px] font-bold px-4 py-2.5 rounded-xl transition-colors"
                    >
                      <Download className="w-4 h-4" /> Download PDF
                    </button>
                  </>
                ) : paper.url ? (
                  <a
                    href={paper.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[13px] font-bold px-4 py-2.5 rounded-xl transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" /> View at publisher
                  </a>
                ) : (
                  <span className="text-[12px] text-gray-400 italic">
                    No full-text link available for this record.
                  </span>
                )}
              </div>
            </>
          ) : (
            /* ------------------------- FULL PAPER (real PDF) ------------------------ */
            <div>
              {pdfLink ? (
                <PdfReader
                  src={{ url: `/api/papers/pdf?url=${encodeURIComponent(pdfLink)}` }}
                  onSelection={(t) => {
                    void navigator.clipboard.writeText(t).catch(() => {});
                    toast({ title: "Selection copied", description: t.slice(0, 80) + (t.length > 80 ? "…" : "") });
                  }}
                />
              ) : (
                <div className="py-10 text-center">
                  <p className="text-sm text-gray-500">No open-access PDF for this paper.</p>
                  <p className="text-xs text-gray-400 mt-1">Read the abstract above or open it at the publisher.</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* footer actions */}
        <div className="shrink-0 border-t border-gray-100 px-5 sm:px-7 py-3.5 flex items-center gap-2 flex-wrap bg-white">
          <button
            onClick={() => void toggleSave()}
            disabled={saving}
            className={cn(
              "flex items-center gap-1.5 text-[12.5px] font-semibold px-3.5 py-2 rounded-lg border transition-colors",
              isSaved
                ? "bg-green-50 border-green-200 text-green-700"
                : "bg-white border-gray-200 text-gray-600 hover:border-blue-300 hover:text-blue-700"
            )}
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : isSaved ? (
              <BookmarkCheck className="w-3.5 h-3.5" />
            ) : (
              <Bookmark className="w-3.5 h-3.5" />
            )}
            {isSaved ? "Saved" : "Save to project"}
          </button>
          <button
            onClick={copyCitation}
            className="flex items-center gap-1.5 text-[12.5px] font-semibold px-3.5 py-2 rounded-lg border border-gray-200 bg-white text-gray-600 hover:border-blue-300 hover:text-blue-700 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Quote className="w-3.5 h-3.5" />}
            {copied ? "Copied!" : "Copy citation"}
          </button>
          <button
            onClick={() => {
              setRelatedSeed({ title: paper!.title, abstract: abstract ?? undefined });
              closePaperDetails();
              setView("related-papers");
            }}
            className="flex items-center gap-1.5 text-[12.5px] font-semibold px-3.5 py-2 rounded-lg border border-gray-200 bg-white text-gray-600 hover:border-blue-300 hover:text-blue-700 transition-colors"
          >
            <Network className="w-3.5 h-3.5" /> Find related
          </button>
          {(pdfLink || paper.openAccess) && (
            <button
              onClick={() => {
                openAnnotator(paper!.id, paper!.title);
                closePaperDetails();
              }}
              className="flex items-center gap-1.5 text-[12.5px] font-semibold px-3.5 py-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors ml-auto"
              title="Open this paper in the annotation workspace"
            >
              <FileText className="w-3.5 h-3.5" /> Annotate
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "text-[12px] font-bold px-3.5 py-1.5 rounded-lg transition-colors",
        active ? "bg-blue-100 text-blue-700" : "text-gray-400 hover:text-gray-600 hover:bg-gray-50"
      )}
    >
      {children}
    </button>
  );
}

function Check({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
