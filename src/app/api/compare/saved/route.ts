import { NextRequest, NextResponse } from "next/server";
import { chatJSON, handoffResponse } from "@/lib/ai";
import { db } from "@/lib/db";
import { maybeUser, getOrCreateUserProject } from "@/lib/auth";
import type { CompareColumn, CompareRow, CompareTableData, Paper } from "@/lib/types";

export const maxDuration = 120;

/**
 * POST /api/compare/saved
 * Build a comparison table from papers the user explicitly selected from
 * their saved list (Req 4: "let the user select and compare papers from
 * their saved papers"). The AI designs columns for EXACTLY these papers —
 * nothing random, nothing extra.
 */

type SavedPaperInput = Pick<Paper, "title" | "authors" | "year" | "citationCount" | "journal" | "source"> & {
  abstract?: string;
};

type AITable = {
  title?: string;
  columns?: { name?: string; description?: string }[];
  cells?: { title?: string; cells?: Record<string, string> }[];
  summary?: string;
  citations?: string[];
};

const SYSTEM_PROMPT = `You are a research assistant that builds a structured comparison table for an EXACT, user-selected set of papers.

The user picked these papers themselves — every one of them MUST appear as a row, in the order given. Never add, drop, rename or reorder papers.

Design columns for THIS set:
- The FIRST column names the entity being compared (e.g. "Study", "Method", "Trial") with a short label per paper.
- Then 6-10 concrete, measurable columns covering: study design & sample, intervention/exposure or method, primary outcome with effect size (CI or p-value when available), key findings, and limitations/quality.
- If the user supplied a research intent, create a dedicated column for every dimension it asks about.
- Column names: 1-3 words, Title Case, concrete (never a vague "Details").

Fill each cell from the paper's title/abstract/metadata as given. Values must be short (under 14 words) and information-dense. If the abstract does not report a dimension, write "Not reported" — never invent data for a specific paper's results.

Finally write a 3-5 sentence synthesis comparing the selected papers, ending with the key citations "(Author et al., Year; …)".

Return JSON exactly:
{
  "title": "<Descriptive table title>",
  "columns": [{ "name": "...", "description": "one-line explanation" }, ...],
  "cells": [{ "title": "<exact paper title>", "cells": { "<column name>": "<value>" } }, ...],
  "summary": "<synthesis paragraph>",
  "citations": ["Author et al. 2023", ...]
}`;

