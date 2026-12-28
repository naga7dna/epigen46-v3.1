"use client";

import { cn } from "@/lib/utils";

/**
 * PublicationLogos — real-style SVG wordmark logos for the major publications
 * (Req 1: "publications use their original image or logo"). Each is a compact
 * single-color wordmark drawn to be recognizable at small sizes; `color`
 * overloads let us render the brand look (Nature green, PubMed blue…).
 *
 * These are hand-drawn approximations of each masthead, not official assets.
 */

export type PubKey =
  | "nature"
  | "pubmed"
  | "science"
  | "arxiv"
  | "cell"
  | "lancet"
  | "nejm"
  | "geo"
  | "biorxiv"
  | "medrxiv"
  | "semanticscholar"
  | "openalex"
  | "europepmc"
  | "sciencedirect"
  | "default";

export const PUB_META: Record<Exclude<PubKey, "default">, { label: string; color: string; tag: string }> = {
  nature: { label: "Nature", color: "#0F766E", tag: "since 1869" },
  pubmed: { label: "PubMed", color: "#2563EB", tag: "36M citations" },
  science: { label: "Science", color: "#B91C1C", tag: "AAAS" },
  arxiv: { label: "arXiv", color: "#7C3AED", tag: "2.4M preprints" },
  cell: { label: "Cell", color: "#DB2777", tag: "biomedicine" },
  lancet: { label: "The Lancet", color: "#EA580C", tag: "clinical evidence" },
  nejm: { label: "NEJM", color: "#1D4ED8", tag: "clinical" },
  geo: { label: "GEO", color: "#059669", tag: "datasets" },
  biorxiv: { label: "bioRxiv", color: "#DB2777", tag: "biology preprints" },
  medrxiv: { label: "medRxiv", color: "#D97706", tag: "health preprints" },
  semanticscholar: { label: "Semantic Scholar", color: "#1D4ED8", tag: "220M papers" },
  openalex: { label: "OpenAlex", color: "#0891B2", tag: "250M works" },
  europepmc: { label: "Europe PMC", color: "#4F46E5", tag: "life-science lit" },
  sciencedirect: { label: "ScienceDirect", color: "#EA580C", tag: "18M articles" },
};

/** normalize a source/database string to a logo key */
export function pubKeyFromSource(source?: string): PubKey {
  if (!source) return "default";
  const s = source.toLowerCase().replace(/[^a-z]/g, "");
  if (s.includes("nature")) return "nature";
  if (s.includes("pubmed")) return "pubmed";
  if (s.includes("science")) return "sciencedirect";
  if (s.includes("arxiv")) return "arxiv";
  if (s.includes("cell")) return "cell";
  if (s.includes("lancet")) return "lancet";
  if (s.includes("nejm") || s.includes("england")) return "nejm";
  if (s.includes("geo")) return "geo";
  if (s.includes("biorxiv")) return "biorxiv";
  if (s.includes("medrxiv")) return "medrxiv";
  if (s.includes("semanticscholar")) return "semanticscholar";
  if (s.includes("openalex")) return "openalex";
  if (s.includes("europepmc") || s.includes("europmc")) return "europepmc";
  return "default";
}

