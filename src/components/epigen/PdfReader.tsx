"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Minus,
  Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { HL_COLORS, type HighlightColor } from "@/lib/annotation-colors";

/**
 * PdfReader — renders a real PDF page by page on canvas with a transparent
 * SELECTABLE text layer on top (the pdf.js text layer approach). The paper
 * looks exactly like the PDF — layout, figures, tables, equations — while
 * text remains selectable for highlighting/annotation.
 *
 * ANNOTATION SUPPORT (v3):
 *  - `annotations` are painted as translucent highlight rectangles in a
 *    layer between the canvas and the text layer (real PDF-annotator look,
 *    mix-blend multiply), rebuilt on every page render / zoom change.
 *  - clicking a highlighted passage opens that annotation (caret-position
 *    hit testing against the per-span character index).
 *  - annotations that carry a note get a small pencil badge at the end of
 *    their last highlight rect.
 *  - `jumpRequest` scrolls to (and flashes) a given annotation's quote,
 *    switching pages when the quote lives on another page.
 *
 * Props:
 *  - src:            pdf.js document source ({ url } or { data: Uint8Array })
 *  - annotations:    [{ id, quote, color, note }]
 *  - highlightsVisible: show/hide the highlight overlay
 *  - onMarkClick(id, x, y): a highlight was clicked (viewport coords)
 *  - onSelection(text): fired when the user finishes selecting text
 *  - onTextExtracted(text, pages): full document text for AI context
 *  - jumpRequest:    { annId, quote, nonce } — scroll to + flash this quote
 *  - className:      wrapper styling
 */

type PdfSource = { url: string } | { data: Uint8Array };

type TextItem = {
  str: string;
  transform: number[];
  width: number;
  height: number;
  fontName?: string;
};

export type PdfAnnotation = {
  id: string;
  quote: string;
  color: HighlightColor;
  note?: string;
};

type SpanRec = { el: HTMLElement; start: number; end: number };

