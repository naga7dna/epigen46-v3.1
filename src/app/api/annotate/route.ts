import { NextRequest, NextResponse } from "next/server";
import { chatAI, handoffResponse } from "@/lib/ai";
import { maybeUser } from "@/lib/auth";

export const maxDuration = 60;

/**
 * POST /api/annotate — enrich one annotation with AI context (Req 4 v2).
 * Given the paper title, some surrounding text, the highlighted quote and
 * the user's note, the AI explains what the quote means for the research.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      title?: string;
      context?: string;
      quote?: string;
      note?: string;
    };
    const title = (body.title ?? "").trim();
    const quote = (body.quote ?? "").trim();
    const note = (body.note ?? "").trim();
    const context = (body.context ?? "").trim();

    if (!quote && !note) {
      return NextResponse.json({ error: "quote or note required" }, { status: 400 });
    }
    const user = await maybeUser(req);

    const system = `You are a research reading assistant embedded in a paper-annotation tool. The user highlighted a passage from an academic paper and wrote their own note about it. Your job: add ONE short paragraph of context that makes the note more useful later.

Rules:
- 2-4 sentences, under 80 words, plain English.
- Explain WHY the quote matters: how it connects to the user's note, what the underlying method/claim is, or what to double-check.
- If the quote reports numbers, restate the key figure precisely.
- Never invent facts that are not in the quote, the note or the context. If something is unknown, say what to verify instead of guessing.
- No headings, no bullet points, no markdown — just the paragraph.`;

    const userMsg = [
      `Paper: ${title || "(untitled)"}`,
      context ? `Excerpt from the paper:\n${context.slice(0, 1200)}` : "",
      quote ? `Highlighted quote: "${quote}"` : "",
      note ? `User's note: ${note}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const result = await chatAI(
      [
        { role: "system", content: system },
        { role: "user", content: userMsg },
      ],
      {
        maxTokens: 300,
        userId: user?.id,
        action: "annotate-enrich",
        detail: `${title.slice(0, 60)} | ${quote.slice(0, 60)}`,
        preferredModel: user?.preferredModel,
      }
    );

    if (result?.text) {
      return NextResponse.json({ insight: result.text.trim() });
    }
    return NextResponse.json({ error: "AI unavailable" }, { status: 503 });
  } catch (e) {
    const handoff = handoffResponse(e);
    if (handoff) return handoff;
    return NextResponse.json({ error: "Annotation failed" }, { status: 500 });
  }
}
