"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { PUB_META, PublicationLogo, type PubKey } from "./PublicationLogos";

/**
 * LensThrobber — the signature loading animation (Req 5 + Req 1 v2): a big
 * magnifying lens whose glass ZOOMS INTO one publication at a time — the
 * publication's real logo flies into the lens, scales up inside the glass,
 * then gives way to the next (PubMed → Nature → ScienceDirect → …).
 */

/* the search order shown while loading */
export const LENS_ORDER: Exclude<PubKey, "default">[] = [
  "pubmed",
  "nature",
  "sciencedirect",
  "nejm",
  "arxiv",
  "biorxiv",
  "geo",
  "semanticscholar",
  "openalex",
  "europepmc",
  "cell",
  "lancet",
  "medrxiv",
];

/* legacy export kept for older imports */
export const LENS_SOURCES = LENS_ORDER.map((k) => ({
  name: PUB_META[k].label,
  tag: PUB_META[k].tag,
  color: PUB_META[k].color,
}));

/* ------------------------------------------------------------------ lens -- */

/**
 * The zooming lens itself — reusable. Every `interval` ms the publication
 * inside the glass changes; within that window the logo zooms in, holds,
 * then zooms out (4 sub-phases).
 */
export function ZoomingLens({
  active,
  interval = 1400,
  size = 96,
  className,
  showCaption = true,
}: {
  active: number;
  interval?: number;
  size?: number;
  className?: string;
  showCaption?: boolean;
}) {
  /* sub-tick drives the zoom-in / hold / zoom-out phases inside the glass */
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    setPhase(0);
    const t = setInterval(() => setPhase((p) => (p + 1) % 4), interval / 4);
    return () => clearInterval(t);
  }, [interval, active]);

  const pub = LENS_ORDER[active % LENS_ORDER.length];
  const meta = PUB_META[pub];
  const zoomed = phase === 1 || phase === 2;

  return (
    <div className={cn("relative", className)} style={{ width: size, height: size }} aria-hidden>
      {/* rotating dashed sweep ring */}
      <div className="absolute inset-0 rounded-full border-2 border-dashed border-blue-200 animate-[lens-rotate_7s_linear_infinite]" />
      {/* lens body */}
      <div className="lens-body absolute inset-2.5" />
      {/* glass highlight */}
      <div className="absolute inset-2.5 rounded-full bg-gradient-to-br from-white/70 via-transparent to-blue-100/30 pointer-events-none" />
      {/* handle */}
      <div className="absolute -right-1 -bottom-1 w-5 h-1.5 rounded-full bg-gradient-to-r from-blue-500 to-blue-700 origin-left rotate-45" />

      {/* the publication INSIDE the glass */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className={cn(
            "flex flex-col items-center justify-center transition-all duration-300 ease-out",
            zoomed ? "lens-zoom-in" : "lens-zoom-out"
          )}
        >
          <PublicationLogo
            pub={pub}
            color={meta.color}
            className={cn("h-5 transition-all duration-300", zoomed ? "h-9" : "h-5")}
          />
          {showCaption && zoomed && (
            <span className="text-[9px] font-bold text-gray-500 mt-1">{meta.tag}</span>
          )}
        </div>
      </div>

      {/* sparkle glint */}
      <div className="absolute left-5 top-4 w-2 h-2 rounded-full bg-white/90 blur-[1px] animate-pulse" />
    </div>
  );
}

/**
 * Full panel version — big lens zooming publications + rotating status line
 * + a rail of all publication logos (active one big, done ones ticked).
 */
export function LensThrobber({
  title = "Searching publications…",
  steps,
  className,
}: {
  title?: string;
  steps?: string[];
  className?: string;
}) {
  const [active, setActive] = useState(0);

  const defaultSteps = [
    "Sweeping the literature with the research lens…",
    "Zooming into each database, one by one…",
    "Reading abstracts, extracting answers…",
    "Ranking the most relevant evidence…",
  ];
  const stepLines = steps?.length ? steps : defaultSteps;

  useEffect(() => {
    const t = setInterval(() => setActive((a) => (a + 1) % LENS_ORDER.length), 1400);
    return () => clearInterval(t);
  }, []);

  return (
    <div
      className={cn(
        "relative overflow-hidden bg-white border border-gray-200 rounded-2xl shadow-sm px-6 py-10 sm:px-10 sm:py-12",
        className
      )}
    >
      {/* faint blue radial wash */}
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(37,99,235,0.06),transparent_60%)]" />

      <div className="relative flex flex-col items-center">
        <ZoomingLens active={active} size={112} />

        <p className="text-[15px] font-bold text-gray-800 mt-5">{title}</p>
        <p className="text-[13px] text-gray-500 mt-1 h-5">
          {stepLines[Math.min(Math.floor(active / 3), stepLines.length - 1)]}
        </p>

        {/* publication rail — logos light up as they're "searched" */}
        <div className="mt-7 w-full max-w-xl">
          <div className="flex flex-wrap justify-center items-center gap-x-4 gap-y-2.5">
            {LENS_ORDER.map((pub, i) => {
              const meta = PUB_META[pub];
              const isActive = i === active;
              const done = i < active;
              return (
                <span
                  key={pub}
                  className={cn(
                    "flex flex-col items-center transition-all duration-300",
                    isActive ? "scale-110" : done ? "opacity-60" : "opacity-30"
                  )}
                  title={meta.label}
                >
                  <PublicationLogo pub={pub} color={isActive ? meta.color : "#94A3B8"} className="h-4" />
                  {isActive && <span className="w-1 h-1 rounded-full bg-blue-500 animate-pulse mt-1" />}
                  {done && <Tick className="w-2.5 h-2.5 text-green-400 mt-0.5" />}
                </span>
              );
            })}
          </div>
          {/* progress track */}
          <div className="mt-5 h-1 w-full max-w-xs mx-auto rounded-full bg-gray-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400 transition-all duration-500"
              style={{ width: `${((active + 1) / LENS_ORDER.length) * 100}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function Tick({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

/**
 * Compact inline version — small lens + rotating publication logo.
 */
export function LensSpinner({ className, label }: { className?: string; label?: string }) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setActive((a) => (a + 1) % LENS_ORDER.length), 1300);
    return () => clearInterval(t);
  }, []);
  const pub = LENS_ORDER[active];
  return (
    <span className={cn("inline-flex items-center gap-2", className)} aria-label={label ?? "Loading"}>
      <span className="relative inline-flex w-4 h-4" aria-hidden>
        <span className="absolute inset-0 rounded-full border-[1.5px] border-dashed border-blue-300 animate-[lens-rotate_3s_linear_infinite]" />
        <span className="absolute inset-[3px] rounded-full bg-gradient-to-br from-blue-400/30 to-cyan-300/30 animate-pulse" />
      </span>
      <PublicationLogo pub={pub} color={PUB_META[pub].color} className="h-3" />
    </span>
  );
}

/**
 * Tiny icon-only lens spinner (drop-in replacement for Loader2 in buttons).
 */
export function LensIcon({ className }: { className?: string }) {
  return (
    <span className={cn("relative inline-flex items-center justify-center w-4 h-4", className)} aria-hidden>
      <span className="absolute inset-0 rounded-full border-[1.5px] border-dashed border-current opacity-40 animate-[lens-rotate_2.4s_linear_infinite]" />
      <span className="absolute inset-[3.5px] rounded-full bg-current opacity-70 animate-pulse" />
    </span>
  );
}