function normalize(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export default function PdfReader({
  src,
  annotations = [],
  highlightsVisible = true,
  onMarkClick,
  onSelection,
  onTextExtracted,
  onToggleHighlights,
  jumpRequest,
  className,
  compact = false,
}: {
  src: PdfSource;
  annotations?: PdfAnnotation[];
  highlightsVisible?: boolean;
  onMarkClick?: (annId: string, x: number, y: number) => void;
  onSelection?: (text: string) => void;
  onTextExtracted?: (text: string, pages: number) => void;
  onToggleHighlights?: () => void;
  jumpRequest?: { annId: string; quote: string; nonce: number } | null;
  className?: string;
  compact?: boolean;
}) {
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1.15);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [rendering, setRendering] = useState(false);
  /* bumped after each finished page render → triggers highlight painting */
  const [renderTick, setRenderTick] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const hlLayerRef = useRef<HTMLDivElement>(null);
  /* the always-rendered root — the text layer only exists after loading,
   * so listeners attach here (delegation), not on the layer itself */
  const rootRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<{ numPages: number; getPage(n: number): Promise<PdfPage> } | null>(null);
  const lastSelection = useRef("");
  /* per-page normalized text cache (for jump-to-quote page lookup) */
  const pageTextCache = useRef<Map<number, string>>(new Map());
  /* pending jump — flashed after the next paint completes */
  const pendingJump = useRef<{ annId: string; quote: string } | null>(null);
  /* annotation list snapshot for the paint pass (avoids stale closures) */
  const annRef = useRef(annotations);
  annRef.current = annotations;
  const hlVisibleRef = useRef(highlightsVisible);
  hlVisibleRef.current = highlightsVisible;
  /* render token — only the newest renderPage call may touch the DOM */
  const renderToken = useRef(0);

  /* load the document once per src */
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    setNumPages(0);
    setPage(1);
    lastSelection.current = "";
    pageTextCache.current.clear();
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url
        ).toString();
        const doc = await pdfjs.getDocument(src).promise;
        if (cancelled) return;
        docRef.current = doc as unknown as { numPages: number; getPage(n: number): Promise<PdfPage> };
        setNumPages(doc.numPages);
        /* surface extractable text to the parent (AI chat context) */
        if (onTextExtracted) {
          try {
            let text = "";
            const max = Math.min(doc.numPages, 12);
            for (let i = 1; i <= max; i++) {
              const p = await doc.getPage(i);
              const tc = await p.getTextContent();
              const pt = tc.items.map((it) => ("str" in it ? (it as TextItem).str : "")).join(" ");
              pageTextCache.current.set(i, normalize(pt));
              text += pt + "\n";
            }
            if (!cancelled) onTextExtracted(text.slice(0, 40000), doc.numPages);
          } catch {
            /* text extraction is best-effort */
          }
        }
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src instanceof Uint8Array ? (src as { data: Uint8Array }).data?.byteLength ?? 0 : (src as { url: string }).url]);

  /* render the current page (canvas + text layer) */
  const renderPage = useCallback(async () => {
    const doc = docRef.current;
    const canvas = canvasRef.current;
    const textLayer = textLayerRef.current;
    if (!doc || !canvas || !textLayer || page < 1 || page > doc.numPages) return;
    const token = ++renderToken.current;
    setRendering(true);
    try {
      const pdfPage = await doc.getPage(page);
      const viewport = pdfPage.getViewport({ scale: scale * 1.5 /* crisp on retina */ });
      const cssWidth = viewport.width / 1.5;
      const cssHeight = viewport.height / 1.5;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      await pdfPage.render({ canvasContext: ctx, viewport }).promise;
      /* a newer render started while we awaited — abandon this one */
      if (token !== renderToken.current) return;

      /* cache this page's normalized text (jump lookups) */
      try {
        const tc0 = await pdfPage.getTextContent();
        pageTextCache.current.set(
          page,
          normalize((tc0.items as { str?: string }[]).map((it) => it.str ?? "").join(" "))
        );
      } catch {
        /* best-effort */
      }

      /* text layer: text items merged into LINE-level spans (items on the
         same baseline join into one span) so dragging selects whole words
         and phrases naturally, exactly like selecting text in a PDF viewer */
      textLayer.innerHTML = "";
      textLayer.style.width = `${cssWidth}px`;
      textLayer.style.height = `${cssHeight}px`;
      const tc = await pdfPage.getTextContent();
      /* stale again after the second await — abandon */
      if (token !== renderToken.current) return;
      /* span coordinates live in unscaled page space; the layer's CSS box is
         page-size × scale (the canvas is scale×1.5 device px but styled back
         to scale×pagesize CSS px). So multiply page-space by `scale` ONLY. */
      const layerScale = scale;
      const vp1 = pdfPage.getViewport({ scale: 1 });

      /* collect positioned items, then bucket by baseline */
      type PosItem = { str: string; x: number; top: number; h: number; mono: boolean; hasEOL: boolean };
      const items: PosItem[] = [];
      for (const item of tc.items as (TextItem & { hasEOL?: boolean })[]) {
        if (!item.str && !item.hasEOL) continue;
        if (!item.transform) continue;
        const tx = item.transform;
        const x0 = tx[4];
        const y1 = vp1.height - tx[5];
        const fontHeight = Math.hypot(tx[2], tx[3]) || item.height || 10;
        items.push({
          str: item.str,
          x: x0,
          top: y1 - fontHeight,
          h: fontHeight,
          mono: !!item.fontName?.includes("mono"),
          hasEOL: !!item.hasEOL,
        });
      }
      /* group items whose baselines sit within 2px → one line span */
      const lines: { top: number; h: number; parts: PosItem[] }[] = [];
      for (const it of items) {
        const line = lines.find((l) => Math.abs(l.top - it.top) < 2);
        if (line) {
          line.parts.push(it);
          line.h = Math.max(line.h, it.h);
        } else {
          lines.push({ top: it.top, h: it.h, parts: [it] });
        }
      }
      for (const line of lines) {
        line.parts.sort((a, b) => a.x - b.x);
        /* join with spacing derived from the x-gap so word breaks feel real */
        let text = "";
        let prevEnd: number | null = null;
        for (const p of line.parts) {
          if (prevEnd !== null && p.x - prevEnd > p.h * 0.22 && !text.endsWith(" ")) text += " ";
          text += p.str;
          prevEnd = p.x + p.str.length * p.h * 0.5;
        }
        if (!text.trim()) continue;
        const first = line.parts[0];
        const last = line.parts[line.parts.length - 1];
        /* span width: from first glyph to last glyph + a small tail, so the
           invisible text never overlaps a neighboring column/line */
        const spanLeft = first.x * layerScale;
        const spanWidth = Math.min(
          (last.x + last.str.length * last.h * 0.5 - first.x) * layerScale + 8,
          cssWidth - spanLeft
        );
        const span = document.createElement("span");
        span.textContent = text;
        span.style.position = "absolute";
        span.style.left = `${spanLeft}px`;
        span.style.top = `${line.top * layerScale}px`;
        span.style.width = `${Math.max(spanWidth, 20)}px`;
        span.style.fontSize = `${line.h * layerScale}px`;
        /* exactly one line of height — no bleed into the line below */
        span.style.lineHeight = `${Math.max(line.h * layerScale, 8)}px`;
        span.style.overflow = "hidden";
        span.style.fontFamily = first.mono ? "monospace" : "inherit";
        span.style.whiteSpace = "pre";
        span.style.color = "transparent";
        span.style.cursor = "text";
        textLayer.appendChild(span);
      }
      /* page render complete → paint annotations */
      setRenderTick((t) => t + 1);
    } catch {
      /* render failures shouldn't blank the reader — keep last page */
    } finally {
      setRendering(false);
    }
  }, [page, scale]);

  useEffect(() => {
    if (!loading && numPages > 0) void renderPage();
  }, [loading, numPages, renderPage]);

  /* ------------------ annotation highlight overlay ------------------ */

  /* Build a whitespace-normalized character index over the text-layer
     spans: norm string + per-char map back to (span, offset). */
  const buildSpanIndex = useCallback((): { norm: string; spans: SpanRec[] } => {
    const layer = textLayerRef.current;
    if (!layer) return { norm: "", spans: [] };
    const spans: SpanRec[] = [];
    let norm = "";
    for (const el of Array.from(layer.children) as HTMLElement[]) {
      const text = el.textContent ?? "";
      if (!text.trim()) continue;
      if (norm.length) norm += " ";
      const start = norm.length;
      /* spaces inside the span collapse like selection.toString() does */
      let pendingSpace = false;
      let first = true;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (/\s/.test(ch)) {
          pendingSpace = true;
        } else {
          if (pendingSpace && !first) norm += " ";
          norm += ch;
          pendingSpace = false;
          first = false;
        }
      }
      /* trailing space between spans is synthetic (added above next round) */
      spans.push({ el, start, end: norm.length });
    }
    return { norm, spans };
  }, []);

  /* locate a quote in the index (exact → case-insensitive → prefix) */
  const findQuoteRange = useCallback(
    (norm: string, quote: string): [number, number] | null => {
      const q = normalize(quote);
      if (!q) return null;
      let i = norm.indexOf(q);
      if (i === -1) {
        const lower = norm.toLowerCase();
        i = lower.indexOf(q.toLowerCase());
      }
      if (i === -1) {
        /* prefix match: first ~48 chars of the quote (long PDF selections
           often have trailing line-break artifacts) */
        const head = q.slice(0, 48);
        if (head.length > 12) i = norm.toLowerCase().indexOf(head.toLowerCase());
        if (i === -1) {
          const tail = q.slice(-48);
          if (tail.length > 12) i = norm.toLowerCase().indexOf(tail.toLowerCase());
        }
      }
      if (i === -1) return null;
      return [i, i + q.length - 1];
    },
    []
  );

  /* paint the annotation rectangles into the highlight layer */
  const paintHighlights = useCallback(() => {
    const hl = hlLayerRef.current;
    const layer = textLayerRef.current;
    if (!hl || !layer) return;
    hl.innerHTML = "";
    if (!hlVisibleRef.current) return;
    const anns = annRef.current;
    if (!anns.length) return;

    const { norm, spans } = buildSpanIndex();
    if (!norm) return;
    const layerRect = layer.getBoundingClientRect();

    for (const ann of anns) {
      if (!ann.quote) continue;
      const range = findQuoteRange(norm, ann.quote);
      if (!range) continue;
      const [qs, qe] = range; /* inclusive char range in norm */

      /* collect (span, from, to) slices covered by the quote */
      const slices: { span: SpanRec; from: number; to: number }[] = [];
      for (const span of spans) {
        if (span.end < qs || span.start > qe) continue;
        slices.push({
          span,
          from: Math.max(qs, span.start) - span.start,
          to: Math.min(qe, span.end) - span.start,
        });
      }
      if (!slices.length) continue;

      const color = HL_COLORS[ann.color] ?? HL_COLORS.yellow;
      let lastRect: DOMRect | null = null;
      for (const s of slices) {
        const textNode = s.span.el.firstChild;
        if (!textNode || textNode.nodeType !== Node.TEXT_NODE) continue;
        try {
          const r = document.createRange();
          r.setStart(textNode, s.from);
          r.setEnd(textNode, s.to + 1);
          for (const rect of Array.from(r.getClientRects())) {
            if (rect.width < 1 || rect.height < 1) continue;
            const div = document.createElement("div");
            div.className = "pdf-hl";
            div.setAttribute("data-ann-id", ann.id);
            div.style.background = color.bg;
            div.style.left = `${rect.left - layerRect.left}px`;
            div.style.top = `${rect.top - layerRect.top}px`;
            div.style.width = `${rect.width}px`;
            div.style.height = `${rect.height}px`;
            hl.appendChild(div);
            lastRect = rect;
          }
        } catch {
          /* range over a partially-removed node — skip */
        }
      }
      /* note badge at the end of the last rect */
      if (ann.note && lastRect) {
        const badge = document.createElement("div");
        badge.className = "pdf-hl-note";
        badge.title = "Note — click to open";
        badge.style.left = `${lastRect.right - layerRect.left + 2}px`;
        badge.style.top = `${lastRect.top - layerRect.top - 4}px`;
        badge.textContent = "✎";
        hl.appendChild(badge);
      }
    }

    /* a pending jump lands here once its page is painted */
    const jump = pendingJump.current;
    if (jump) {
      pendingJump.current = null;
      const el = hl.querySelector(`.pdf-hl[data-ann-id="${jump.annId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("ann-flash");
        setTimeout(() => el.classList.remove("ann-flash"), 1700);
      }
    }
  }, [buildSpanIndex, findQuoteRange]);

  /* repaint on: page render finished, annotations changed, visibility toggled */
  useEffect(() => {
    if (loading || renderTick === 0) return;
    const raf = requestAnimationFrame(() => paintHighlights());
    return () => cancelAnimationFrame(raf);
  }, [renderTick, annotations, highlightsVisible, loading, paintHighlights]);

  /* jump-to-quote: find the page holding the quote, switch, then flash */
  useEffect(() => {
    if (!jumpRequest || loading || !docRef.current) return;
    const doc = docRef.current;
    const q = normalize(jumpRequest.quote);
    if (!q) return;
    (async () => {
      try {
        let target = page;
        /* current page's index is already painted — check the cache/live DOM */
        const { norm } = buildSpanIndex();
        if (!findQuoteRange(norm, jumpRequest.quote)) {
          /* search the cached per-page texts */
          for (let p = 1; p <= doc.numPages; p++) {
            let pt = pageTextCache.current.get(p);
            if (!pt) {
              const pg = await doc.getPage(p);
              const tc = await pg.getTextContent();
              pt = normalize((tc.items as { str?: string }[]).map((it) => it.str ?? "").join(" "));
              pageTextCache.current.set(p, pt);
            }
            if (pt.includes(q) || pt.toLowerCase().includes(q.toLowerCase())) {
              target = p;
              break;
            }
          }
        }
        pendingJump.current = { annId: jumpRequest.annId, quote: jumpRequest.quote };
        if (target !== page) {
          setPage(target); /* render → paint → flash */
        } else {
          paintHighlights();
        }
      } catch {
        /* best-effort */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpRequest?.nonce]);

  /* click on a highlight — GEOMETRIC hit-test against the painted rects.
     (A caret-based approach breaks here: the transparent line spans can
     overlap horizontally — the width estimate overshoots — so
     caretRangeFromPoint resolves to a NEIGHBORING span's text.) The rects
     come from Range.getClientRects over the exact highlighted text, so
     point-in-rect is precise. Delegated on the ALWAYS-RENDERED root. */
  useEffect(() => {
    const rootEl = rootRef.current;
    if (!rootEl) return;
    /* capture the non-null root for the closure */
    const root: HTMLDivElement = rootEl;
    function onClick(e: MouseEvent) {
      /* ignore clicks that end a selection drag */
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;
      const hl = hlLayerRef.current;
      if (!hl) return;
      for (const r of Array.from(hl.querySelectorAll(".pdf-hl"))) {
        const b = r.getBoundingClientRect();
        if (
          e.clientX >= b.left - 2 &&
          e.clientX <= b.right + 2 &&
          e.clientY >= b.top - 2 &&
          e.clientY <= b.bottom + 2
        ) {
          const id = r.getAttribute("data-ann-id");
          if (id) {
            onMarkClickRef.current?.(id, b.left + 10, b.top);
            return;
          }
        }
      }
    }
    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, []);

  /* stable refs so the click handler never goes stale */
  const onMarkClickRef = useRef(onMarkClick);
  onMarkClickRef.current = onMarkClick;

  /* report finished selections to the parent (for the annotation toolbar) */
  const handleMouseUp = useCallback(() => {
    const sel = window.getSelection();
    const text = sel?.toString().replace(/\s+/g, " ").trim() ?? "";
    if (text && text !== lastSelection.current && text.length > 1) {
      lastSelection.current = text;
      onSelection?.(text.slice(0, 600));
    }
  }, [onSelection]);

  const pageLabel = useMemo(
    () => (numPages > 0 ? `${page} / ${numPages}` : "…"),
    [page, numPages]
  );

  if (failed) {
    return (
      <div ref={rootRef} className={cn("rounded-xl border border-gray-200 bg-white py-12 text-center", className)}>
        <p className="text-sm font-semibold text-gray-600">Couldn&apos;t load this PDF</p>
        <p className="text-xs text-gray-400 mt-1">It may be behind a login or temporarily offline.</p>
      </div>
    );
  }

  return (
    <div ref={rootRef} className={cn("flex flex-col rounded-xl border border-gray-200 bg-gray-100 overflow-hidden", className)}>
      {/* toolbar */}
      <div className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 bg-white border-b border-gray-200 flex-wrap">
        <button
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          disabled={page <= 1 || loading}
          className="p-1.5 rounded-lg hover:bg-gray-100 disabled:opacity-30 text-gray-600"
          aria-label="Previous page"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-[11.5px] font-bold text-gray-600 tabular-nums min-w-[52px] text-center">
          {pageLabel}
        </span>
        <button
          onClick={() => setPage((p) => Math.min(numPages, p + 1))}
          disabled={page >= numPages || loading}
          className="p-1.5 rounded-lg hover:bg-gray-100 disabled:opacity-30 text-gray-600"
          aria-label="Next page"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <span className="w-px h-5 bg-gray-200 mx-1" />
        <button
          onClick={() => setScale((s) => Math.max(0.6, +(s - 0.15).toFixed(2)))}
          className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600"
          aria-label="Zoom out"
        >
          <Minus className="w-4 h-4" />
        </button>
        <span className="text-[11px] font-semibold text-gray-500 tabular-nums min-w-[38px] text-center">
          {Math.round(scale * 100)}%
        </span>
        <button
          onClick={() => setScale((s) => Math.min(2.5, +(s + 0.15).toFixed(2)))}
          className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-600"
          aria-label="Zoom in"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          onClick={() => setScale(1.15)}
          className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"
          aria-label="Reset zoom"
          title="Reset zoom"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        {annotations.length > 0 && (
          <>
            <span className="w-px h-5 bg-gray-200 mx-1" />
            <button
              onClick={() => onToggleHighlights?.()}
              className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"
              title={highlightsVisible ? "Hide highlights" : "Show highlights"}
              aria-label={highlightsVisible ? "Hide highlights" : "Show highlights"}
            >
              {highlightsVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </>
        )}
        <span className="ml-auto flex items-center gap-1.5">
          {rendering && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />}
          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">
            {loading
              ? "loading pdf"
              : annotations.length > 0
                ? `${annotations.length} highlight${annotations.length === 1 ? "" : "s"} on document`
                : "selectable text · figures preserved"}
          </span>
        </span>
      </div>

      {/* page viewport */}
      <div
        className={cn(
          "flex-1 overflow-auto epi-scroll bg-gray-100 p-3 sm:p-5",
          compact ? "max-h-[60vh]" : "max-h-[78vh]"
        )}
      >
        {loading ? (
          <div className="py-16 flex flex-col items-center gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-blue-500" />
            <p className="text-sm font-semibold text-gray-600">Loading the paper…</p>
          </div>
        ) : (
          <div className="relative mx-auto shadow-xl bg-white" style={{ width: "fit-content" }}>
            <canvas ref={canvasRef} className="block rounded-sm" />
            {/* highlight layer — between the canvas and the text layer */}
            <div
              ref={hlLayerRef}
              className="absolute inset-0"
              style={{ zIndex: 1, pointerEvents: "none" }}
            />
            <div
              ref={textLayerRef}
              data-text-layer="1"
              onMouseUp={handleMouseUp}
              className="absolute inset-0 select-text"
              style={{ lineHeight: 1.05, WebkitUserSelect: "text", zIndex: 2 }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/* minimal pdf.js page typings */
type PdfPage = {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }): { promise: Promise<void> };
  getTextContent(): { items: unknown[] };
};
