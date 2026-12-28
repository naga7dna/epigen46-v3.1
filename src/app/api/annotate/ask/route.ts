import { NextRequest, NextResponse } from "next/server";
import { chatAI, handoffResponse } from "@/lib/ai";
import { maybeUser } from "@/lib/auth";

export const maxDuration = 60;

/**
 * POST /api/annotate/ask — the annotation workspace's AI assistant
 * (Req 3 v2). The user selects text in the full paper and asks a question
 * (or picks a quick action: explain, summarize, critique, methods…).
 * The paper's text is provided as context so answers are grounded.
 */

type ChatTurn = { role: "user" | "assistant"; content: string };

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      title?: string;
      paperText?: string;
      selection?: string;
      question?: string;
      history?: ChatTurn[];
      highlights?: string[];
    };
    const title = (body.title ?? "").trim() || "this paper";
    const selection = (body.selection ?? "").trim();
    const question = (body.question ?? "").trim();
    const paperText = (body.paperText ?? "").trim();
    const highlights = (body.highlights ?? []).filter(Boolean).slice(0, 12);

    if (!question) return NextResponse.json({ error: "question required" }, { status: 400 });
    const user = await maybeUser(req);

    const system = `You are a research reading assistant embedded next to an academic paper the user is annotating. Answer questions about the paper — grounded ONLY in the paper text, the user's selection and their highlights/notes.

Rules:
- Be concise: usually 3-6 sentences, plain English. Use short paragraphs or a compact list when comparing things.
- Quote exact figures/claims from the paper when relevant (with "the paper reports…" phrasing).
- If the answer is not in the provided text, say so plainly and suggest what to check — never invent results.
- If asked to critique, point at concrete weaknesses (sample size, controls, statistics, generalizability).
- No markdown headers; bold key terms with **term** sparingly at most.`;

    /* context window: prioritize selection, then recent paper text, then highlights */
    const parts: string[] = [`Paper: ${title}`];
    if (selection) parts.push(`User's selected passage:\n"${selection.slice(0, 1500)}"`);
    if (highlights.length) {
      parts.push(`User's highlights so far:\n${highlights.map((h) => `- ${h.slice(0, 200)}`).join("\n")}`);
    }
    if (paperText) {
      const window = selection && paperText.includes(selection)
        ? paperText.slice(Math.max(0, paperText.indexOf(selection) - 3000), paperText.indexOf(selection) + 4500)
        : paperText.slice(0, 9000);
      parts.push(`Excerpt of the paper:\n${window}`);
    }

    const history = (body.history ?? []).slice(-4);
    const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
      { role: "system", content: system },
      ...history,
      { role: "user", content: `${parts.join("\n\n")}\n\nQuestion: ${question}` },
    ];

    const result = await chatAI(messages, {
      maxTokens: 700,
      userId: user?.id,
      action: "annotate-ask",
      detail: `${title.slice(0, 50)} | ${question.slice(0, 50)}`,
      preferredModel: user?.preferredModel,
    });

    if (result?.text) return NextResponse.json({ answer: result.text.trim() });
    return NextResponse.json({ error: "AI unavailable" }, { status: 503 });
  } catch (e) {
    const handoff = handoffResponse(e);
    if (handoff) return handoff;
    return NextResponse.json({ error: "Ask failed" }, { status: 500 });
  }
}
