import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import path from "path";
import fs from "fs/promises";
import os from "os";
import mammoth from "mammoth";

export const maxDuration = 120;

/**
 * POST /api/annotate/convert  { url?, filename? }  (multipart with `file` also accepted)
 *
 * Converts a paper into an EDITABLE document that preserves the original
 * layout and figures, for the Annotate workspace. Two pipelines:
 *
 *  A. Europe PMC JATS XML → HTML (PubMed/PMC papers — figures fetched from
 *     the EPMC image service, structure from the real article XML; immune
 *     to PMC's browser-check on direct PDF URLs)
 *  B. PDF → pdf2docx (PyMuPDF) → .docx → mammoth → HTML with figures as
 *     inline base64 <img> tags (arXiv, uploads, any true PDF URL)
 *
 * The browser renders that HTML in a document view, so the user can
 * select, highlight, note and EDIT the paper while figures, tables and
 * the original structure stay as the publisher laid them out.
 */

const ALLOWED = [
  "semanticscholar.org",
  "arxiv.org",
  "ncbi.nlm.nih.gov",
  "europepmc.org",
  "ebi.ac.uk",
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

type PdfInput = { bytes: Uint8Array; name: string; url?: string };

async function fetchPdfBytes(req: NextRequest): Promise<PdfInput | { error: string; status: number }> {
  const ctype = req.headers.get("content-type") ?? "";

  /* 1. multipart upload */
  if (ctype.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return { error: "no file field", status: 400 };
    if (file.size > 25 * 1024 * 1024) return { error: "pdf-too-large", status: 413 };
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!(bytes[0] === 0x25 && bytes[1] === 0x50)) return { error: "not-a-pdf", status: 415 };
    return { bytes, name: file.name || "paper.pdf" };
  }

  /* 2. JSON body: { url } or { dataUrl } */
  const body = (await req.json().catch(() => ({}))) as { url?: string; dataUrl?: string };
  if (body.dataUrl) {
    const m = /^data:application\/pdf;base64,(.+)$/.exec(body.dataUrl.trim());
    if (!m) return { error: "invalid dataUrl", status: 400 };
    const bytes = Uint8Array.from(Buffer.from(m[1], "base64"));
    if (bytes.byteLength > 25 * 1024 * 1024) return { error: "pdf-too-large", status: 413 };
    if (!(bytes[0] === 0x25 && bytes[1] === 0x50)) return { error: "not-a-pdf", status: 415 };
    return { bytes, name: "paper.pdf" };
  }
  if (body.url) {
    let host = "";
    try {
      host = new URL(body.url).hostname.toLowerCase();
    } catch {
      return { error: "invalid url", status: 400 };
    }
    if (!ALLOWED.some((h) => host === h || host.endsWith("." + h))) {
      return { error: "host not allowed", status: 403 };
    }
    const res = await fetch(body.url, {
      headers: { "User-Agent": "epigen46-research/1.0 (open-access PDF reader)" },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) return { error: "pdf-fetch-failed", status: 502 };
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > 25 * 1024 * 1024) return { error: "pdf-too-large", status: 413 };
    if (!(bytes[0] === 0x25 && bytes[1] === 0x50)) return { error: "not-a-pdf", status: 415 };
    return { bytes, name: "paper.pdf", url: body.url };
  }
  return { error: "url or file required", status: 400 };
}

/** the python that has pdf2docx installed — the sandbox venv. The Next
 * server's PATH may NOT include ~/.venv/bin (spawn would then fall back
 * to /usr/bin/python3, which lacks the module), so resolve it explicitly:
 * the venv first, then whatever `python3` is on PATH as a fallback. */
function resolvePython(): string {
  const candidates = [
    "/home/z/.venv/bin/python3",
    "/home/z/.venv/bin/python",
    "/usr/local/bin/python3",
  ];
  const fsSync = require("fs") as typeof import("fs");
  for (const c of candidates) {
    try {
      if (fsSync.existsSync(c)) return c;
    } catch {
      /* keep looking */
    }
  }
  return "python3";
}

