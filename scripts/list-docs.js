(async () => {
  const d = await fetch("/api/documents");
  const dj = await d.json();
  const docs = dj.documents || [];
  return JSON.stringify(
    docs.slice(0, 6).map((x) => ({
      title: x.title.slice(0, 50),
      updated: (x.updatedAt || x.createdAt || "").slice(0, 19),
      len: (x.content || "").length,
      bars: ((x.content || "").match(/height:14px/g) || []).length,
      gap: (x.content || "").includes("Research gaps identified"),
    }))
  );
})()
