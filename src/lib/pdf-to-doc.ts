/**
 * Client-side PDF → editable HTML converter.
 *
 * Runs entirely in the browser with pdf.js (already a dependency of the
 * reader). No server round-trip, no external service to be slow or
 * unavailable — which is why the server pipeline's failures kept dead-ending
 * the "editable document" feature. Output is real HTML: headings, paragraphs
 * in reading order (two-column layouts handled), figures captured as
 * canvas screenshots of the region between text bands, and scanned pages
 * (no text layer) captured as full-page screenshots.
 */

type Line = {
  text: string;
  x: number; /* left, page-space units */
  right: number; /* right edge */
  top: number; /* top of line */
  bottom: number;
  fontHeight: number;
  bold: boolean;
  col: 0 | 1;
};

type Figure = { y: number; col: 0 | 1; dataUrl: string; caption?: string };

const PAGE_RENDER_SCALE = 2.5; /* crisp screenshots, kept reasonable in size */
const MAX_FIGURES = 60;
const MIN_FIG_GAP = 52; /* page-space units of text-free band = a figure */
const MAX_FIG_HEIGHT = 430; /* cap absurdly tall crops (posters etc.) */
const JPEG_QUALITY = 0.88;

export async function pdfToEditableHtml(
  src: { data: Uint8Array } | { url: string }
): Promise<{ html: string; words: number; figures: number; pages: number; scanned: number }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString();

  /* pdf.js TRANSFERS (detaches) the buffer — always hand it a copy */
  const doc =
    "data" in src
      ? await pdfjs.getDocument({ data: src.data.slice() }).promise
      : await pdfjs.getDocument({ url: src.url }).promise;

  /* first pass: lines per page + body font size across the document */
  const pageLines: Line[][] = [];
  const pageViews: { width: number; height: number }[] = [];
  const allFontHeights: number[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    pageViews.push({ width: vp.width, height: vp.height });
    const tc = await page.getTextContent();
    type Raw = { str: string; x: number; top: number; bottom: number; h: number; bold: boolean };
    const raws: Raw[] = [];
    for (const it of tc.items as { str?: string; transform?: number[]; fontName?: string; height?: number }[]) {
      if (!it.transform) continue;
      const str = it.str ?? "";
      if (!str.trim()) continue;
      const tx = it.transform;
      const h = Math.hypot(tx[2], tx[3]) || it.height || 10;
      raws.push({
        str,
        x: tx[4],
        top: vp.height - tx[5] - h,
        bottom: vp.height - tx[5] + h * 0.25,
        h,
        bold: /bold|black|heavy|semib/i.test(it.fontName ?? ""),
      });
    }
    /* merge raws on the same baseline into lines */
    const lines: Line[] = [];
    for (const r of raws) {
      const line = lines.find((l) => Math.abs(l.top - r.top) < Math.max(2.5, r.h * 0.35));
      if (line) {
        line.text += r.x - line.right > r.h * 0.22 && !line.text.endsWith(" ") ? " " + r.str : r.str;
        line.right = Math.max(line.right, r.x + r.str.length * r.h * 0.5);
        line.bottom = Math.max(line.bottom, r.bottom);
        line.bold = line.bold || r.bold;
        line.fontHeight = Math.max(line.fontHeight, r.h);
      } else {
        lines.push({
          text: r.str,
          x: r.x,
          right: r.x + r.str.length * r.h * 0.5,
          top: r.top,
          bottom: r.bottom,
          fontHeight: r.h,
          bold: r.bold,
          col: 0,
        });
      }
      allFontHeights.push(r.h);
    }
    /* drop page furniture: bare page numbers / short folios hugging the
       top or bottom margin (running heads, "Page 3", "3/14") */
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i];
      const t = l.text.trim();
      const nearTop = l.top < vp.height * 0.055;
      const nearBottom = l.bottom > vp.height * 0.945;
      const bareNumber = /^[\divxlcm]+$/i.test(t) && t.length <= 4;
      const shortFolio = t.length <= 8 && /^[\d\s./-–—]+$/.test(t);
      if ((nearTop || nearBottom) && (bareNumber || shortFolio)) {
        lines.splice(i, 1);
      }
    }
    pageLines.push(lines);
  }

  /* body font size = median across the whole document */
  const sorted = [...allFontHeights].sort((a, b) => a - b);
  const bodyFont = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 10;

  /* second pass: column assignment, figure bands, assembly */
  const parts: string[] = [];
  let figures = 0;
  let words = 0;
  let scanned = 0;

  for (let p = 0; p < doc.numPages; p++) {
    const lines = pageLines[p];
    const view = pageViews[p];

    /* scanned page: no text → full-page screenshot, no text elements */
    if (lines.length === 0) {
      scanned++;
      if (figures < MAX_FIGURES) {
        const img = await renderPageRegion(doc, p + 1, view, 0, 0, view.width, view.height);
        if (img) {
          parts.push(figHtml(img, `Page ${p + 1}`));
          figures++;
        }
      }
      continue;
    }

    /* two-column detection: bimodal line starts (left margin vs mid-page) */
    const split = view.width / 2;
    const leftStart = lines.filter((l) => l.x < view.width * 0.42).length;
    const midStart = lines.filter((l) => l.x >= split - 20 && l.x <= view.width * 0.62 && l.right > view.width * 0.7).length;
    const twoCol = leftStart >= lines.length * 0.25 && midStart >= lines.length * 0.25;
    for (const l of lines) l.col = twoCol && l.x >= split - 20 ? 1 : 0;

    /* figure bands: vertical gaps with no text (per column when 2-col).
       Lines that are real captions ("Figure 3 …", "Table 2 …") directly
       under a band are attached to the figure instead of cluttering the
       body text — this is what made early conversions look misaligned. */
    const figs: Figure[] = [];
    if (figures < MAX_FIGURES) {
      const page = await doc.getPage(p + 1);
      for (const col of twoCol ? ([0, 1] as const) : ([0] as const)) {
        const colLines = twoCol ? lines.filter((l) => l.col === col) : lines;
        if (colLines.length < 1) continue;
        const colX0 = twoCol ? (col === 0 ? 30 : split - 8) : 24;
        const colX1 = twoCol ? (col === 0 ? split + 8 : view.width - 24) : view.width - 24;
        const sortedByTop = [...colLines].sort((a, b) => a.top - b.top);
        /* gaps to check: page-top → first line, between lines, last line → page-bottom */
        const gaps: [number, number][] = [];
        if (sortedByTop[0].top >= MIN_FIG_GAP + 40) {
          gaps.push([0, sortedByTop[0].top]); /* figure ABOVE the first text line */
        }
        for (let i = 0; i < sortedByTop.length - 1; i++) {
          gaps.push([sortedByTop[i].bottom, sortedByTop[i + 1].top]);
        }
        const lastBottom = sortedByTop[sortedByTop.length - 1].bottom;
        if (view.height - lastBottom >= MIN_FIG_GAP + 60) {
          gaps.push([lastBottom, view.height]); /* figure BELOW the last line */
        }
        for (const [gapTop, gapBottom] of gaps) {
          if (gapBottom - gapTop >= MIN_FIG_GAP && figures + figs.length < MAX_FIGURES) {
            /* a caption line hugging the BOTTOM of the band (within 26pt,
               starting with Fig/Table/N) becomes the figure's caption */
            let caption = "";
            let y1 = Math.min(gapBottom + 6, view.height);
            const under = sortedByTop.find(
              (l) => l.top >= gapBottom - 4 && l.top - gapBottom < 26 && /^(fig(ure|\.)?|table|scheme|plate)\s*\d+/i.test(l.text.trim())
            );
            if (under) {
              caption = under.text.trim();
              y1 = Math.min(under.bottom + 4, view.height);
            }
            const y0 = Math.max(gapTop - 6, 0);
            const h = y1 - y0;
            if (h > MIN_FIG_GAP * 0.7) {
              const img = await renderPageRegion(
                doc,
                p + 1,
                view,
                colX0,
                y0,
                colX1 - colX0,
                Math.min(h, MAX_FIG_HEIGHT),
                page
              );
              if (img) figs.push({ y: y0, col: col as 0 | 1, dataUrl: img, caption });
            }
          }
        }
      }
      figures += figs.length;
      /* caption lines are consumed by their figure — drop them from the
         body stream so they don't reappear as stray paragraphs */
      if (figs.some((f) => f.caption)) {
        for (let i = lines.length - 1; i >= 0; i--) {
          if (figs.some((f) => f.caption === lines[i].text.trim())) lines.splice(i, 1);
        }
      }
    }

    /* reading order: col-0 top→bottom (with its figures interleaved), then col-1 */
    const stream: ({ type: "line"; line: Line } | { type: "fig"; fig: Figure })[] = [];
    const ordered = twoCol
      ? [...lines.filter((l) => l.col === 0), ...lines.filter((l) => l.col === 1)]
      : lines;
    for (const l of ordered) {
      /* figures of this column that sit above the line → emit first */
      for (const f of figs) {
        if (f.col === l.col && f.y < l.top && !stream.some((s) => s.type === "fig" && s.fig === f)) {
          stream.push({ type: "fig", fig: f });
        }
      }
      stream.push({ type: "line", line: l });
    }
    for (const f of figs) {
      if (!stream.some((s) => s.type === "fig" && s.fig === f)) stream.push({ type: "fig", fig: f });
    }

    /* assemble: paragraphs (adjacent close lines merge), headings (big/bold) */
    let para: { text: string; fontHeight: number; bold: boolean } | null = null;
    let figIdx = 0;
    const flushPara = () => {
      if (!para || !para.text.trim()) return;
      const r = para.fontHeight / bodyFont;
      const text = escapeHtml(para.text.trim());
      if (r >= 1.55 && para.text.length < 120) parts.push(`<h1>${text}</h1>`);
      else if (r >= 1.28 && para.text.length < 140) parts.push(`<h2>${text}</h2>`);
      else if ((r >= 1.14 && para.text.length < 150) || (para.bold && para.text.length < 90)) {
        parts.push(`<h3>${text}</h3>`);
      } else {
        parts.push(`<p>${text}</p>`);
        words += para.text.split(/\s+/).filter(Boolean).length;
      }
      para = null;
    };
    for (const item of stream) {
      if (item.type === "fig") {
        flushPara();
        figIdx++;
        parts.push(figHtml(item.fig.dataUrl, item.fig.caption || `Figure ${figIdx}`));
        continue;
      }
      const l = item.line;
      const isHeadingish = l.fontHeight >= bodyFont * 1.14 && l.text.length < 150;
      if (para) {
        const gap = l.top - paraBottomOf(para);
        const sameBlock = gap <= Math.max(para.fontHeight * 1.9, 16) && !isHeadingish;
        if (sameBlock) {
          /* dehyphenate: "computa-" + "tional" → "computational" */
          if (/[a-zà-ÿ]-$/.test(para.text) && /^[a-zà-ÿ]/.test(l.text)) {
            para.text = para.text.slice(0, -1) + l.text;
          } else {
            const needsSpace = !para.text.endsWith(" ") && !/[-–\/]$/.test(para.text);
            para.text += (needsSpace ? " " : "") + l.text;
          }
          para.bold = para.bold && l.bold;
          para.fontHeight = Math.max(para.fontHeight * 0.7, Math.min(para.fontHeight, l.fontHeight));
          (para as { bottom?: number }).bottom = l.bottom;
        } else {
          flushPara();
          para = { text: l.text, fontHeight: l.fontHeight, bold: l.bold };
          (para as { bottom?: number }).bottom = l.bottom;
        }
      } else {
        para = { text: l.text, fontHeight: l.fontHeight, bold: l.bold };
        (para as { bottom?: number }).bottom = l.bottom;
      }
    }
    flushPara();
  }

  return {
    html: parts.join("\n"),
    words,
    figures,
    pages: doc.numPages,
    scanned,
  };
}