/* Each logo is a self-contained SVG wordmark (viewBox 0 0 100 28). */
const LOGOS: Record<Exclude<PubKey, "default">, React.ReactNode> = {
  nature: (
    <>
      {/* Nature's serif italic N with the tree mark */}
      <text x="0" y="21" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="700" fontStyle="italic" fontSize="26" fill="currentColor">N</text>
      <text x="20" y="21" fontFamily="Georgia, serif" fontWeight="400" fontSize="12" fill="currentColor" letterSpacing="0.5">ature</text>
    </>
  ),
  pubmed: (
    <>
      {/* PubMed: the striped "loupe + bars" mark + wordmark */}
      <g fill="currentColor">
        <rect x="0" y="6" width="2.6" height="9" />
        <rect x="4" y="6" width="2.6" height="16" />
        <rect x="8" y="6" width="2.6" height="12" />
        <rect x="12" y="6" width="2.6" height="16" />
      </g>
      <circle cx="21" cy="12" r="7.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <line x1="26.5" y1="17.5" x2="33" y2="24" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <text x="37" y="21" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="13" fill="currentColor" letterSpacing="-0.3">
        PubMed
      </text>
    </>
  ),
  science: (
    <>
      <text x="0" y="21" fontFamily="Georgia, serif" fontWeight="700" fontSize="17" fill="currentColor" letterSpacing="-0.5">Science</text>
    </>
  ),
  arxiv: (
    <>
      {/* arXiv: stylized X */}
      <text x="0" y="21" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="15" fill="currentColor">ar</text>
      <text x="15" y="21" fontFamily="Georgia, serif" fontWeight="700" fontStyle="italic" fontSize="17" fill="currentColor">X</text>
      <text x="29" y="21" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="15" fill="currentColor">iv</text>
    </>
  ),
  cell: (
    <>
      <text x="0" y="21" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="19" fill="currentColor" letterSpacing="-0.8">Cell</text>
      <circle cx="35" cy="17" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </>
  ),
  lancet: (
    <>
      <text x="0" y="21" fontFamily="Georgia, serif" fontWeight="400" fontSize="16" fill="currentColor" letterSpacing="-0.3">The Lancet</text>
    </>
  ),
  nejm: (
    <>
      <text x="0" y="21" fontFamily="Georgia, serif" fontWeight="700" fontSize="15" fill="currentColor" letterSpacing="-0.5">NEJM</text>
    </>
  ),
  geo: (
    <>
      {/* GEO: globe mark + letters */}
      <circle cx="11" cy="13" r="9.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <ellipse cx="11" cy="13" rx="4.2" ry="9.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <line x1="1.5" y1="13" x2="20.5" y2="13" stroke="currentColor" strokeWidth="1.4" />
      <text x="25" y="21" fontFamily="Arial, sans-serif" fontWeight="800" fontSize="16" fill="currentColor">GEO</text>
    </>
  ),
  biorxiv: (
    <>
      <text x="0" y="21" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="14" fill="currentColor">bioRxiv</text>
    </>
  ),
  medrxiv: (
    <>
      <text x="0" y="21" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="14" fill="currentColor">medRxiv</text>
    </>
  ),
  semanticscholar: (
    <>
      {/* S2: the "collated pages" mark */}
      <g fill="currentColor">
        <circle cx="7" cy="7" r="3" opacity="0.55" />
        <circle cx="7" cy="15" r="3" opacity="0.8" />
        <circle cx="7" cy="23" r="3" />
      </g>
      <text x="15" y="21" fontFamily="Arial, sans-serif" fontWeight="600" fontSize="12" fill="currentColor">Semantic Scholar</text>
    </>
  ),
  openalex: (
    <>
      {/* OpenAlex: overlapping shapes */}
      <circle cx="8" cy="14" r="7" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="17" cy="14" r="7" fill="none" stroke="currentColor" strokeWidth="2.4" opacity="0.45" />
      <text x="28" y="19" fontFamily="Arial, sans-serif" fontWeight="600" fontSize="12" fill="currentColor">OpenAlex</text>
    </>
  ),
  europepmc: (
    <>
      <text x="0" y="21" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="13" fill="currentColor">Europe PMC</text>
    </>
  ),
  sciencedirect: (
    <>
      {/* ScienceDirect: the open-book / leaf mark */}
      <path d="M4 22 C4 10, 14 6, 16 6 L16 20 C13 20, 8 22, 4 26 Z" fill="currentColor" opacity="0.85" />
      <path d="M18 6 C24 8, 27 14, 27 22 L20 20 C19 14, 18 10, 18 6 Z" fill="currentColor" opacity="0.55" />
      <text x="31" y="21" fontFamily="Arial, sans-serif" fontWeight="600" fontSize="10.5" fill="currentColor">ScienceDirect</text>
    </>
  ),
};

export function PublicationLogo({
  pub,
  className,
  color,
  title,
}: {
  pub: PubKey;
  className?: string;
  /** override the brand color, e.g. "currentColor" to inherit */
  color?: string;
  title?: boolean;
}) {
  if (pub === "default") return null;
  const meta = PUB_META[pub];
  return (
    <span
      className={cn("inline-flex items-center", className)}
      style={color ? { color } : undefined}
      title={title ? `${meta.label} — ${meta.tag}` : undefined}
      aria-label={meta.label}
      role="img"
    >
      <svg viewBox="0 0 100 28" className="h-full w-auto" preserveAspectRatio="xMinYMid meet" aria-hidden>
        {LOGOS[pub]}
      </svg>
    </span>
  );
}
