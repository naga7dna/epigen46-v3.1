(() => {
  /* the tour tooltip card is the fixed element containing the step title */
  const cards = [...document.querySelectorAll("div")].filter(
    (d) => getComputedStyle(d).position === "fixed" && d.querySelector("h2")
  );
  const card = cards.find((c) => c.querySelector("h2")?.textContent.includes("Welcome to epigen46")) || null;
  if (!card) return JSON.stringify({ cardOpen: false });
  const peacock = card.querySelector('img[src*="peacock"]');
  return JSON.stringify({
    stepTitle: card.querySelector("h2")?.textContent,
    peacockInCard: !!peacock,
    peacockSize: peacock ? [peacock.clientWidth, peacock.clientHeight] : null,
    bodyHasPip: card.innerText.includes("I'm Pip"),
    stepCounter: card.innerText.slice(0, 8),
  });
})()