/* paragraph bottom tracking (kept off the public type) */
function paraBottomOf(para: { fontHeight: number; text: string; bold: boolean }): number {
  return (para as { bottom?: number }).bottom ?? 0;
}

function figHtml(dataUrl: string, caption: string): string {
  return `<figure class="doc-fig"><img src="${dataUrl}" alt="${escapeHtml(caption)}" loading="lazy" /><figcaption>${escapeHtml(caption)}</figcaption></figure>`;
}

async function renderPageRegion(
  doc: { getPage(n: number): Promise<PdfPageForRender> },
  pageNum: number,
  view: { width: number; height: number },
  x: number,
  y: number,
  w: number,
  h: number,
  reusedPage?: PdfPageForRender
): Promise<string | null> {
  try {
    const page = reusedPage ?? (await doc.getPage(pageNum));
    const vp = page.getViewport({ scale: PAGE_RENDER_SCALE });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    /* crop the requested region (page-space → canvas-space × scale) */
    const sx = Math.max(0, Math.floor(x * PAGE_RENDER_SCALE));
    const sy = Math.max(0, Math.floor(y * PAGE_RENDER_SCALE));
    const sw = Math.min(canvas.width - sx, Math.ceil(w * PAGE_RENDER_SCALE));
    const sh = Math.min(canvas.height - sy, Math.ceil(h * PAGE_RENDER_SCALE));
    if (sw < 24 || sh < 24) return null;
    const crop = document.createElement("canvas");
    crop.width = sw;
    crop.height = sh;
    const cctx = crop.getContext("2d");
    if (!cctx) return null;
    cctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    /* JPEG keeps multi-MB screenshots manageable */
    return crop.toDataURL("image/jpeg", JPEG_QUALITY);
  } catch {
    return null;
  }
}

type PdfPageForRender = {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }): { promise: Promise<void> };
};

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
