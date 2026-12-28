(async () => {
  const d = await fetch("/api/documents");
  const dj = await d.json();
  const docs = dj.documents || [];
  const doc = docs.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))[0];
  const c = doc.content || "";
  const h2s = [...c.matchAll(/<h2>([^<]+)</g)].map((m) => m[1]);
  const h3s = [...c.matchAll(/<h3>([^<]+)</g)].map((m) => m[1]).slice(0, 8);
  const olCount = (c.match(/<ol>/g) || []).length;
  const liCount = (c.match(/<li>/g) || []).length;
  const years = [...c.matchAll(/\((19|20)\d{2}\)/g)].length;
  return JSON.stringify({ title: doc.title.slice(0, 40), h2s, h3s, olCount, liCount, years });
})()
