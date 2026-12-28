(async () => {
  const r = await fetch("/api/write/draft", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic: "zzz test append sections",
      type: "literature",
      papers: [
        { title: "Paper A", year: 2020, citationCount: 10 },
        { title: "Paper B", year: 2021, citationCount: 30 },
        { title: "Paper C", year: 2021, citationCount: 20 },
      ],
      hypotheses: {
        hypotheses: [
          {
            statement: "Test hypothesis one",
            confidence: "moderate",
            rationale: "rationale text",
            validationStrategy: "prospective cohort",
          },
        ],
      },
      appendSections: [
        "<h2>Generated hypotheses</h2><h3>H1. Test hypothesis one</h3>",
        '<div style="margin:14px 0;"><p style="font-size:12.5px;font-weight:700;color:#374151;margin:0 0 6px 0;">Papers per year (3 gathered)</p><table style="border-collapse:collapse;width:100%;max-width:640px;"><tr><td style="padding:2px 8px 2px 0;font-size:12px;color:#374151;white-space:nowrap;">2020</td><td style="padding:2px 0;width:100%;"><div style="background:#E5E7EB;border-radius:4px;height:14px;width:100%;"><div style="background:#2563EB;border-radius:4px;height:14px;width:33%;"></div></div></td></tr></table></div>',
      ],
    }),
  });
  const j = await r.json();
  const c = j.html || "";
  return JSON.stringify({
    ok: r.ok,
    docId: j.documentId ? "saved" : null,
    hasAppend: c.includes("Generated hypotheses"),
    bars: (c.match(/height:14px/g) || []).length,
  });
})()
