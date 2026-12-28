(async () => {
  /* 1. saved papers (Review tab content) */
  const pj = await (await fetch("/api/project")).json();
  const savedCount = Array.isArray(pj.papers) ? pj.papers.length : pj.paperCount ?? -1;

  /* 2. latest document */
  const dj = await (await fetch("/api/documents")).json();
  const docs = dj.documents || [];
  const doc = docs.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))[0];
  const c = doc.content || "";
  const compareSections = (c.match(/Comparison —/g) || []).length;
  const tableCount = (c.match(/<table/g) || []).length;
  const bars = (c.match(/height:14px/g) || []).length;
  const h2s = [...c.matchAll(/<h2>([^<]+)</g)].map((m) => m[1]).slice(0, 12);
  const cjk = (c.match(/[\u4e00-\u9fff]/g) || []).length;

  /* 3. agent view text */
  const t = document.body.innerText;
  const cjkUi = (t.match(/[\u4e00-\u9fff]/g) || []).length;
  return JSON.stringify({
    savedCount,
    docTitle: doc.title.slice(0, 60),
    docLen: c.length,
    compareSections,
    tableCount,
    bars,
    cjkInDoc: cjk,
    cjkInUi: cjkUi,
    agentDone: t.includes("Research complete"),
    stepsFinished: t.includes("steps finished"),
    h2s,
  });
})()