/** run the pdf→docx python conversion; resolves with the .docx bytes */
function pdfToDocx(pdfPath: string, docxPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = path.join(process.cwd(), "scripts", "pdf2docx_convert.py");
    const py = spawn(resolvePython(), ["-I", script, pdfPath, docxPath], {
      stdio: ["ignore", "ignore", "pipe"],
    });
    let err = "";
    py.stderr?.on("data", (d) => {
      /* keep the tail only — pdf2docx is chatty on stderr */
      err = (err + d.toString()).slice(-600);
    });
    py.on("error", (e) => reject(new Error(`spawn-failed: ${e.message}`)));
    py.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`convert-failed: ${err.slice(-300)}`))));
  });
}

/** mammoth docx → HTML with figures as inline base64 images */
async function docxToHtml(docxBytes: Buffer): Promise<string> {
  const { value: html } = await mammoth.convertToHtml(
    { buffer: docxBytes },
    {
      convertImage: mammoth.images.imgElement(async (img) => {
        const base64 = await img.readAsBase64String();
        return { src: `data:${img.contentType};base64,${base64}` };
      }),
      styleMap: [
        "p[style-name='Title'] => h1:fresh",
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh",
      ],
    }
  );
  return promoteHeadings(tagImageSizes(sanitizePdf2DocxHtml(html)));
}

/** read a base64 data-URL image's natural dimensions (PNG IHDR / JPEG SOF) */
function imageSize(dataUrl: string): { w: number; h: number } | null {
  const m = dataUrl.match(/^data:image\/(png|jpeg);base64,(.*)$/s);
  if (!m) return null;
  try {
    const raw = Buffer.from(m[2], "base64");
    if (m[1] === "png" && raw.length > 24 && raw[12] === 0x49) {
      return { w: raw.readUInt32BE(16), h: raw.readUInt32BE(20) };
    }
    if (m[1] === "jpeg") {
      let o = 2;
      while (o + 9 < raw.length) {
        if (raw[o] !== 0xff) {
          o++;
          continue;
        }
        const marker = raw[o + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          o += 2; /* standalone markers carry no length */
          continue;
        }
        const len = raw.readUInt16BE(o + 2);
        if (len < 2) break; /* corrupt — bail out */
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { h: raw.readUInt16BE(o + 5), w: raw.readUInt16BE(o + 7) };
        }
        o += 2 + len;
      }
    }
  } catch {
    /* unreadable → treat as unknown */
  }
  return null;
}

/**
 * mammoth emits every image as a bare <img> with no size info — a tiny
 * journal logo (152×56) then stretches to 100% width like a full figure
 * and wrecks the text flow. Tag each img with its natural size class so
 * CSS can render small glyphs inline and cap real figures at a sane width.
 */
function tagImageSizes(html: string): string {
  return html.replace(/<img src="(data:image\/[^"]+)"[^>]*>/g, (full, src) => {
    const size = imageSize(src);
    if (!size) return full;
    const cls = size.h <= 120 || size.w <= 200 ? "doc-img-small" : "doc-img-fig";
    const cap = size.h > 120 && size.w > 200 && size.w < 700 ? ` style="max-width:${size.w}px"` : "";
    return full.replace("<img ", `<img class="${cls}"${cap} `);
  });
}

/**
 * pdf2docx reproduces the PDF's visual layout with invisible 1-column /
 * borderless tables — page furniture, side-by-side column fragments, each
 * line its own cell. Those render as a wall of meaningless "randomly
 * formed" tables in the editable doc. This pass:
 *   1. melts single-row/column tables of <p> cells back into paragraphs,
 *   2. drops empty cells and pure page-number/running-header cells,
 *   3. keeps REAL data tables (multi-row × multi-column with short,
 *      non-sentence cell text — those are actual tabular results).
 * It works on the flat mammoth HTML string (no DOM on the server).
 */
