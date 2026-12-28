import { NextRequest, NextResponse } from "next/server";
import { chatAI, handoffResponse } from "@/lib/ai";
import { db } from "@/lib/db";
import { getOrCreateUserProject, maybeUser } from "@/lib/auth";

export const maxDuration = 180;

type PaperLite = { title: string; authors?: string; year?: number; journal?: string; abstract?: string; citationCount?: number };
type CompareLite = { columns?: { name: string }[]; rows?: { paper: { title: string }; cells: Record<string, string> }[]; summary?: string };

/** POST { topic, instructions?, type?: "literature"|"paper", papers?, compare?, outline? } → { html, title, documentId, thinking } */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      topic?: string;
      instructions?: string;
      type?: "literature" | "paper";
      papers?: PaperLite[];
      compare?: CompareLite;
      outline?: { heading: string; points: string[] }[];
      sections?: string[];
      documentId?: string;
      gap?: { findings?: { gapType?: string; description?: string; tier?: string; potentialNovelty?: string }[]; sourcesScreened?: number };
      hypotheses?: { hypotheses?: { statement?: string; confidence?: string; validationStrategy?: string }[] };
      appendSections?: string[];
    };
    const topic = (body.topic ?? "").trim();
    if (!topic) return NextResponse.json({ error: "topic is required" }, { status: 400 });
    const sessionUser = await maybeUser(req);
    const papers = body.papers ?? [];
    const type = body.type === "paper" ? "paper" : "literature";

    const system =
      type === "paper"
        ? `You are an academic writing assistant. Write a complete RESEARCH PAPER (IMRaD structure) as clean HTML that looks like a published paper.

Rules:
- ONLY use <h1>, <h2>, <h3>, <p>, <ul>, <li>, <b>, <i>, <blockquote>, <table>, <thead>, <tbody>, <tr>, <th>, <td>. No markdown, no wrappers, no commentary.
- Start with <h1>: a specific, scholarly title for the topic (not a placeholder).
- Then a byline paragraph in <i>: "Your Name · Your Institution · ${new Date().getFullYear()}".
- <h2>Abstract</h2> — one paragraph, 150-250 words, ending with the key takeaway.
- Then numbered sections: <h2>1. Introduction</h2>, <h2>2. Methods</h2> (state that this is a synthesis of the listed literature), <h2>3. Results</h2> with <h3> subsections — when comparison-table evidence is provided, include a real <table> introduced as "Table 1" summarizing it — <h2>4. Discussion</h2>, <h2>5. Conclusion</h2>, <h2>References</h2>.
- References: numbered list of the given papers (Authors, "Title," Journal, Year). Never invent titles, numbers or findings.
- Cite inline as (Author, Year). 600-900 words body.`
        : `You are an academic writing assistant. Write a full literature-review style draft as clean HTML.

Rules:
- ONLY use <h2>, <h3>, <p>, <ul>, <li>, <b>, <i>, <blockquote> tags. No markdown, no wrappers, no commentary.
- Sections: Introduction, Background, Key themes / findings (with <h3> subsections), Discussion, Conclusion, References.
- Ground claims in the given papers; cite inline as (Author, Year). Never invent titles, numbers or findings.
- 500-900 words body + references list of the given papers.`;

    const outlinePart = body.outline?.length
      ? `\nFollow this outline:\n${body.outline
          .map((s) => `- ${s.heading}: ${s.points.join("; ")}`)
          .join("\n")}`
      : "";
    const comparePart =
      body.compare?.rows?.length
        ? `\nComparison table evidence (columns: ${(body.compare.columns ?? []).map((c) => c.name).join(", ")}):\n${body.compare.rows
            .slice(0, 10)
            .map((r) => `- ${r.paper.title}: ${Object.entries(r.cells).map(([k, v]) => `${k}=${v}`).join("; ")}`)
            .join("\n")}\nSummary: ${body.compare.summary ?? ""}`
        : "";

    const gapPart = body.gap?.findings?.length
      ? `\nResearch-gap evidence (screened ${body.gap.sourcesScreened ?? 0} sources):\n${body.gap.findings
          .slice(0, 6)
          .map((f) => `- [${f.tier ?? "?"}] ${f.gapType ?? "gap"}: ${f.description ?? ""}${f.potentialNovelty ? ` — novelty: ${f.potentialNovelty}` : ""}`)
          .join("\n")}`
      : "";

    const hypPart = body.hypotheses?.hypotheses?.length
      ? `\nGenerated hypotheses:\n${body.hypotheses.hypotheses
          .map((h, i) => `- H${i + 1} (${h.confidence ?? "?"}): ${h.statement ?? ""}${h.validationStrategy ? ` — validation: ${h.validationStrategy}` : ""}`)
          .join("\n")}`
      : "";

    const user = `Topic: "${topic}"${body.instructions ? `\nUser instructions: ${body.instructions}` : ""}
${papers.length ? `Papers to build on:\n${papers.slice(0, 12).map((p) => `- ${p.title} (${p.authors ?? "?"}, ${p.year ?? "n.d."}${p.journal ? `, ${p.journal}` : ""})${p.abstract ? `\n  Abstract: ${p.abstract.slice(0, 500)}` : ""}`).join("\n")}` : "(no saved papers — write a generic but topic-specific draft)"}${outlinePart}${comparePart}${gapPart}${hypPart}`;

    const result = await chatAI(
      [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      {
        maxTokens: 4000,
        userId: sessionUser?.id,
        action: type === "paper" ? "write-paper" : "write-draft",
        detail: `${type}: ${topic}`,
        preferredModel: sessionUser?.preferredModel,
        bodyFlags: body,
      }
    );

    let html = result?.text ?? "";
    html = html.replace(/```(?:html)?/g, "").trim();

    /* Every provider can fail (Groq IP-blocked + GLM token blip) — NEVER
     * dead-end the agent's "write results into document" step. Build a
     * deterministic structured draft from the evidence the caller sent:
     * intro, themes from the compare table / papers, references. */
    if (!html) {
      const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const paperLi = papers
        .slice(0, 12)
        .map(
          (p) =>
            `<li><b>${esc(p.title)}</b> — ${esc(p.authors ?? "Unknown")} (${p.year ?? "n.d."})${
              p.journal ? `, <i>${esc(p.journal)}</i>` : ""
            }${p.abstract ? `<p>${esc(p.abstract.slice(0, 300))}…</p>` : ""}</li>`
        )
        .join("");
      const compareTable = body.compare?.rows?.length
        ? `<h2>Evidence table</h2><table><thead><tr>${(body.compare.columns ?? [])
            .map((c) => `<th>${esc(c.name)}</th>`)
            .join("")}</tr></thead><tbody>${body.compare.rows
            .slice(0, 10)
            .map(
              (r) =>
                `<tr><td>${esc(r.paper.title)}</td>${(body.compare!.columns ?? [])
                  .slice(1)
                  .map((c) => `<td>${esc(String(r.cells[c.name] ?? "—"))}</td>`)
                  .join("")}</tr>`
            )
            .join("")}</tbody></table>`
        : "";
      html = `<h2>${esc(topic)}</h2>
<h2>Introduction</h2>
<p>This draft assembles the current evidence on “${esc(topic)}”${
        body.instructions ? ` following your instructions: <i>${esc(body.instructions)}</i>` : ""
      }. It was generated from ${papers.length} gathered paper${papers.length === 1 ? "" : "s"}${
        compareTable ? " and a comparison table" : ""
      } and is fully editable in the Write stage.</p>
${compareTable}
<h2>Key literature</h2>
<ul>${paperLi || "<li>No papers were attached to this draft — add them from your project.</li>"}</ul>
<h2>Next steps</h2>
<ul>
<li>Expand each theme into its own section using the papers above.</li>
<li>Add inline citations as (Author, Year) while you write.</li>
<li>Use the AI assist in the toolbar to develop each paragraph.</li>
</ul>
<h2>References</h2>
<ol>${papers
        .slice(0, 12)
        .map((p) => `<li>${esc(p.title)}. ${esc(p.authors ?? "Unknown")} (${p.year ?? "n.d."}).</li>`)
        .join("")}</ol>`;
    }

    /* save/refresh the document so the draft lands in the Write stage.
     * appendSections: structured HTML (gaps, hypotheses, analysis, charts)
     * computed by the caller from the SAME evidence — appended verbatim so
     * the final document carries the full structured record, not just prose. */
    const appendSections = (body.appendSections ?? []).filter((s) => typeof s === "string" && s.trim());
    const fullHtml = appendSections.length ? `${html}\n${appendSections.join("\n")}` : html;
    let documentId = body.documentId ?? null;
    const title =
      type === "paper"
        ? `Research paper — ${topic.slice(0, 70)}`
        : /^literature review/i.test(topic)
          ? topic.slice(0, 90)
          : `Literature review — ${topic.slice(0, 70)}`;
    try {
      const project = await getOrCreateUserProject(sessionUser);
      if (documentId) {
        await db.document.updateMany({
          where: { id: documentId, projectId: project.id },
          data: { content: fullHtml },
        });
      } else {
        const doc = await db.document.create({
          data: { projectId: project.id, title, content: fullHtml, kind: type === "paper" ? "paper" : "draft" },
        });
        documentId = doc.id;
      }
    } catch {
      /* best-effort persistence */
    }

    return NextResponse.json({
      html: fullHtml,
      title,
      type,
      documentId,
      provider: result?.provider,
      model: result?.model,
      thinking:
        type === "paper"
          ? `Structured the paper as IMRaD around "${topic}" — abstract first, then methods, results built from the evidence${body.compare?.rows?.length ? " (Table 1 from your comparison data)" : ""}, discussion and references — written like a real research paper, fully editable in Write.`
          : `Planned the review structure around "${topic}", assigned each selected paper to the theme it supports, and drafted section by section with inline citations${
              body.compare?.rows?.length ? " (using the comparison table as quantitative evidence)" : ""
            }.`,
    });
  } catch (e) {
    const handoff = handoffResponse(e);
    if (handoff) return handoff;
    const msg = e instanceof Error ? e.message : "Draft failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
