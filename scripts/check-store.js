(() => {
  /* walk React fibers to find the zustand store state */
  const rootEl = document.getElementById("__next") || document.body.firstElementChild;
  if (!rootEl) return "no-root";
  const key = Object.keys(rootEl).find((k) => k.startsWith("__reactFiber$"));
  if (!key) return "no-fiber";
  let found = null;
  const seen = new Set();
  const walk = (f, depth) => {
    if (found || depth > 60 || !f || seen.has(f)) return;
    seen.add(f);
    let s = f.memoizedState;
    while (s) {
      const st = s.queue?.lastRenderedState ?? s.memoizedState;
      if (st && typeof st === "object" && "agentChat" in st) {
        found = st;
        return;
      }
      s = s.next;
    }
    let child = f.child;
    while (child && !found) {
      walk(child, depth + 1);
      child = child.sibling;
    }
  };
  walk(rootEl[key], 0);
  if (!found) return "store-not-found";
  const chat = found.agentChat || [];
  return JSON.stringify({
    chatLen: chat.length,
    lastAnswerLen: (chat[chat.length - 1]?.answer || "").length,
    lastPapers: chat[chat.length - 1]?.papers?.length ?? null,
    dataset: found.agentDataset?.name ?? null,
  });
})()