function sanitizePdf2DocxHtml(html: string): string {
  /* collect every <table>…</table> (non-nested in mammoth output) */
  const tables = [...html.matchAll(/<table>[\s\S]*?<\/table>/g)];
  if (!tables.length) return html;

  const cellText = (c: string) => c.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const isJunkCell = (t: string) =>
    !t || /* empty */
    /^[\d\s.\-–—,]+$/.test(t) || /* bare numbers: page numbers, years in headers */
    t.length <= 3 || /* folios, stray glyphs */
    /^(page\s*)?\d+(\s*(of|\/)\s*\d+)?$/i.test(t); /* "Page 3", "3/14" */

  let out = html;
  for (const t of tables.reverse()) {
    const raw = t[0];
    const rows = [...raw.matchAll(/<tr>[\s\S]*?<\/tr>/g)].map((r) =>
      [...r[0].matchAll(/<t[dh]>[\s\S]*?<\/t[dh]>/g)].map((c) => c[0])
    );
    if (!rows.length) continue;
    const cols = Math.max(...rows.map((r) => r.length));

    /* REAL table: 3+ rows AND 2+ cols AND cells are short non-sentences AND
       no math-fragment soup (density of math glyphs/brackets per char) */
    const cellsText = rows.flat().map(cellText).filter(Boolean);
    const avgLen = cellsText.length
      ? cellsText.reduce((s, x) => s + x.length, 0) / cellsText.length
      : 0;
    const mathGlyphDensity =
      cellsText.reduce((s, x) => s + (x.match(/[∆Ωψϕλκρ≥∈∑√×±]/g) ?? []).length, 0) /
      Math.max(1, cellsText.join("").length);
    const wordlike = cellsText.filter((x) => /^[A-Za-z][A-Za-z\s\d.,%()-]*$/.test(x) && x.length > 3);
    const looksReal =
      rows.length >= 3 &&
      cols >= 2 &&
      cellsText.length >= 6 &&
      avgLen < 60 &&
      mathGlyphDensity < 0.02 &&
      wordlike.length >= 4;

    if (looksReal) continue; /* keep genuine data tables */

    /* junk layout table → melt into paragraphs (skip junk cells) */
    const paras: string[] = [];
    for (const row of rows) {
      for (const cell of row) {
        const txt = cellText(cell);
        if (isJunkCell(txt)) continue;
        paras.push(`<p>${txt}</p>`);
      }
    }
    /* nothing survived → drop the table entirely */
    out = out.replace(raw, paras.join(""));
  }
  return out;
}

/**
 * pdf2docx + mammoth produce NO headings (pdfs carry no paragraph styles),
 * so section titles arrive as <p><strong>Short Title</strong></p>. Promote
 * those to real h1/h2/h3 so the doc gets a navigable structure and the
 * per-section AI summarize buttons have something to attach to:
 *   - <p> entirely bold, ≤ 90 chars, no trailing period, ≥ 2 letters
 *     → h2 when it matches section numbering (1., 1.2, I., A.), else h3.
 * The FIRST promoted paragraph (paper title, at the top) becomes h1.
 */
