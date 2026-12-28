(async () => {
  const d = await fetch("/api/documents");
  const dj = await d.json();
  const docs = dj.documents || [];
  const doc = docs.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))[0];
  const c = doc.content || "";
  return JSON.stringify({
    h2s: [...c.matchAll(/<h2>([^<]+)</g)].map((m) => m[1]),
    chartTitles: [...c.matchAll(/font-weight:700;color:#374151;margin:0 0 6px 0;">([^<]+)</g)].map((m) => m[1]),
    barRows: (c.match(/height:14px/g) || []).length,
    tierHits: (c.match(/Evidence tier:/g) || []).length,
    hypStatements: (c.match(/<h3>H\d+\./g) || []).length,
  });
})()
