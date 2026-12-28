/* Browser-side doc verifier: fetch latest agent doc, report structure.
 * Run via: agent-browser eval "$(cat scripts/check-doc.js)" */
(async () => {
  const d = await fetch("/api/documents");
  const dj = await d.json();
  const docs = dj.documents || [];
  const doc = docs
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
    .find((x) => /research gaps and hypotheses for epigenetic/i.test(x.title));
  if (!doc) return JSON.stringify({ found: false, n: docs.length, titles: docs.slice(0, 5).map((x) => x.title.slice(0, 40)) });
  const c = doc.content || "";
  const bars = (c.match(/height:14px/g) || []).length;
  const tierHits = (c.match(/Evidence tier:/g) || []).length;
  const chartTitles = [...c.matchAll(/margin:0 0 6px 0;">([^<]+)</g)].map((m) => m[1]);
  return JSON.stringify({
    found: true,
    title: doc.title.slice(0, 60),
    len: c.length,
    gapSection: c.includes("Research gaps identified"),
    hypSection: c.includes("Generated hypotheses"),
    tierHits,
    bars,
    chartTitles,
  });
})()