function fallbackTable(papers: SavedPaperInput[], prompt?: string): CompareTableData {
  const columns: CompareColumn[] = [
    { id: "c0", name: "Study", description: "Short label for the paper" },
    { id: "c1", name: "Year", description: "Publication year" },
    { id: "c2", name: "Journal", description: "Where it was published" },
    { id: "c3", name: "Citations", description: "Citation count" },
    { id: "c4", name: "Focus", description: "Main topic of the paper" },
  ];
  const base = (prompt ?? papers[0]?.title ?? "Selected papers").replace(/^./, (c) => c.toUpperCase());
  const rows: CompareRow[] = papers.map((p) => ({
    paper: {
      title: p.title,
      authors: p.authors,
      year: p.year,
      citationCount: p.citationCount,
      journal: p.journal,
      source: p.source,
      abstract: p.abstract,
    },
    cells: {
      c0: p.title.split(":")[0].slice(0, 60),
      c1: String(p.year),
      c2: p.journal || "—",
      c3: String(p.citationCount),
      c4: p.abstract ? p.abstract.slice(0, 90) + "…" : "See full text",
    },
  }));
  return {
    prompt: prompt ?? `Compare ${papers.length} selected papers`,
    title: `${base} — Selected Papers Comparison`,
    sourcesScreened: papers.length,
    columns,
    rows,
    summary: `You selected ${papers.length} papers for comparison. Basic metadata is shown; AI extraction was unavailable, so double-click cells to fill in details manually.`,
    citations: papers.slice(0, 5).map((p) => `${p.authors.split(",")[0]} ${p.year}`),
    workflowSteps: [
      `Loaded ${papers.length} saved papers`,
      "Created table structure",
      "Extraction unavailable — metadata shown",
    ],
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { papers?: SavedPaperInput[]; prompt?: string };
    const papers = (body.papers ?? []).filter((p) => p && typeof p.title === "string");
    const prompt = (body.prompt ?? "").trim();

    if (papers.length < 2) {
      return NextResponse.json({ error: "Select at least 2 papers to compare" }, { status: 400 });
    }
    if (papers.length > 12) {
      return NextResponse.json({ error: "Compare up to 12 papers at a time" }, { status: 400 });
    }
    const sessionUser = await maybeUser(req);

    /* persist query (best-effort) */
    try {
      const project = await getOrCreateUserProject(sessionUser);
      await db.searchQuery.create({
        data: { projectId: project.id, query: prompt || `Compare ${papers.length} saved papers`, tool: "compare-saved" },
      });
    } catch {
      /* best-effort */
    }

    const papersContext = papers
      .map(
        (p, i) =>
          `PAPER ${i + 1} (row order ${i + 1}):\n` +
          `- title: "${p.title}"\n` +
          `- authors: ${p.authors}\n` +
          `- year: ${p.year}\n` +
          `- journal: ${p.journal || "unknown"}\n` +
          `- source database: ${p.source}\n` +
          `- citations: ${p.citationCount}\n` +
          `- abstract: ${p.abstract ? p.abstract.replace(/\s+/g, " ").slice(0, 700) : "(no abstract available — use metadata only)"}`
      )
      .join("\n\n");

    const userMsg = `Build a comparison table for these ${papers.length} user-selected papers, in this exact order:${prompt ? `\n\nThe user's research intent: "${prompt}" — make sure every dimension it asks about becomes a column.` : ""}\n\n${papersContext}\n\nEvery paper above MUST be a row (use its exact title in "cells[].title"). Build the table now.`;

    const result = await chatJSON<AITable>(SYSTEM_PROMPT, userMsg, {
      maxTokens: 6000,
      userId: sessionUser?.id,
      action: "compare-papers-saved",
      detail: prompt || papers.map((p) => p.title.slice(0, 40)).join(" | ").slice(0, 200),
      preferredModel: sessionUser?.preferredModel,
    });

    const ai = result?.data;
    if (ai && Array.isArray(ai.columns) && ai.columns.length >= 2 && Array.isArray(ai.cells)) {
      const columns: CompareColumn[] = ai.columns.map((c, i) => ({
        id: `c${i}-${String(c.name ?? "col").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 20)}`,
        name: String(c.name ?? `Column ${i + 1}`),
        description: c.description ? String(c.description) : undefined,
      }));
      const colByName = new Map(columns.map((c) => [c.name.toLowerCase(), c.id]));

      /* map AI cell rows onto the user's papers by title similarity */
      const byTitle = new Map<string, Record<string, string>>();
      for (const r of ai.cells) {
        if (r?.title) byTitle.set(r.title.toLowerCase().trim(), r.cells ?? {});
      }
      const match = (paperTitle: string): Record<string, string> => {
        const direct = byTitle.get(paperTitle.toLowerCase().trim());
        if (direct) return direct;
        const key = paperTitle.toLowerCase().replace(/[^a-z0-9 ]/g, "").slice(0, 50);
        for (const [t, cells] of byTitle) {
          if (t.replace(/[^a-z0-9 ]/g, "").includes(key.slice(0, 40)) || key.includes(t.replace(/[^a-z0-9 ]/g, "").slice(0, 40))) {
            return cells;
          }
        }
        return {};
      };

      const rows: CompareRow[] = papers.map((p) => {
        const aiCells = match(p.title);
        const cells: Record<string, string> = {};
        for (const col of columns) {
          const v = aiCells[col.name] ?? aiCells[col.name.toLowerCase()] ?? Object.entries(aiCells).find(([k]) => k.toLowerCase() === col.name.toLowerCase())?.[1];
          cells[col.id] = v ? String(v).trim() : "Not reported";
        }
        return {
          paper: {
            title: p.title,
            authors: p.authors,
            year: p.year,
            citationCount: p.citationCount,
            journal: p.journal,
            source: p.source,
            abstract: p.abstract,
          },
          cells,
        };
      });

      const filled = rows.some((r) => Object.values(r.cells).some((v) => v && v !== "Not reported"));
      if (!filled) {
        return NextResponse.json({ table: fallbackTable(papers, prompt), source: "fallback" });
      }

      const table: CompareTableData = {
        prompt: prompt || `Compare ${papers.length} selected papers`,
        title: String(ai.title ?? `Selected Papers — Comparison (${papers.length})`),
        sourcesScreened: papers.length,
        columns,
        rows,
        summary: String(ai.summary ?? ""),
        citations: (ai.citations ?? []).map(String).slice(0, 8),
        workflowSteps: [
          `Loaded your ${papers.length} selected papers`,
          "Created table structure",
          "Extracted data from each paper",
          `Synthesized ${rows.length} results`,
        ],
        provider: result?.provider,
      };
      return NextResponse.json({ table, source: "ai" });
    }

    return NextResponse.json({ table: fallbackTable(papers, prompt), source: "fallback" });
  } catch (e) {
    const handoff = handoffResponse(e);
    if (handoff) return handoff;
    const msg = e instanceof Error ? e.message : "Comparison failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
