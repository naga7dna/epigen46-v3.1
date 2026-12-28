"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import {
  ArrowRight,
  Bot,
  Boxes,
  Check,
  ChevronDown,
  ClipboardList,
  Columns3,
  FileText,
  Highlighter,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Map as MapIcon,
  MessageSquare,
  Network,
  PenLine,
  Search,
  Sparkles,
  TrendingUp,
  Workflow,
  X,
} from "lucide-react";
import { useEpigenStore } from "@/lib/store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { LENS_ORDER } from "./LensThrobber";
import { PUB_META, PublicationLogo, type PubKey } from "./PublicationLogos";
import type { ViewKind } from "@/lib/types";

/**
 * LandingPage — premium LIGHT (white + modern blue) marketing front.
 * Full-width sections: navbar, 3D "lens searching publications" hero,
 * stats, sources marquee, features, how-it-works, agent, pricing, FAQ,
 * CTA, contact + full footer. Research-focused.
 * Workspace tools (find-review-write) open the CONNECTED workspace;
 * only Compare / Agent / Pipeline open their own focused pages (Req 3).
 */

/* ------------------------------------------------------------------ data -- */

const SUGGESTIONS = [
  "Graduate burnout",
  "Intermittent fasting",
  "Gut microbiome & depression",
  "Why startups fail",
];

/* real-logo publications — ALL major sources on the hero wall */
const ALL_PUBS: Exclude<PubKey, "default">[] = [
  "nature",
  "pubmed",
  "science",
  "arxiv",
  "cell",
  "lancet",
  "nejm",
  "geo",
  "biorxiv",
  "medrxiv",
  "semanticscholar",
  "openalex",
  "europepmc",
  "sciencedirect",
];

/* tools that open the CONNECTED workspace (Req 3) */
const WORKSPACE_TOOLS: { key: ViewKind; label: string; icon: React.ElementType; desc: string }[] = [
  { key: "topic-map", label: "Topic Map", icon: MapIcon, desc: "Your question as an interactive map" },
  { key: "search-papers", label: "Search", icon: Search, desc: "460M papers, source badges" },
  { key: "review", label: "Review", icon: ClipboardList, desc: "AI screening board" },
  { key: "annotate", label: "Annotate", icon: Highlighter, desc: "Highlight papers, take notes with AI" },
  { key: "write", label: "Write", icon: PenLine, desc: "Editor with live citations" },
  { key: "related-papers", label: "Related", icon: Network, desc: "Similar-work finder" },
  { key: "trends", label: "Trends", icon: TrendingUp, desc: "Where the field is heading" },
  { key: "export", label: "Export", icon: FileText, desc: "One file, everything" },
];

/* the three standalone apps (Req 3) */
const STANDALONE_TOOLS: {
  key: "compare-papers" | "agent" | "design";
  title: string;
  tagline: string;
  desc: string;
  icon: React.ElementType;
  example: string;
}[] = [
  {
    key: "compare-papers",
    title: "Compare Papers",
    tagline: "Elicit-style tables",
    desc: "Describe what to compare — or pick papers straight from your saved library — and AI designs the columns and fills every cell.",
    icon: Columns3,
    example: "“mindfulness vs medication for anxiety”",
  },
  {
    key: "agent",
    title: "Research Agent",
    tagline: "One goal, full run",
    desc: "Pip plans, searches, screens, analyzes and writes the report — then hands you every result, with its reasoning visible.",
    icon: Bot,
    example: "“survey DNA methylation in CRC”",
  },
  {
    key: "design",
    title: "Pipeline Designer",
    tagline: "Drag. Connect. Run.",
    desc: "Build your own research workflow block by block, run it end-to-end and export a self-contained HTML report.",
    icon: Boxes,
    example: "your workflow, your rules",
  },
];

const FLOW_STEPS = [
  {
    n: "01",
    title: "FIND",
    desc: "Search 460M papers, map the topic, brainstorm angles and spot trends — every result carries a source badge you can trust.",
    icon: Search,
  },
  {
    n: "02",
    title: "REVIEW",
    desc: "Bookmarked papers land on an AI screening board. Set inclusion criteria once and the agent screens, dedupes and ranks for you.",
    icon: ClipboardList,
  },
  {
    n: "03",
    title: "WRITE",
    desc: "A Google-Docs-style editor with IMRaD structure, live citations, comparison tables and charts — drafted from YOUR screened papers.",
    icon: PenLine,
  },
];

const PRICING = [
  {
    name: "Explorer",
    price: "₹0",
    per: "free forever",
    desc: "Everything you need to try serious research tooling.",
    features: ["Unlimited paper search", "Topic map & brainstorm", "Compare up to 5 papers", "Guest mode — no card"],
    cta: "Start free",
    highlight: false,
  },
  {
    name: "Researcher",
    price: "₹299",
    per: "per month",
    desc: "For grad students and academics who live in the literature.",
    features: [
      "Everything in Explorer",
      "Unlimited comparisons",
      "Research agent runs",
      "Annotate papers + AI notes",
      "Screening board + criteria",
      "Docs-style writing with citations",
      "CSV / XLSX / HTML export",
    ],
    cta: "Start 14-day trial",
    highlight: true,
  },
  {
    name: "Lab",
    price: "₹399",
    per: "per user / month",
    desc: "Teams, shared projects and heavy agent usage.",
    features: [
      "Everything in Researcher",
      "5 seats included",
      "Shared projects & library",
      "Pipeline designer + runs",
      "Priority model routing",
      "Priority support",
    ],
    cta: "Contact for labs",
    highlight: false,
  },
];

const FAQS = [
  {
    q: "Where do the papers come from?",
    a: "We index 460M+ works across PubMed, Semantic Scholar, OpenAlex, arXiv, bioRxiv, medRxiv, GEO and more. Every result shows its source database badge, and citations link back to the original record.",
  },
  {
    q: "Does the AI invent papers?",
    a: "No. Search and the agent pull real papers from live academic APIs. The comparison table is grounded in retrieved abstracts first; anything the model cannot verify is marked “Not reported”, never fabricated.",
  },
  {
    q: "Can I compare papers I already saved?",
    a: "Yes — open Compare Papers and switch to “From saved papers”. Pick any 2–12 papers from your library and the AI builds the table for exactly those, in the order you chose.",
  },
  {
    q: "How does paper annotation work?",
    a: "Open Annotate, pick any saved paper (open-access papers show full text) or upload a PDF you own. Paste quotes, write your thoughts, and AI adds context to each note. One click sends everything into your Write document as a structured block with an AI synthesis.",
  },
  {
    q: "What does the research agent do?",
    a: "Give Pip one goal — “survey X and draft a review”. It plans the steps, searches the literature, screens with your criteria, runs statistics on your data and writes the report, showing its reasoning at every step.",
  },
  {
    q: "Do I need an account?",
    a: "You can explore as a guest. An account unlocks projects, saved-paper history, the screening board, agent runs and exports — the app will ask only when you first trigger one of those.",
  },
  {
    q: "Which AI models power it?",
    a: "GLM and Groq (Llama-4) side by side, with automatic switching on rate limits so you never hit a wall. You can also bring your own API key.",
  },
];

const STATS = [
  ["460M+", "papers indexed"],
  ["10", "connected tools"],
  ["3 stages", "Find → Review → Write"],
  ["1 goal", "is all the agent needs"],
];

/* ------------------------------------------------------ 3D lens hero ----- */

/**
 * HeroStage — ONE magnifying lens at the center. Publication cards with
 * their REAL logos orbit on a gently tilted 3D ring (readable, near-
 * upright, slowly rotating). Every publication takes a turn INSIDE the
 * lens glass: its logo zooms in, holds large enough to read, then zooms
 * out — no tumbling, no heartbeat, calm and readable.
 */