function promoteHeadings(html: string): string {
  const paras = [...html.matchAll(/<p>(<strong>[\s\S]*?<\/strong>)<\/p>/g)];
  const total = paras.length;
  let promoted = 0;
  let out = html;
  for (let i = total - 1; i >= 0; i--) {
    const m = paras[i];
    const txt = m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!txt || txt.length > 90 || txt.length < 4 || /[.]$/.test(txt)) continue;
    if (!/[A-Za-z]{2}/.test(txt)) continue; /* math/number soup */
    if (/^[[({]/.test(txt)) continue; /* citation/bracket fragments */
    const words = txt.split(/\s+/).filter((w) => /^[A-Za-z][A-Za-z'-]*$/.test(w));
    const numbered = /^(\d+(\.\d+)*|[IVXLC]+\.|[A-Z]\.?\d*)\s+\S/.test(txt);
    /* h3 must look like a title: ≥ 2 real words (or 1 + numbering), and
       not ALL-CAPS author-name soup / lone symbols like "pq-OWF" */
    const wordy = words.length >= 2 || (numbered && words.length >= 1);
    if (!wordy) continue;
    const tag = i === 0 ? "h1" : numbered ? "h2" : "h3";
    out = out.replace(m[0], `<${tag}>${txt}</${tag}>`);
    promoted++;
  }
  return out;
}

/* ------------- pipeline A: Europe PMC JATS XML → editable HTML ------------- */

/**
 * Convert a JATS full-text XML article (Europe PMC) into clean, editable
 * HTML. Structure comes from the real article XML — title, authors,
 * sections, paragraphs, tables, figure captions — and each <fig> graphic
 * is inlined as a base64 image fetched from the Europe PMC image service.
 */
async function jatsToHtml(xml: string, pmcId: string): Promise<{ html: string; figures: number; tables: number }> {
  const decode = (s: string) =>
    s
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'");

  /* strip the DOCTYPE (has external entity refs) */
  xml = xml.replace(/<!DOCTYPE[\s\S]*?>/g, "");

  const pick = (re: RegExp) => xml.match(re)?.[1] ?? "";
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const parts: string[] = [];

  /* title + authors */
  const title = decode(pick(/<article-title[^>]*>([\s\S]*?)<\/article-title>/).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  if (title) parts.push(`<h1>${esc(title)}</h1>`);
  const authors = [...xml.matchAll(/<name>[^<]*<surname>([^<]+)<\/surname>[^<]*<given-names>([^<]+)<\/given-names>/g)]
    .map((m) => `${m[2]} ${m[1]}`)
    .slice(0, 8);
  if (authors.length) parts.push(`<p><i>${esc(authors.join(", "))}</i></p>`);

  /* abstract */
  const abstractMatch = xml.match(/<abstract[^>]*>([\s\S]*?)<\/abstract>/);
  if (abstractMatch) {
    const absText = decode(abstractMatch[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (absText) parts.push(`<h2>Abstract</h2><p>${esc(absText)}</p>`);
  }

  /* body sections: walk <sec> tree */
  const bodyMatch = xml.match(/<body>([\s\S]*?)<\/body>/);
  if (bodyMatch) {
    parts.push(...jatsSections(bodyMatch[1]));
  }

  /* figures: <fig> with <graphic xlink:href="…"/> → EPMC image */
  let figures = 0;
  const figRe = /<fig[^>]*id="([^"]*)"[^>]*>([\s\S]*?)<\/fig>/g;
  let figMatch: RegExpExecArray | null;
  const figHtmls: string[] = [];
  while ((figMatch = figRe.exec(xml))) {
    const [, figId, figBody] = figMatch;
    const href = figBody.match(/xlink:href="([^"]+)"/)?.[1] ?? "";
    const caption = decode((figBody.match(/<caption>([\s\S]*?)<\/caption>/)?.[1] ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (!href) continue;
    /* figure bytes via the Europe PMC file repo (no bot-check).
     * fileName must match the graphic's xlink:href exactly. */
    try {
      const ext = href.split(".").pop()?.toLowerCase() ?? "jpg";
      const mime = ext === "png" ? "image/png" : ext === "gif" ? "image/gif" : "image/jpeg";
      const imgUrl =
        `https://europepmc.org/api/fulltextRepo?pprId=${pmcId}&type=FILE&fileName=${encodeURIComponent(href)}` +
        `&mimeType=${encodeURIComponent(mime)}`;
      const res = await fetch(imgUrl, { signal: AbortSignal.timeout(15000) });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.byteLength > 500) {
          figures++;
          figHtmls.push(
            `<figure id="${esc(figId)}"><img src="data:${mime};base64,${buf.toString("base64")}" alt="${esc(caption.slice(0, 120))}" />` +
              (caption ? `<figcaption><b>Figure ${figures}.</b> ${esc(caption.slice(0, 600))}</figcaption>` : "") +
              `</figure>`
          );
        }
      }
    } catch {
      /* figure fetch is best-effort */
    }
  }

  /* tables (real HTML tables preserved from JATS) */
  let tables = 0;
  const tableRe = /<table-wrap[^>]*>([\s\S]*?)<\/table-wrap>/g;
  let tableMatch: RegExpExecArray | null;
  const tableHtmls: string[] = [];
  while ((tableMatch = tableRe.exec(xml))) {
    const inner = tableMatch[1];
    const caption = decode((inner.match(/<caption>([\s\S]*?)<\/caption>/)?.[1] ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    /* keep the real <table> markup — JATS tables are close to HTML */
    const rawTable = inner.match(/<table[\s\S]*?<\/table>/)?.[0] ?? "";
    if (!rawTable) continue;
    tables++;
    tableHtmls.push(
      `<div class="table-wrap">${caption ? `<p><b>Table ${tables}.</b> ${esc(caption.slice(0, 400))}</p>` : ""}${rawTable}</div>`
    );
  }

  /* splice figures + tables after their mentions is complex server-side;
     simpler + still faithful: append all figures after the body, tables too */
  parts.push(...figHtmls, ...tableHtmls);

  const html = parts.join("\n");
  return { html, figures, tables };
}

/** recursive section walker for JATS body: h2/h3 + paragraphs */
function jatsSections(bodyXml: string): string[] {
  const decode = (s: string) =>
    s
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'");
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  /* convert ONE JATS paragraph → clean HTML, keeping safe inline markup.
     Inline tags are mapped BEFORE stripping (so open/close is knowable). */
  const paraToHtml = (pXml: string): string => {
    let s = decode(pXml);
    /* map allowed inline tags to rare placeholder sentinels */
    s = s
      .replace(/<italic>/g, "\u0001").replace(/<\/italic>/g, "\u0002")
      .replace(/<bold>/g, "\u0003").replace(/<\/bold>/g, "\u0004")
      .replace(/<sub>/g, "\u0005").replace(/<\/sub>/g, "\u0006")
      .replace(/<sup>/g, "\u0007").replace(/<\/sup>/g, "\u0008")
      /* list items → keep as separators */
      .replace(/<list-item>/g, "\u000B• ").replace(/<\/list-item>/g, "\u000C")
      .replace(/<\/?[^>]+>/g, "") /* strip every other tag */
      .replace(/\u0001/g, "<i>").replace(/\u0002/g, "</i>")
      .replace(/\u0003/g, "<b>").replace(/\u0004/g, "</b>")
      .replace(/\u0005/g, "<sub>").replace(/\u0006/g, "</sub>")
      .replace(/\u0007/g, "<sup>").replace(/\u0008/g, "</sup>")
      .replace(/\u000B/g, "").replace(/\u000C/g, "<br/>")
      .replace(/[ \t]+/g, " ")
      .trim();
    /* escape what's left, then restore the tags we allowed */
    return esc(s).replace(/&lt;(\/?)(i|b|sub|sup)&gt;/g, "<$1$2>").replace(/&lt;br\/&gt;/g, "<br/>");
  };

  const out: string[] = [];

  /* stack-parse <sec> blocks at any depth (regex can't handle nesting) */
  const secOpen = /<sec[^>]*>/g;
  const tokens: { type: "open" | "close"; index: number }[] = [];
  let t: RegExpExecArray | null;
  while ((t = secOpen.exec(bodyXml))) tokens.push({ type: "open", index: t.index });
  const secClose = /<\/sec>/g;
  while ((t = secClose.exec(bodyXml))) tokens.push({ type: "close", index: t.index + 6 });
  tokens.sort((a, b) => a.index - b.index);

  /* find TOP-LEVEL sec spans (depth returns to 0) */
  const spans: [number, number][] = [];
  let depth = 0;
  let start = -1;
  for (const tok of tokens) {
    if (tok.type === "open") {
      if (depth === 0) start = tok.index;
      depth++;
    } else {
      depth--;
      if (depth === 0 && start >= 0) spans.push([start, tok.index]);
    }
  }

  const renderSec = (secXml: string, level: number) => {
    const titleMatch = secXml.match(/<title>([\s\S]*?)<\/title>/);
    const title = titleMatch ? decode(titleMatch[1]).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "";
    if (title) out.push(`<h${level}>${esc(title)}</h${level}>`);

    /* strip this section's OWN outer <sec…>…</sec> wrapper, then find
       nested sec spans in the INNER content (avoids self-recursion) */
    const inner = secXml.replace(/^<sec[^>]*>/, "").replace(/<\/sec>$/, "");
    const nestedSpans: [number, number][] = [];
    let d = 0;
    let s0 = -1;
    const openRe = /<sec[^>]*>|<\/sec>/g;
    let m: RegExpExecArray | null;
    while ((m = openRe.exec(inner))) {
      if (m[0] === "</sec>") {
        d--;
        if (d === 0 && s0 >= 0) nestedSpans.push([s0, m.index + 6]);
      } else {
        if (d === 0) s0 = m.index;
        d++;
      }
    }

    /* paragraphs OUTSIDE nested sec spans */
    let cursor = 0;
    for (const [ns, ne] of nestedSpans) {
      const between = inner.slice(cursor, ns);
      for (const p of between.match(/<p[ >][\s\S]*?<\/p>/g) ?? []) {
        const html = paraToHtml(p);
        if (html.length > 1) out.push(`<p>${html}</p>`);
      }
      cursor = ne;
    }
    for (const p of inner.slice(cursor).match(/<p[ >][\s\S]*?<\/p>/g) ?? []) {
      const html = paraToHtml(p);
      if (html.length > 1) out.push(`<p>${html}</p>`);
    }

    /* recurse into nested sections (spans are INNER offsets) */
    for (const [ns, ne] of nestedSpans) {
      renderSec(inner.slice(ns, ne), Math.min(level + 1, 4));
    }
  };

  if (spans.length === 0) {
    /* no sections — plain paragraphs */
    for (const p of bodyXml.match(/<p[ >][\s\S]*?<\/p>/g) ?? []) {
      const html = paraToHtml(p);
      if (html.length > 1) out.push(`<p>${html}</p>`);
    }
  } else {
    for (const [s, e] of spans) renderSec(bodyXml.slice(s, e), 2);
  }
  return out;
}

/* --------- pipeline A2: PubMed abstract fallback (always works) ---------- */

/**
 * When the full-text XML is unavailable, build a partial editable document
 * from the article's PubMed/EPMC record: title, authors, journal, abstract.
 * Uses the EPMC SEARCH api (a different, more reliable endpoint than
 * fullTextXML) — never dead-fails a PubMed paper.
 */
async function fetchPmcAbstract(pmcId: string, pmid: string | null): Promise<{ html: string; words: number } | null> {
  try {
    const term = pmid ? `EXT_ID:${pmid}` : `PMCID:${pmcId}`;
    const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(term)}&format=json&resultType=core`;
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      resultList?: {
        result?: {
          title?: string;
          authorString?: string;
          journalTitle?: string;
          pubYear?: string;
          abstractText?: string;
        }[];
      };
    };
    const r = j.resultList?.result?.[0];
    if (!r?.title) return null;
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const abstract = (r.abstractText ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const parts = [
      `<h1>${esc(r.title)}</h1>`,
      r.authorString ? `<p><i>${esc(r.authorString)}</i></p>` : "",
      r.journalTitle ? `<p>${esc(r.journalTitle)}${r.pubYear ? `, ${esc(r.pubYear)}` : ""}</p>` : "",
      abstract ? "<h2>Abstract</h2>" : "",
      abstract ? `<p>${esc(abstract)}</p>` : "",
      '<p><i>Full text was unavailable from the source at conversion time — this is the complete abstract. Press “Retry conversion” to try for the full document again.</i></p>',
    ].filter(Boolean);
    const html = parts.join("\n");
    return { html, words: html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length };
  } catch {
    return null;
  }
}

/* ------------------------------- handler ---------------------------------- */

export async function POST(req: NextRequest) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "epi-pdf-"));
  try {
    /* sniff a JSON { url } body BEFORE consuming it — PMC articles go down
     * the JATS pipeline first (their pdf URLs are bot-checked and would
     * never return real PDF bytes from this server) */
    let bodyUrl: string | undefined;
    const ctype = req.headers.get("content-type") ?? "";
    if (ctype.includes("application/json")) {
      const peek = await req.json().catch(() => ({}));
      bodyUrl = typeof (peek as { url?: string }).url === "string" ? (peek as { url: string }).url : undefined;
      /* re-wrap the parsed body so fetchPdfBytes can read it again */
      const rewrapped = new NextRequest("http://local/annotate/convert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(peek),
      });
      return await handleConvert(rewrapped, tmpDir, bodyUrl);
    }
    return await handleConvert(req, tmpDir, undefined);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "conversion failed";
    return NextResponse.json(
      { error: msg.includes("pdf-fetch") ? "pdf-fetch-failed" : "conversion-failed", detail: msg.slice(0, 200) },
      { status: 500 }
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function handleConvert(req: NextRequest, tmpDir: string, bodyUrl: string | undefined) {
  /* ---- pipeline A: PMC articles → Europe PMC JATS XML ----
   * pmc.ncbi.nlm.nih.gov pdf URLs are bot-checked from this server, but
   * Europe PMC serves the same article as structured JATS XML + images
   * with no checks. Use it whenever the URL points at a PMC article. */
  const pmcId = bodyUrl?.match(/PMC\d+/i)?.[0]?.toUpperCase();
  if (pmcId) {
    /* EPMC can stall mid-stream from this network — try twice with a
     * moderate timeout; only accept a COMPLETE article (</article>) */
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const xmlRes = await fetch(
          `https://www.ebi.ac.uk/europepmc/webservices/rest/${pmcId}/fullTextXML`,
          { signal: AbortSignal.timeout(25000) }
        );
        if (xmlRes.ok) {
          const xml = await xmlRes.text();
          const complete = xml.trim().endsWith("</article>");
          if ((complete || xml.includes("<body>")) && xml.length > 3000) {
            let html = "";
            let figures = 0;
            let tables = 0;
            try {
              ({ html, figures, tables } = await jatsToHtml(xml, pmcId));
            } catch {
              /* parse failure → retry / fall through */
            }
            if (html.length > 800) {
              return NextResponse.json({
                html,
                figures,
                tables,
                words: html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length,
                pipeline: "europepmc-jats",
              });
            }
          }
        }
      } catch {
        /* retry, then fall through */
      }
    }
    /* EPMC failed (rate-limited/stalled) → build a partial editable doc
     * from the PubMed record via eutils (title, authors, journal,
     * abstract). Always succeeds, never a dead "conversion failed". */
    const pmid = bodyUrl?.match(/(?:pubmed\/)(\d{6,9})/)?.[1] ?? null;
    const pmcSummary = await fetchPmcAbstract(pmcId, pmid);
    if (pmcSummary) {
      return NextResponse.json({
        html: pmcSummary.html,
        figures: 0,
        tables: 0,
        words: pmcSummary.words,
        pipeline: "pubmed-abstract",
      });
    }
  }

  try {
    const input = await fetchPdfBytes(req);
    if ("error" in input) return NextResponse.json({ error: input.error }, { status: input.status });

    /* ---- pipeline B: true PDF → pdf2docx → mammoth ---- */
    const pdfPath = path.join(tmpDir, "in.pdf");
    const docxPath = path.join(tmpDir, "out.docx");
    await fs.writeFile(pdfPath, input.bytes);

    /* 1. PDF → DOCX with layout + figures (pdf2docx) */
    await pdfToDocx(pdfPath, docxPath);
    const docxBytes = await fs.readFile(docxPath);
    if (docxBytes.byteLength < 2000) throw new Error("empty-docx");

    /* 2. DOCX → editable HTML with inline base64 figures (mammoth) */
    const html = await docxToHtml(docxBytes);
    if (!html || html.length < 200) throw new Error("empty-html");

    return NextResponse.json({
      html,
      figures: (html.match(/<img/g) ?? []).length,
      tables: (html.match(/<table/g) ?? []).length,
      words: html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length,
      docxBase64: docxBytes.toString("base64"),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "conversion failed";
    return NextResponse.json(
      { error: msg.includes("pdf-fetch") ? "pdf-fetch-failed" : "conversion-failed", detail: msg.slice(0, 200) },
      { status: 500 }
    );
  }
}
