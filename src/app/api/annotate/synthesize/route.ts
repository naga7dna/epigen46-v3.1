import { NextRequest, NextResponse } from "next/server";
import { chatAI, handoffResponse } from "@/lib/ai";
import { maybeUser, getOrCreateUserProject } from "@/lib/auth";
import { db } from "@/lib/db";

export const maxDuration = 90;

/**
 * POST /api/annotate/synthesize — "Send to Write" (Req 4 v2): the AI drafts
 * a synthesis of the user's annotations on one paper, returned as an HTML
 * block ready to append into their Write document.
 */

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      title?: string;
      annotations?: { quote?: string; note?: string; aiInsight?: string }[];
    };
    const title = (body.title ?? "").trim();
    const annotations = (body.annotations ?? []).filter((a) => (a.quote ?? "") !== "" || (a.note ?? "") !== "");

    if (!title || annotations.length === 0) {
      return NextResponse.json({ error: "title and annotations required" }, { status: 400 });
    }
    const user = await maybeUser(req);

    const system = `You are a research-writing assistant. The user annotated a paper while reading and now wants those notes in their manuscript. Turn the annotations into ONE clean HTML block that can be pasted into a document.

Rules:
- Return ONLY the HTML. No markdown fences, no commentary.
- Structure: an <h3> heading "Notes on <paper title>" (use the exact title), one short intro <p> (2-3 sentences summarizing what the reader took from the paper), then a <ul> with one <li> per annotation: the quote in <em>tags</em> followed by the user's note, optionally folding in the AI context.
- End with a <p><strong>AI synthesis:</strong> …</p> paragraph (3-5 sentences) that ties the annotations into a mini literature-review paragraph in academic style.
- Plain HTML tags only: h3, p, ul, li, em, strong. No classes, no styles.
- Keep the user's own words in the li items; polish grammar lightly, never change the meaning or numbers.`;

    const annList = annotations
      .map(
        (a, i) =>
          `${i + 1}. quote: "${(a.quote ?? "").slice(0, 300)}"` +
          (a.note ? `\n   note: ${a.note.slice(0, 300)}` : "") +
          (a.aiInsight ? `\n   ai context: ${a.aiInsight.slice(0, 200)}` : "")
      )
      .join("\n");

    const result = await chatAI(
      [
        { role: "system", content: system },
        { role: "user", content: `Paper: ${title}\n\nAnnotations:\n${annList}` },
      ],
      {
        maxTokens: 1600,
        userId: user?.id,
        action: "annotate-synthesize",
        detail: `${title.slice(0, 60)} (${annotations.length} notes)`,
        preferredModel: user?.preferredModel,
      }
    );

    /* best-effort activity log entry for the annotation session */
    try {
      const project = await getOrCreateUserProject(user);
      await db.searchQuery.create({
        data: {
          projectId: project.id,
          query: `ANNOTATE — ${title}: ${annotations.length} notes sent to Write`,
          tool: "annotate",
        },
      });
    } catch {
      /* best-effort */
    }

    let block: string | null = null;
    if (result?.text) {
      let html = result.text.trim();
      /* strip accidental markdown fences */
      html = html.replace(/^```(?:html)?\s*/i, "").replace(/\s*```$/, "").trim();
      if (/<h3|<p|<ul/i.test(html)) block = html;
    }

    if (!block) {
      /* deterministic fallback so "Send to Write" always works */
      const items = annotations
        .map(
          (a) =>
            `<li><em>“${esc((a.quote ?? "General note").slice(0, 300))}”</em> — ${esc(a.note ?? "")}</li>`
        )
        .join("");
      block = `<h3>Notes on “${esc(title)}”</h3><ul>${items}</ul>`;
    }

    return NextResponse.json({ block });
  } catch (e) {
    const handoff = handoffResponse(e);
    if (handoff) return handoff;
    return NextResponse.json({ error: "Synthesis failed" }, { status: 500 });
  }
}