function HeroStage() {
  const [lensActive, setLensActive] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setLensActive((a) => (a + 1) % ALL_PUBS.length), 2200);
    return () => clearInterval(t);
  }, []);

  /* zoom phases inside the glass: 0 entering → 1/2 zoomed (readable) → 3 out */
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    setPhase(0);
    const t = setInterval(() => setPhase((p) => (p + 1) % 4), 550);
    return () => clearInterval(t);
  }, [lensActive]);

  const pub = ALL_PUBS[lensActive % ALL_PUBS.length];
  const meta = PUB_META[pub];
  const zoomed = phase === 1 || phase === 2;

  /* two orbit rings: 9 outer, 5 inner — all 14 publications */
  const outer = ALL_PUBS.slice(0, 9);
  const inner = ALL_PUBS.slice(9);

  return (
    <div className="relative w-full max-w-[560px] mx-auto aspect-square" aria-hidden>
      {/* soft glow under the stage */}
      <div className="absolute inset-x-[15%] bottom-[8%] h-[22%] rounded-full bg-blue-500/10 blur-3xl" />

      {/* gently tilted 3D rings of publication cards (real logos, readable) */}
      <div className="stage-3d absolute inset-0 flex items-center justify-center">
        {/* outer ring: 9 publications, slowly rotating */}
        <div className="ring-spin relative w-[74%] h-[74%]">
          {outer.map((p, i) => {
            const angle = (360 / outer.length) * i;
            const m = PUB_META[p];
            const isCurrent = p === pub;
            return (
              <div
                key={p}
                className="absolute left-1/2 top-1/2 w-[116px] sm:w-[134px]"
                style={{
                  transform: `translate(-50%, -50%) rotate(${angle}deg) translateX(215px) rotate(${-angle}deg) rotateX(-14deg)`,
                }}
              >
                <div
                  className="card-stand rounded-xl bg-white border px-3 py-2.5 flex items-center gap-2 shadow-[0_10px_30px_-12px_rgba(37,99,235,0.35)] transition-all duration-500"
                  style={{
                    borderColor: isCurrent ? m.color + "88" : "rgba(229,231,235,1)",
                    boxShadow: isCurrent
                      ? `0 12px 34px -10px ${m.color}66`
                      : "0 10px 30px -12px rgba(37,99,235,0.35)",
                  }}
                >
                  <span className="w-14 h-8 rounded-lg bg-gray-50 border border-gray-100 flex items-center justify-center px-1.5 shrink-0">
                    <PublicationLogo pub={p} color={m.color} className="h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-bold text-gray-800 leading-tight truncate">{m.label}</p>
                    <p className="text-[9px] text-gray-400 leading-tight">{m.tag}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {/* inner ring: 5 publications, counter-rotating, slightly smaller */}
        <div className="ring-spin-rev absolute w-[44%] h-[44%]" style={{ animationDirection: "reverse" }}>
          {inner.map((p, i) => {
            const angle = (360 / inner.length) * i - 20;
            const m = PUB_META[p];
            const isCurrent = p === pub;
            return (
              <div
                key={p}
                className="absolute left-1/2 top-1/2 w-[96px] sm:w-[108px]"
                style={{
                  transform: `translate(-50%, -50%) rotate(${angle}deg) translateX(118px) rotate(${-angle}deg) rotateX(-14deg)`,
                }}
              >
                <div
                  className="card-stand rounded-xl bg-white/95 border px-2.5 py-2 flex items-center gap-1.5 shadow-[0_8px_24px_-12px_rgba(37,99,235,0.35)] transition-all duration-500"
                  style={{
                    borderColor: isCurrent ? m.color + "88" : "rgba(229,231,235,1)",
                    filter: "blur(0.4px)",
                  }}
                >
                  <PublicationLogo pub={p} color={m.color} className="h-3.5" />
                  <p className="text-[10px] font-bold text-gray-700 leading-tight truncate">{m.label}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* the ONE magnifying lens — publications zoom inside the glass */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="relative w-[46%] h-[46%]">
          <div className="lens-body absolute inset-0" />
          <div className="absolute inset-0 rounded-full bg-gradient-to-br from-white/60 via-transparent to-blue-200/40" />
          {/* handle */}
          <div className="absolute -right-4 -bottom-4 w-9 h-3 rounded-full bg-gradient-to-r from-blue-500 to-blue-700 origin-left rotate-45 shadow-md" />
          {/* the publication inside the glass: zoom in → hold → zoom out */}
          <div className="absolute inset-[14%] rounded-full bg-white/90 backdrop-blur-[2px] flex flex-col items-center justify-center text-center px-3 overflow-hidden">
            <div
              className={cn(
                "flex flex-col items-center justify-center transition-all duration-500 ease-out",
                zoomed ? "lens-zoom-in scale-100 opacity-100" : "scale-50 opacity-30"
              )}
            >
              <PublicationLogo
                pub={pub}
                color={meta.color}
                className={cn("transition-all duration-500", zoomed ? "h-10 sm:h-12" : "h-6")}
              />
              <span
                className={cn(
                  "text-[9.5px] sm:text-[10.5px] font-bold text-gray-600 mt-1.5 transition-all duration-500",
                  zoomed ? "opacity-100" : "opacity-0"
                )}
              >
                {meta.tag}
              </span>
            </div>
          </div>
          {/* sweeping light beam */}
          <div className="lens-sweep absolute -inset-x-24 top-1/2 h-24 -translate-y-1/2 bg-gradient-to-r from-transparent via-blue-300/25 to-transparent blur-md" />
        </div>
      </div>

      {/* floating result chips */}
      <div className="absolute -left-2 top-10 landing-float" style={{ ["--tilt" as string]: "-4deg" }}>
        <div className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white/95 backdrop-blur px-3 py-2 shadow-lg">
          <Check className="w-3.5 h-3.5 text-green-500" />
          <span className="text-[11px] font-semibold text-gray-700">460M papers indexed</span>
        </div>
      </div>
      <div className="absolute -right-1 top-1/3 landing-float" style={{ ["--tilt" as string]: "4deg", animationDelay: "1.4s" }}>
        <div className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white/95 backdrop-blur px-3 py-2 shadow-lg">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span className="text-[11px] font-semibold text-gray-700">AI columns designed</span>
        </div>
      </div>
      <div className="absolute left-4 -bottom-2 landing-float" style={{ ["--tilt" as string]: "3deg", animationDelay: "0.7s" }}>
        <div className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white/95 backdrop-blur px-3 py-2 shadow-lg">
          <Bot className="w-3.5 h-3.5 text-blue-500" />
          <span className="text-[11px] font-semibold text-gray-700">Agent on it</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ tilt card -- */

function TiltCard({
  children,
  className,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  function onMove(e: React.MouseEvent) {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 10}deg`);
    el.style.setProperty("--rx", `${-((e.clientY - r.top) / r.height - 0.5) * 10}deg`);
  }
  function onLeave() {
    ref.current?.style.setProperty("--ry", "0deg");
    ref.current?.style.setProperty("--rx", "0deg");
  }
  return (
    <div ref={ref} onMouseMove={onMove} onMouseLeave={onLeave} onClick={onClick} className={cn("landing-tilt group", className)}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------- section --- */

function Section({
  id,
  eyebrow,
  title,
  desc,
  children,
  className,
}: {
  id?: string;
  eyebrow: string;
  title: React.ReactNode;
  desc?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cn("relative mx-auto w-full max-w-7xl px-4 sm:px-6 py-16 sm:py-24", className)}>
      <div className="max-w-3xl mb-10 sm:mb-14">
        <p className="text-[11px] font-bold tracking-[0.22em] text-blue-600/80 uppercase mb-3">{eyebrow}</p>
        <h2 className="text-2xl sm:text-4xl font-semibold text-gray-900 leading-[1.15] tracking-tight">{title}</h2>
        {desc && <p className="mt-4 text-[15px] leading-relaxed text-gray-500">{desc}</p>}
      </div>
      {children}
    </section>
  );
}

/* ------------------------------------------------ hover-expand demo card -- */

/**
 * ToolDemoCard (Req 2 v3) — a compact tool card that EXPANDS on hover with
 * a smooth floating demo panel. The panel is absolutely positioned so the
 * grid never reflows (no jump/glitch); a 250ms close delay keeps it stable
 * when the cursor wobbles, and every demo is a calm looping process
 * animation (typing, streaming, filling-in), never a chaotic spin.
 */
function ToolDemoCard({
  label,
  desc,
  icon: Icon,
  onOpen,
}: {
  label: string;
  desc: string;
  icon: React.ElementType;
  onOpen: () => void;
}) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* delayed close so the panel doesn't flicker on cursor jitter */
  function delayedClose() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 260);
  }
  function cancelClose() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }
  useEffect(() => () => cancelClose(), []);

  return (
    <div
      className="relative"
      onMouseEnter={() => {
        cancelClose();
        setOpen(true);
      }}
      onMouseLeave={delayedClose}
    >
      <button
        onClick={onOpen}
        onFocus={() => setOpen(true)}
        onBlur={delayedClose}
        className={cn(
          "group w-full text-left rounded-2xl border bg-white p-4 transition-colors duration-200",
          open
            ? "border-blue-300 shadow-[0_10px_30px_-14px_rgba(37,99,235,0.4)]"
            : "border-gray-200 hover:border-blue-200 hover:shadow-[0_16px_40px_-24px_rgba(37,99,235,0.35)]"
        )}
        aria-expanded={open}
      >
        <div className="flex items-center justify-between mb-2.5">
          <span className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
            <Icon className="w-4.5 h-4.5 text-blue-600" />
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className={cn(
                "text-[10px] font-bold tracking-wide uppercase transition-colors",
                open ? "text-blue-500" : "text-gray-300"
              )}
            >
              {open ? "live demo" : "hover to preview"}
            </span>
            <ArrowRight className="w-4 h-4 text-gray-300 group-hover:text-blue-500 group-hover:translate-x-0.5 transition-all" />
          </span>
        </div>
        <p className="text-[14px] font-bold text-gray-800">{label}</p>
        <p className="text-[11.5px] text-gray-400 mt-0.5 leading-snug">{desc}</p>
      </button>

      {/* floating demo panel — overlays siblings, grid never moves */}
      <div
        className={cn(
          "absolute left-0 right-0 top-full z-30 transition-all duration-250 ease-out",
          open ? "opacity-100 translate-y-0 pointer-events-auto" : "opacity-0 -translate-y-1 pointer-events-none"
        )}
        onMouseEnter={cancelClose}
        onMouseLeave={delayedClose}
        aria-hidden={!open}
      >
        <div className="mt-2 rounded-2xl border border-blue-200 bg-white shadow-[0_24px_60px_-24px_rgba(37,99,235,0.5)] p-4 epi-fade-up overflow-hidden">
          <div className="flex items-center gap-1.5 mb-2.5">
            <span className="flex gap-1">
              <span className="w-2 h-2 rounded-full bg-red-300" />
              <span className="w-2 h-2 rounded-full bg-amber-300" />
              <span className="w-2 h-2 rounded-full bg-green-300" />
            </span>
            <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider ml-1">{label} — live preview</span>
          </div>
          <ToolDemo kind={label} />
        </div>
      </div>
    </div>
  );
}

/** the mini looping animations shown inside an expanded card */
function ToolDemo({ kind }: { kind: string }) {
  /* shared tick so every demo animates in a loop */
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 900);
    return () => clearInterval(t);
  }, []);

  if (kind === "Topic Map") {
    /* nodes pulsing outward from the center */
    const nodes = [
      { x: 50, y: 12 },
      { x: 82, y: 38 },
      { x: 68, y: 80 },
      { x: 32, y: 80 },
      { x: 18, y: 38 },
    ];
    return (
      <div className="relative h-36">
        <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden>
          {nodes.map((n, i) => (
            <line key={i} x1="50" y1="50" x2={n.x} y2={n.y} stroke="#BFDBFE" strokeWidth="1.2" className="epi-edge-anim" />
          ))}
          <circle cx="50" cy="50" r="9" fill="#2563EB" opacity="0.9" />
          {nodes.map((n, i) => (
            <circle
              key={i}
              cx={n.x}
              cy={n.y}
              r={5.5}
              fill="#fff"
              stroke="#60A5FA"
              strokeWidth="1.6"
              style={{ animation: `landing-beacon 2.4s ${i * 0.35}s ease-out infinite` }}
            />
          ))}
        </svg>
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[8px] font-bold text-white">topic</span>
      </div>
    );
  }

  if (kind === "Search") {
    /* result rows streaming in with publication logos */
    const rows = [
      { logo: "pubmed" as const, w: "88%" },
      { logo: "nature" as const, w: "72%" },
      { logo: "arxiv" as const, w: "80%" },
    ];
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5">
          <Search className="w-3 h-3 text-blue-400 animate-pulse" />
          <span className="text-[10px] text-gray-400">“CRISPR delivery efficiency”</span>
        </div>
        {rows.map((r, i) => (
          <div
            key={i}
            className="flex items-center gap-2 rounded-lg border border-gray-100 bg-white px-2.5 py-1.5 epi-fade-up"
            style={{ animationDelay: `${i * 0.25}s`, width: r.w, opacity: tick % 3 === i ? 1 : 0.75 }}
          >
            <PublicationLogo pub={r.logo} color={PUB_META[r.logo].color} className="h-3" />
            <span className="h-1.5 bg-gray-200 rounded-full flex-1" />
            <span className="w-7 h-1.5 bg-blue-100 rounded-full" />
          </div>
        ))}
        <p className="text-[9px] text-blue-500 font-bold pl-1">
          {tick % 2 === 0 ? "Searching PubMed…" : "1,284 papers found"}
        </p>
      </div>
    );
  }

  if (kind === "Review") {
    /* screening board: papers flipping to include/exclude */
    const cards = [
      { t: "Include", cls: "border-green-200 bg-green-50 text-green-700" },
      { t: "Exclude", cls: "border-gray-200 bg-gray-50 text-gray-400" },
      { t: "Maybe", cls: "border-amber-200 bg-amber-50 text-amber-700" },
    ];
    return (
      <div className="space-y-2">
        {cards.map((c, i) => (
          <div
            key={c.t}
            className={cn(
              "flex items-center justify-between rounded-lg border px-2.5 py-1.5 transition-all duration-500",
              c.cls,
              tick % 3 === i ? "scale-[1.02] shadow-sm" : "opacity-60"
            )}
          >
            <span className="h-1.5 w-1/2 bg-current opacity-20 rounded-full" />
            <span className="text-[9px] font-bold uppercase tracking-wide">{c.t}</span>
          </div>
        ))}
        <p className="text-[9px] text-gray-400 pl-1">AI screening — criteria applied to 64 saved papers</p>
      </div>
    );
  }

  if (kind === "Write") {
    /* document being typed line by line */
    const lines = [
      "Introduction",
      "Sleep consolidates memory…",
      "Methods: 12 studies, N=1,408",
      "Results: effect size 0.42 (CI 0.31–0.53)",
    ];
    const shown = (tick % (lines.length + 1)) as number;
    return (
      <div className="rounded-lg border border-gray-100 bg-white px-3 py-2.5 space-y-1.5">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
          <span className="text-[9px] font-bold text-gray-500">review-draft.doc</span>
          <span className="text-[8px] text-amber-500 font-bold ml-auto">● saving</span>
        </div>
        {lines.slice(0, shown).map((l, i) => (
          <p key={i} className={cn("epi-fade-up", i === 0 ? "text-[10px] font-bold text-gray-700" : "text-[9.5px] text-gray-400")}>
            {l}
          </p>
        ))}
        <span className="inline-block w-1.5 h-3 bg-blue-500 animate-pulse align-middle" />
      </div>
    );
  }

  if (kind === "Related") {
    /* citation network sprouting */
    const seeds = [20, 50, 80];
    return (
      <div className="relative h-32">
        <svg viewBox="0 0 100 60" className="absolute inset-0 w-full h-full" aria-hidden>
          {seeds.map((x, i) => (
            <g key={i}>
              <circle cx={x} cy="30" r="4" fill="#fff" stroke="#60A5FA" strokeWidth="1.4" />
              <circle cx={x + (i - 1) * 14} cy="10" r="3" fill="#DBEAFE" />
              <circle cx={x + (i - 1) * 14} cy="50" r="3" fill="#DBEAFE" />
              <line x1={x} y1="30" x2={x + (i - 1) * 14} y2="10" stroke="#BFDBFE" strokeWidth="1" className="epi-edge-anim" />
              <line x1={x} y1="30" x2={x + (i - 1) * 14} y2="50" stroke="#BFDBFE" strokeWidth="1" className="epi-edge-anim" />
            </g>
          ))}
        </svg>
        <p className="absolute bottom-0 left-1 text-[9px] text-gray-400">“similar work” graph grows as you read</p>
      </div>
    );
  }

  if (kind === "Brainstorm") {
    /* idea chips popping (SCAMPER) */
    const ideas = ["Substitute", "Combine", "Adapt", "Modify", "Eliminate", "Reverse"];
    return (
      <div className="flex flex-wrap gap-1.5 content-center h-32 items-center">
        {ideas.map((idea, i) => (
          <span
            key={idea}
            className={cn(
              "text-[9.5px] font-bold px-2.5 py-1 rounded-full border transition-all duration-300",
              tick % ideas.length === i
                ? "bg-blue-100 border-blue-300 text-blue-700 scale-110"
                : "bg-white border-gray-200 text-gray-400"
            )}
          >
            {idea}
          </span>
        ))}
      </div>
    );
  }

  if (kind === "Trends") {
    /* rising sparkline chart */
    const pts = [8, 14, 12, 20, 26, 24, 34, 42, 40, 52, 60, 58];
    const path = pts.map((y, i) => `${i === 0 ? "M" : "L"} ${(i / (pts.length - 1)) * 100} ${64 - y}`).join(" ");
    return (
      <div className="relative h-32">
        <svg viewBox="0 0 100 64" className="absolute inset-0 w-full h-full" aria-hidden>
          <path d={path} fill="none" stroke="#2563EB" strokeWidth="2" strokeLinecap="round" />
          <path d={`${path} L 100 64 L 0 64 Z`} fill="url(#tgrad)" opacity="0.25" />
          <defs>
            <linearGradient id="tgrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#2563EB" stopOpacity="0" />
            </linearGradient>
          </defs>
          <circle cx="100" cy={64 - pts[pts.length - 1]} r="2.5" fill="#2563EB" className="animate-pulse" />
        </svg>
        <p className="absolute top-0 right-1 text-[9px] font-bold text-blue-600">+212% ↗ publications</p>
      </div>
    );
  }

  if (kind === "Export") {
    /* files exported one by one with a progress bar */
    const files = ["review.docx", "table.csv", "report.html"];
    const active = tick % files.length;
    return (
      <div className="flex flex-col gap-1.5 h-36 justify-center">
        {files.map((f, i) => {
          const done = i < active;
          const now = i === active;
          return (
            <div
              key={f}
              className={cn(
                "flex items-center gap-2 rounded-lg border bg-white px-2.5 py-1.5 transition-all duration-500",
                now ? "border-blue-300 shadow-md" : done ? "border-green-200" : "border-gray-100 opacity-50"
              )}
            >
              <FileText className="w-3 h-3 text-blue-400" />
              <span className="text-[10px] font-semibold text-gray-600">{f}</span>
              {done ? (
                <span className="text-[8px] text-green-500 font-bold ml-auto">✓ done</span>
              ) : now ? (
                <span className="ml-auto w-14 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                  <span className="block h-full w-1/2 bg-blue-500 rounded-full animate-[landing-marquee-x_1s_linear_infinite]" />
                </span>
              ) : (
                <span className="text-[8px] text-gray-300 font-bold ml-auto">queued</span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  if (kind === "Annotate") {
    /* full paper text with highlights being added line by line + AI note */
    const lines = [
      "…spindle density increased during SWS (p < 0.01)…",
      "…participants recalled 24% more word pairs…",
      "…suggesting a causal role in consolidation…",
    ];
    const active = tick % (lines.length + 1);
    const colors = ["bg-yellow-200/80", "bg-blue-200/80", "bg-green-200/80"];
    return (
      <div className="flex flex-col gap-2 h-36 justify-center">
        <div className="rounded-lg border border-gray-100 bg-white px-3 py-2.5 space-y-1.5">
          {lines.map((l, i) => (
            <p
              key={i}
              className={cn(
                "text-[9.5px] leading-relaxed text-gray-500 rounded px-1 transition-all duration-500",
                i < active ? colors[i % colors.length] : ""
              )}
            >
              {l}
            </p>
          ))}
        </div>
        {active > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-2.5 py-1.5 epi-fade-up">
            <Sparkles className="w-3 h-3 text-blue-500 shrink-0" />
            <span className="text-[9px] text-blue-700 font-semibold truncate">
              AI: “Links to your note on consolidation…”
            </span>
          </div>
        )}
      </div>
    );
  }

  if (kind === "Compare Papers") {
    /* comparison table columns filling in one by one */
    const cols = ["Sample size", "Method", "Effect"];
    const rows = ["N = 248", "fMRI", "d = 0.42"];
    const active = tick % (cols.length + 1);
    return (
      <div className="h-36 flex flex-col justify-center gap-1.5">
        <div className="flex gap-1.5">
          {cols.map((c, i) => (
            <span
              key={c}
              className={cn(
                "flex-1 text-center text-[9px] font-bold py-1 rounded-md border transition-all duration-500",
                i < active ? "bg-blue-50 border-blue-200 text-blue-700" : "bg-gray-50 border-gray-100 text-gray-300"
              )}
            >
              {c}
            </span>
          ))}
        </div>
        <div className="flex gap-1.5">
          {rows.map((r, i) => (
            <span
              key={r}
              className={cn(
                "flex-1 text-center text-[9px] font-semibold py-1 rounded-md border transition-all duration-500",
                i < active ? "bg-white border-blue-200 text-gray-700" : "bg-gray-50 border-gray-100 text-gray-300"
              )}
            >
              {r}
            </span>
          ))}
        </div>
        <p className="text-[9px] text-gray-400 text-center pt-0.5">
          {active === 0 ? "Reading 8 papers…" : active >= cols.length ? "Comparison ready ✓" : `AI extracting “${cols[active - 1]}”…`}
        </p>
      </div>
    );
  }

  if (kind === "Research Agent") {
    /* agent plan executing step by step */
    const steps = ["Plan: 5 steps drafted", "Searching literature…", "Screening 64 papers", "Writing the report"];
    const active = tick % (steps.length + 1);
    return (
      <div className="h-36 flex flex-col justify-center gap-1.5">
        {steps.map((s, i) => (
          <div
            key={s}
            className={cn(
              "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-all duration-500",
              i < active ? "border-green-200 bg-green-50/60" : i === active ? "border-blue-300 bg-blue-50 shadow-sm" : "border-gray-100 opacity-40"
            )}
          >
            {i < active ? (
              <Check className="w-3 h-3 text-green-500 shrink-0" />
            ) : i === active ? (
              <Loader2 className="w-3 h-3 text-blue-500 animate-spin shrink-0" />
            ) : (
              <span className="w-3 h-3 rounded-full border border-gray-200 shrink-0" />
            )}
            <span className="text-[9.5px] font-semibold text-gray-600">{s}</span>
          </div>
        ))}
      </div>
    );
  }

  if (kind === "Pipeline Designer") {
    /* pipeline blocks connecting left → right with flowing dot */
    const blocks = ["Input", "QC", "Align", "Counts"];
    const active = tick % blocks.length;
    return (
      <div className="h-36 flex items-center justify-center gap-0">
        {blocks.map((b, i) => (
          <div key={b} className="flex items-center">
            <div
              className={cn(
                "w-12 h-10 rounded-lg border flex flex-col items-center justify-center transition-all duration-500",
                i === active
                  ? "border-blue-400 bg-blue-50 shadow-md scale-110"
                  : i < active
                    ? "border-green-200 bg-green-50/60"
                    : "border-gray-200 bg-white"
              )}
            >
              <Boxes className={cn("w-3 h-3", i <= active ? "text-blue-500" : "text-gray-300")} />
              <span className="text-[8px] font-bold text-gray-500 mt-0.5">{b}</span>
            </div>
            {i < blocks.length - 1 && (
              <span className="relative w-5 h-px bg-gray-200 mx-0.5">
                <span
                  className={cn(
                    "absolute -top-[2.5px] w-1.5 h-1.5 rounded-full transition-all duration-500",
                    i < active ? "left-full bg-green-400" : i === active ? "left-1/2 bg-blue-400 animate-pulse" : "left-0 bg-gray-200"
                  )}
                />
              </span>
            )}
          </div>
        ))}
      </div>
    );
  }

  /* generic fallback demo */
  return (
    <div className="h-24 flex items-center justify-center">
      <span className="text-[10px] text-gray-400">Live preview</span>
  </div>
  );
}

/* ---------------------------------------------------------------- page --- */

export default function LandingPage() {
  const user = useEpigenStore((s) => s.user);
  const refreshAuth = useEpigenStore((s) => s.refreshAuth);
  const openLoginGate = useEpigenStore((s) => s.openLoginGate);
  const openFocusView = useEpigenStore((s) => s.openFocusView);
  const setView = useEpigenStore((s) => s.setView);
  const [query, setQuery] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const [contactSent, setContactSent] = useState(false);
  const [contactSending, setContactSending] = useState(false);

  /* scroll-linked hero fade */
  const heroRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ["start start", "end start"] });
  const heroOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0.15]);
  const heroY = useTransform(scrollYProgress, [0, 1], [0, 90]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* hero search → connected workspace Search tab with the query */
  function runSearch(q?: string) {
    const value = (q ?? query).trim();
    if (!value) {
      toast({ title: "Type a research question first" });
      return;
    }
    openLoginGate("Sign in to search 460M papers — guests can continue too.", () => {
      const s = useEpigenStore.getState();
      s.setPapersQuery(value);
      s.setPapers([]);
      s.setPapersSearched(false);
      s.setView("search-papers");
    });
  }

  /* standalone tools (compare / agent / design) get their own page (Req 3) */
  function openStandalone(key: "compare-papers" | "agent" | "design") {
    openLoginGate(`Sign in to open this tool — guests can continue too.`, () => {
      useEpigenStore.getState().openFocusView(key);
    });
  }

  /* workspace tools stay connected — open the full workspace on that tab */
  function openWorkspaceTab(key: ViewKind) {
    openLoginGate(`Sign in to open the workspace — guests can continue too.`, () => {
      useEpigenStore.getState().setView(key);
    });
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    }
    await refreshAuth();
    setSigningOut(false);
  }

  async function sendContact(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (contactSending) return;
    setContactSending(true);
    const form = e.currentTarget;
    const data = new FormData(form);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          email: data.get("email"),
          message: data.get("message"),
        }),
      });
      if (!res.ok) throw new Error();
      setContactSent(true);
      form.reset();
      toast({ title: "Message sent", description: "We'll get back to you within a day." });
    } catch {
      toast({ title: "Could not send", description: "Please try again.", variant: "destructive" });
    } finally {
      setContactSending(false);
    }
  }

  const navLinks = [
    { label: "Features", href: "#features" },
    { label: "How it works", href: "#how" },
    { label: "Agent", href: "#agent" },
    { label: "Pricing", href: "#pricing" },
    { label: "FAQ", href: "#faq" },
    { label: "Contact", href: "#contact" },
  ];

  return (
    <div className="min-h-screen bg-white text-gray-800 font-sans-epi overflow-x-hidden">
      {/* ============================== NAVBAR ============================== */}
      <header className="fixed top-0 inset-x-0 z-50 border-b border-gray-100 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-2.5 shrink-0" aria-label="epigen46 home">
            <img src="/epigen46-logo.png" alt="epigen46" className="h-8 w-auto" />
            <span className="hidden sm:inline text-[10px] font-bold text-blue-600/70 uppercase tracking-[0.2em] mt-0.5">v3</span>
          </a>

          <nav className="hidden lg:flex items-center gap-1" aria-label="Sections">
            {navLinks.map((l) => (
              <a
                key={l.href}
                href={l.href}
                className="px-3 py-2 text-[13px] font-medium text-gray-500 hover:text-blue-700 rounded-lg hover:bg-blue-50/60 transition-colors"
              >
                {l.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <button
                  onClick={() => setView("topic-map")}
                  className="hidden sm:inline-flex items-center gap-1.5 text-[13px] font-semibold text-gray-600 hover:text-blue-700 border border-gray-200 hover:border-blue-300 rounded-full px-3.5 py-2 transition-colors"
                >
                  <Workflow className="w-4 h-4" /> Workspace
                </button>
                <button
                  onClick={() => void signOut()}
                  className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-400 hover:text-red-500 transition-colors px-2"
                >
                  {signingOut ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => openLoginGate("Welcome back — sign in to your research workspace.", undefined, true)}
                  className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-600 hover:text-blue-700 px-2 transition-colors"
                >
                  <LogIn className="w-4 h-4" /> Sign in
                </button>
                <button
                  onClick={() => openLoginGate("Create your account — projects, saving and the agent await.", undefined, true)}
                  className="landing-shine bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[13px] font-bold px-4 py-2 rounded-full transition-all hover:scale-[1.03] shadow-md shadow-blue-500/20"
                >
                  Get started
                </button>
              </>
            )}
            <button
              onClick={() => setMenuOpen((o) => !o)}
              className="lg:hidden p-2 text-gray-500 hover:text-blue-700"
              aria-label="Toggle menu"
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="w-5 h-5" /> : <MessageSquare className="w-5 h-5" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="lg:hidden border-t border-gray-100 bg-white/95 backdrop-blur-xl px-4 py-3 space-y-1">
            {navLinks.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setMenuOpen(false)}
                className="block px-3 py-2.5 text-sm font-medium text-gray-600 hover:text-blue-700 hover:bg-blue-50/60 rounded-lg"
              >
                {l.label}
              </a>
            ))}
            {user && (
              <button
                onClick={() => {
                  setMenuOpen(false);
                  setView("topic-map");
                }}
                className="w-full text-left px-3 py-2.5 text-sm font-medium text-blue-700 hover:bg-blue-50/60 rounded-lg"
              >
                Open Workspace
              </button>
            )}
          </div>
        )}
      </header>

      {/* ============================== HERO ============================== */}
      <div id="top" ref={heroRef} className="relative pt-16 overflow-hidden">
        {/* backdrop: grid + blue blobs on white */}
        <div aria-hidden className="absolute inset-0 landing-grid" />
        <div aria-hidden className="landing-blob absolute -top-32 left-[8%] w-[420px] h-[420px] rounded-full bg-blue-200/40 blur-[110px]" />
        <div aria-hidden className="landing-blob absolute top-10 right-[4%] w-[380px] h-[380px] rounded-full bg-cyan-100/50 blur-[100px]" style={{ animationDelay: "-6s" }} />
        <div aria-hidden className="landing-blob absolute -bottom-40 left-1/3 w-[460px] h-[460px] rounded-full bg-indigo-100/40 blur-[120px]" style={{ animationDelay: "-3s" }} />

        <motion.div style={{ opacity: heroOpacity, y: heroY }} className="relative">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-14 sm:pt-20 pb-10 grid lg:grid-cols-[1.05fr_0.95fr] gap-10 items-center">
            {/* left: copy + search */}
            <div>
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50/80 px-3.5 py-1.5 mb-6"
              >
                <span className="relative flex w-2 h-2">
                  <span className="absolute inline-flex w-full h-full rounded-full bg-blue-400 opacity-60 animate-ping" />
                  <span className="relative inline-flex w-2 h-2 rounded-full bg-blue-500" />
                </span>
                <span className="text-[11.5px] font-semibold text-blue-700 tracking-wide">
                  The research lens across 460M papers — Nature, PubMed, Science & more
                </span>
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.05 }}
                className="text-4xl sm:text-5xl lg:text-[3.6rem] font-semibold leading-[1.06] tracking-tight text-gray-900"
              >
                Your next paper starts
                <br />
                <span className="landing-gradient-text font-bold">with one question.</span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.12 }}
                className="mt-5 text-[15.5px] sm:text-lg text-gray-500 leading-relaxed max-w-xl"
              >
                One question zooms through every journal we index. epigen46 finds
                the papers, screens them, compares them and writes the report —
                with citations you can click.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.18 }}
                className="mt-7 flex items-center rounded-2xl border border-gray-200 bg-white shadow-[0_8px_40px_-12px_rgba(37,99,235,0.25)] pl-5 pr-1.5 py-1.5 focus-within:border-blue-400 focus-within:shadow-[0_8px_50px_-10px_rgba(37,99,235,0.4)] transition-all max-w-xl"
              >
                <Search className="w-4.5 h-4.5 text-gray-400 shrink-0" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && runSearch()}
                  placeholder="Ask anything — try “How does sleep affect memory consolidation?”"
                  aria-label="Research question"
                  className="flex-1 bg-transparent outline-none px-3.5 text-sm text-gray-800 placeholder:text-gray-400 min-w-0"
                />
                <button
                  onClick={() => runSearch()}
                  className="landing-shine bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold px-5 py-2.5 rounded-xl transition-transform hover:scale-[1.03] flex items-center gap-1.5 shrink-0"
                >
                  Search <ArrowRight className="w-4 h-4" />
                </button>
              </motion.div>
              <div className="flex flex-wrap items-center gap-2 mt-4">
                <span className="text-[11px] text-gray-400 font-medium mr-1">Popular:</span>
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => runSearch(s)}
                    className="border border-gray-200 bg-white hover:border-blue-300 hover:text-blue-700 text-gray-500 text-[11.5px] font-medium px-3 py-1.5 rounded-full transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* right: 3D lens stage */}
            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.7, delay: 0.15 }}
              className="hidden sm:block"
            >
              <HeroStage />
            </motion.div>
          </div>

          {/* stats strip — full width */}
          <div className="relative mx-auto max-w-7xl px-4 sm:px-6 pb-12">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-px rounded-2xl border border-gray-200 bg-gray-200/70 overflow-hidden">
              {STATS.map(([v, l]) => (
                <div key={l} className="bg-white px-5 py-5 text-center">
                  <div className="text-xl sm:text-2xl font-bold landing-gradient-text">{v}</div>
                  <div className="text-[11px] text-gray-400 mt-1 font-medium">{l}</div>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </div>

      {/* ============================== SOURCES MARQUEE ============================== */}
      <div className="border-y border-gray-100 bg-gray-50/60 py-6">
        <p className="text-center text-[11px] font-bold tracking-[0.2em] text-gray-400 uppercase mb-4">
          The lens searches across
        </p>
        <div className="landing-marquee-mask overflow-hidden">
          <div className="landing-marquee flex w-max gap-3 items-center">
            {[...LENS_ORDER, ...LENS_ORDER].map((pub, i) => (
              <span
                key={`${pub}-${i}`}
                className="whitespace-nowrap rounded-xl border border-gray-200 bg-white px-5 py-3 shadow-sm flex items-center gap-2 h-14"
              >
                <PublicationLogo pub={pub} color={PUB_META[pub].color} className="h-5" />
                <span className="text-[12px] font-semibold text-gray-400">{PUB_META[pub].tag}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* ============================== FEATURES ============================== */}
      <Section
        id="features"
        eyebrow="The toolkit"
        title={
          <>
            One connected workspace — <span className="landing-gradient-text font-bold">plus three power apps</span>
          </>
        }
        desc="Topic → Review → Write live together: what you find feeds your review, and your review feeds your writing. Compare, the Agent and the Pipeline designer run as their own focused apps, one click from anywhere."
      >
        {/* connected workspace tools — hover to expand with a live mini-demo (Req 2 v2) */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4 items-start">
          {WORKSPACE_TOOLS.map((t, i) => (
            <motion.div
              key={t.key}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ delay: 0.04 * i, duration: 0.4 }}
              className="contents"
            >
              <ToolDemoCard label={t.label} desc={t.desc} icon={t.icon} onOpen={() => openWorkspaceTab(t.key)} />
            </motion.div>
          ))}
        </div>

        {/* standalone power apps — 3D tilt cards */}
        <div className="grid md:grid-cols-3 gap-5">
          {STANDALONE_TOOLS.map((tool, i) => {
            const Icon = tool.icon;
            return (
              <motion.div
                key={tool.key}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ delay: 0.07 * i, duration: 0.5 }}
              >
                <TiltCard
                  onClick={() => openStandalone(tool.key)}
                  className="relative h-full rounded-3xl border border-gray-200 bg-gradient-to-b from-white to-blue-50/40 p-6 hover:border-blue-300 shadow-[0_20px_50px_-30px_rgba(37,99,235,0.45)]"
                >
                  <div className="landing-tilt-glow relative">
                    <div className="flex items-start justify-between mb-4">
                      <span className="w-12 h-12 rounded-2xl bg-white border border-blue-100 shadow-sm flex items-center justify-center landing-tilt-icon">
                        <Icon className="w-5.5 h-5.5 text-blue-600" />
                      </span>
                      <span className="text-[9.5px] font-bold tracking-[0.14em] px-2.5 py-1 rounded-full border border-blue-100 bg-blue-50 text-blue-600">
                        STANDALONE APP
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-gray-900 mb-0.5">{tool.title}</h3>
                    <p className="text-[12px] font-semibold text-blue-600 mb-2.5">{tool.tagline}</p>
                    <p className="text-[13px] leading-relaxed text-gray-500 mb-4">{tool.desc}</p>

                    {/* looping process demo — always playing inside the card (Req 2 v3) */}
                    <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-3 mb-3 select-none pointer-events-none">
                      <ToolDemo kind={tool.title} />
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11.5px] text-gray-400 italic truncate">{tool.example}</span>
                      <span className="shrink-0 inline-flex items-center gap-1 text-[12.5px] font-bold text-blue-600 opacity-70 group-hover:opacity-100 transition-opacity">
                        Open <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </TiltCard>
              </motion.div>
            );
          })}
        </div>
      </Section>

      {/* ============================== HOW IT WORKS ============================== */}
      <div className="relative bg-gradient-to-b from-blue-50/70 via-white to-white">
        <Section
          id="how"
          eyebrow="The method"
          title={
            <>
              One flow. <span className="landing-gradient-text font-bold">Three stages.</span> Zero copy-paste.
            </>
          }
          desc="Results move forward automatically: what you find feeds your review, and your review feeds your writing. Nothing gets lost between tabs — every stage is one click away in the same workspace."
        >
          <div className="relative grid md:grid-cols-3 gap-5">
            <div aria-hidden className="hidden md:block absolute top-[52px] left-[16%] right-[16%] h-0.5 bg-gradient-to-r from-blue-200 via-indigo-200 to-blue-200 rounded-full" />
            {FLOW_STEPS.map((step, i) => {
              const Icon = step.icon;
              return (
                <motion.div
                  key={step.n}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{ delay: 0.08 * i, duration: 0.5 }}
                  className="relative rounded-3xl border border-gray-200 bg-white p-6 shadow-[0_16px_40px_-30px_rgba(37,99,235,0.35)]"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <span className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center">
                      <Icon className="w-5 h-5 text-blue-600" />
                    </span>
                    <span className="text-[26px] font-bold text-blue-100 tracking-tight">{step.n}</span>
                  </div>
                  <h3 className="text-[15px] font-bold tracking-[0.12em] text-blue-700 mb-2">{step.title}</h3>
                  <p className="text-[13px] leading-relaxed text-gray-500">{step.desc}</p>
                </motion.div>
              );
            })}
          </div>
        </Section>
      </div>

      {/* ============================== AGENT ============================== */}
      <Section
        id="agent"
        eyebrow="Autonomous"
        title={
          <>
            Meet <span className="landing-gradient-text font-bold">Pip</span>, your research agent
          </>
        }
        desc="Give Pip one goal. It plans the steps, reads the literature, runs the statistics and writes the report — while you watch every thought."
      >
        <div className="relative overflow-hidden rounded-3xl border border-gray-200 bg-gradient-to-b from-blue-50/60 to-white">
          <div className="relative grid lg:grid-cols-[0.9fr_1.1fr] gap-0">
            <div className="relative flex flex-col items-center justify-center p-8 lg:p-10 border-b lg:border-b-0 lg:border-r border-gray-100">
              <div className="landing-beacon rounded-[28%] p-1 bg-gradient-to-br from-blue-400/30 to-cyan-300/30">
                <img
                  src="/peacock/peacock-hero.png"
                  alt="Pip the peacock scientist"
                  className="w-40 h-40 sm:w-48 sm:h-48 object-contain rounded-[26%]"
                />
              </div>
              <p className="mt-5 text-center text-[13px] text-gray-500 max-w-[240px] leading-relaxed">
                <b className="text-gray-800">Pip</b> — plans · searches · screens · analyzes · writes
              </p>
              <span className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 border border-blue-100 bg-blue-50 px-3 py-1 rounded-full">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" /> online
              </span>
            </div>
            <div className="p-8 lg:p-10 grid gap-3.5 sm:grid-cols-2 content-center">
              {[
                { icon: Search, t: "Searches & cites", d: "Real papers, real sources, no hallucinated references." },
                { icon: ClipboardList, t: "Screens for you", d: "Inclusion criteria applied across every candidate paper." },
                { icon: Boxes, t: "Analyzes data", d: "CSV/XLSX in — 16 statistical & 11 ML methods on tap." },
                { icon: PenLine, t: "Writes the report", d: "IMRaD structure, live citations, charts embedded." },
                { icon: Sparkles, t: "Shows its thinking", d: "Every reasoning step viewable, nothing hidden." },
                { icon: Workflow, t: "Returns everything", d: "One output with all results, back in the chat." },
              ].map((f) => {
                const Icon = f.icon;
                return (
                  <div key={f.t} className="flex items-start gap-3 rounded-2xl border border-gray-100 bg-white p-3.5 shadow-sm">
                    <span className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-blue-600" />
                    </span>
                    <div>
                      <p className="text-[13px] font-bold text-gray-800">{f.t}</p>
                      <p className="text-[11.5px] text-gray-400 leading-snug mt-0.5">{f.d}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Section>

      {/* ============================== PRICING ============================== */}
      <div className="relative bg-gradient-to-b from-white via-blue-50/50 to-white">
        <Section
          id="pricing"
          eyebrow="Pricing"
          title={
            <>
              Serious tooling, <span className="landing-gradient-text font-bold">student-friendly pricing</span>
            </>
          }
          desc="Start free, upgrade when your literature outgrows it. Cancel anytime."
        >
          <div className="grid md:grid-cols-3 gap-6 items-stretch">
            {PRICING.map((plan, i) => (
              <motion.div
                key={plan.name}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ delay: 0.07 * i, duration: 0.5 }}
                className={cn(
                  "relative rounded-3xl border p-7 flex flex-col",
                  plan.highlight
                    ? "border-blue-300 bg-white shadow-[0_30px_70px_-30px_rgba(37,99,235,0.5)] md:-mt-3 md:mb-3"
                    : "border-gray-200 bg-white/70"
                )}
              >
                {plan.highlight && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 landing-shine bg-[#2563EB] text-white text-[10px] font-bold tracking-[0.14em] px-3.5 py-1.5 rounded-full uppercase">
                    Most popular
                  </span>
                )}
                <p className="text-[13px] font-bold text-gray-500 uppercase tracking-wide">{plan.name}</p>
                <div className="flex items-baseline gap-1.5 mt-3 mb-1">
                  <span className="text-4xl font-bold text-gray-900">{plan.price}</span>
                  <span className="text-[12.5px] text-gray-400 font-medium">{plan.per}</span>
                </div>
                <p className="text-[13px] text-gray-500 leading-relaxed mb-5">{plan.desc}</p>
                <ul className="space-y-2.5 mb-7 flex-1">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-[13px] text-gray-600">
                      <Check className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                      {f}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() =>
                    user
                      ? toast({ title: `${plan.name} plan`, description: "Billing is not enabled in this demo build." })
                      : openLoginGate(`Sign in to choose the ${plan.name} plan.`, undefined, true)
                  }
                  className={cn(
                    "w-full rounded-xl py-3 text-sm font-bold transition-all",
                    plan.highlight
                      ? "landing-shine bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-md shadow-blue-500/25"
                      : "border border-gray-200 hover:border-blue-300 hover:text-blue-700 text-gray-700 bg-white"
                  )}
                >
                  {plan.cta}
                </button>
              </motion.div>
            ))}
          </div>
          <p className="text-center text-[12px] text-gray-400 mt-6">
            Prices in ₹ (INR), GST included. Academic discounts available — write to us from the contact section below.
          </p>
        </Section>
      </div>

      {/* ============================== FAQ ============================== */}
      <Section
        id="faq"
        eyebrow="FAQ"
        title="Answers, before you ask"
        desc="The questions researchers ask us most."
      >
        <div className="max-w-3xl space-y-3">
          {FAQS.map((f, i) => (
            <div
              key={f.q}
              className={cn(
                "rounded-2xl border transition-colors",
                faqOpen === i ? "border-blue-200 bg-blue-50/40" : "border-gray-200 bg-white"
              )}
            >
              <button
                onClick={() => setFaqOpen(faqOpen === i ? null : i)}
                className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left"
                aria-expanded={faqOpen === i}
              >
                <span className="text-[14.5px] font-semibold text-gray-800">{f.q}</span>
                <ChevronDown
                  className={cn("w-4 h-4 text-gray-400 shrink-0 transition-transform", faqOpen === i && "rotate-180 text-blue-600")}
                />
              </button>
              {faqOpen === i && (
                <p className="px-5 pb-5 text-[13.5px] leading-relaxed text-gray-500">{f.a}</p>
              )}
            </div>
          ))}
        </div>
      </Section>

      {/* ============================== CTA ============================== */}
      <section className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 pb-20">
        <div className="relative overflow-hidden rounded-[2rem] border border-blue-100 bg-gradient-to-b from-blue-50 via-white to-white px-6 py-14 sm:py-16 text-center">
          <div aria-hidden className="absolute inset-0 landing-grid opacity-70" />
          <div aria-hidden className="landing-blob absolute -top-20 left-1/2 -translate-x-1/2 w-[380px] h-[280px] rounded-full bg-blue-200/50 blur-[90px]" />
          <div className="relative">
            <h2 className="text-2xl sm:text-4xl font-semibold text-gray-900 tracking-tight leading-tight">
              Your next paper starts with <span className="landing-gradient-text font-bold">one question</span>
            </h2>
            <p className="mt-4 text-[15px] text-gray-500 max-w-lg mx-auto">
              Free to explore. Sign in when you want projects, history and the agent.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={() => runSearch(SUGGESTIONS[0])}
                className="landing-shine bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm px-7 py-3.5 rounded-2xl transition-transform hover:scale-[1.03] flex items-center gap-2 shadow-lg shadow-blue-500/25"
              >
                Try a live search <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() =>
                  user
                    ? setView("topic-map")
                    : openLoginGate("Create your account — projects, saving and the agent await.", undefined, true)
                }
                className="border border-gray-200 hover:border-blue-300 bg-white hover:text-blue-700 text-gray-700 font-bold text-sm px-7 py-3.5 rounded-2xl transition-colors"
              >
                {user ? "Open workspace" : "Create free account"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ============================== CONTACT ============================== */}
      <div className="border-t border-gray-100 bg-gray-50/60">
        <Section
          id="contact"
          eyebrow="Contact"
          title="Talk to a human"
          desc="Questions about plans, pilots for your lab, or a bug that bit you — we read everything."
        >
          <div className="grid lg:grid-cols-[1fr_1.2fr] gap-8">
            <div className="space-y-4">
              {[
                { icon: Mail, t: "Email", d: "epigen46@gmail.com — replies within a day" },
                { icon: MessageSquare, t: "Research support", d: "Ask inside the app — the AI drawer answers 24/7" },
                { icon: Bot, t: "Lab pilots", d: "Onboarding + shared libraries for teams of 5+" },
              ].map((c) => {
                const Icon = c.icon;
                return (
                  <div key={c.t} className="flex items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
                    <span className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                      <Icon className="w-4.5 h-4.5 text-blue-600" />
                    </span>
                    <div>
                      <p className="text-[13.5px] font-bold text-gray-800">{c.t}</p>
                      <p className="text-[12px] text-gray-400 mt-0.5">{c.d}</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <form onSubmit={sendContact} className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm space-y-3.5">
              <div className="grid sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="contact-name" className="text-[12px] font-semibold text-gray-600 mb-1 block">
                    Name
                  </label>
                  <input
                    id="contact-name"
                    name="name"
                    required
                    placeholder="Dr. Jane Doe"
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label htmlFor="contact-email" className="text-[12px] font-semibold text-gray-600 mb-1 block">
                    Email
                  </label>
                  <input
                    id="contact-email"
                    name="email"
                    type="email"
                    required
                    placeholder="jane@university.edu"
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="contact-msg" className="text-[12px] font-semibold text-gray-600 mb-1 block">
                  Message
                </label>
                <textarea
                  id="contact-msg"
                  name="message"
                  required
                  rows={4}
                  placeholder="Tell us about your research and what you need…"
                  className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 resize-none"
                />
              </div>
              <button
                type="submit"
                disabled={contactSending}
                className="landing-shine w-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-sm font-bold py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                {contactSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                {contactSent ? "Sent — thank you!" : "Send message"}
              </button>
            </form>
          </div>
        </Section>
      </div>

      {/* ============================== FOOTER ============================== */}
      <footer className="border-t border-gray-100">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-12 grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <img src="/epigen46-logo.png" alt="epigen46" className="h-8 w-auto mb-3" />
            <p className="text-[12.5px] text-gray-400 leading-relaxed max-w-xs">
              The research workspace that finds, reviews and writes — with an
              agent that does the heavy lifting.
            </p>
          </div>
          <div>
            <p className="text-[11px] font-bold tracking-[0.18em] text-gray-400 uppercase mb-3">Workspace</p>
            <ul className="space-y-2">
              {WORKSPACE_TOOLS.slice(0, 5).map((t) => (
                <li key={t.key}>
                  <button onClick={() => openWorkspaceTab(t.key)} className="text-[13px] text-gray-500 hover:text-blue-700 transition-colors">
                    {t.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-[11px] font-bold tracking-[0.18em] text-gray-400 uppercase mb-3">Apps</p>
            <ul className="space-y-2">
              {STANDALONE_TOOLS.map((t) => (
                <li key={t.key}>
                  <button onClick={() => openStandalone(t.key)} className="text-[13px] text-gray-500 hover:text-blue-700 transition-colors">
                    {t.title}
                  </button>
                </li>
              ))}
              <li>
                <button onClick={() => window.dispatchEvent(new Event("epigen46:open-tour"))} className="text-[13px] text-gray-500 hover:text-blue-700 transition-colors">
                  Guided tour
                </button>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-[11px] font-bold tracking-[0.18em] text-gray-400 uppercase mb-3">Company</p>
            <ul className="space-y-2">
              <li><a href="#pricing" className="text-[13px] text-gray-500 hover:text-blue-700 transition-colors">Pricing</a></li>
              <li><a href="#faq" className="text-[13px] text-gray-500 hover:text-blue-700 transition-colors">FAQ</a></li>
              <li><a href="#contact" className="text-[13px] text-gray-500 hover:text-blue-700 transition-colors">Contact</a></li>
              {user ? (
                <li>
                  <button onClick={() => void signOut()} className="text-[13px] text-gray-500 hover:text-red-500 transition-colors">
                    Sign out
                  </button>
                </li>
              ) : (
                <li>
                  <button
                    onClick={() => openLoginGate("Welcome back — sign in to your research workspace.", undefined, true)}
                    className="text-[13px] text-gray-500 hover:text-blue-700 transition-colors"
                  >
                    Sign in
                  </button>
                </li>
              )}
            </ul>
          </div>
        </div>
        <div className="border-t border-gray-100">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px] text-gray-400">
            <span>© 2026 epigen46 v3 — research, made conversational</span>
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" /> AI by GLM + Groq
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
