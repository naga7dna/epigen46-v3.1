/**
 * DOM-level highlight engine for the annotation workspace.
 *
 * The previous approach wrapped quote strings into the HTML source with
 * indexOf — it broke whenever a selection spanned paragraphs, crossed
 * inline tags, or contained entity-encoded characters (&amp;, ligatures).
 * These helpers instead work on the LIVE rendered DOM: build a
 * whitespace-normalized text index over the real text nodes, locate the
 * quote in it, and wrap/replace via real DOM Ranges. Cross-paragraph
 * selections produce one <mark> per paragraph (same data-ann-id), exactly
 * like desktop PDF annotators.
 */

type CharPos = { node: Text; offset: number };

export type TextIndex = { norm: string; map: CharPos[] };

/** text nodes inside these are never indexed (already marked / not content) */
const SKIP = "mark[data-ann-id], script, style, noscript";

/**
 * Build a whitespace-normalized view of all text under `root`, keeping a
 * per-character map back into the original text nodes. Adjacent text in
 * different block elements gets a synthetic space (matching how
 * selection.toString() renders paragraph breaks).
 */
export function buildTextIndex(root: Node): TextIndex {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const el = n.parentElement;
      if (!el || el.closest(SKIP)) return NodeFilter.FILTER_REJECT;
      return n.nodeValue && n.nodeValue.trim().length
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT;
    },
  });

  let norm = "";
  const map: CharPos[] = [];
  let pendingSpace = false;
  let prev: Text | null = null;
  let cur = walker.nextNode() as Text | null;

  while (cur) {
    if (prev && cur.parentElement && prev.parentElement) {
      /* different parents where neither contains the other → block-ish
         boundary (p → p) → the quote will have a space here */
      const a = prev.parentElement;
      const b = cur.parentElement;
      if (!a.contains(b) && !b.contains(a)) pendingSpace = true;
    }
    const text = cur.nodeValue ?? "";
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (/\s/.test(ch)) {
        pendingSpace = true;
      } else {
        if (pendingSpace && norm.length) {
          norm += " ";
          map.push({ node: cur, offset: i });
        }
        norm += ch;
        map.push({ node: cur, offset: i });
        pendingSpace = false;
      }
    }
    prev = cur;
    cur = walker.nextNode() as Text | null;
  }
  return { norm, map };
}

/** locate a (whitespace-normalized) quote in the index → range endpoints.
 *  Matching ladder (so highlights made in the PDF view survive in the
 *  editable doc and vice versa):
 *    1. exact
 *    2. case-insensitive
 *    3. head (first 48 chars) / tail (last 48 chars) prefix-suffix match —
 *       PDF text layers and converted docs hyphenate and space differently
 */
export function findQuoteInIndex(
  index: TextIndex,
  quote: string
): { start: CharPos; end: CharPos } | null {
  const q = quote.replace(/\s+/g, " ").trim();
  if (!q) return null;
  const normLower = index.norm.toLowerCase();
  let i = index.norm.indexOf(q);
  if (i === -1) i = normLower.indexOf(q.toLowerCase());
  if (i === -1) {
    const head = q.slice(0, 48);
    if (head.length > 12) i = normLower.indexOf(head.toLowerCase());
    if (i === -1) {
      const tail = q.slice(-48);
      if (tail.length > 12) i = normLower.indexOf(tail.toLowerCase());
    }
  }
  if (i === -1) return null;
  const start = index.map[i];
  /* the matched run may be shorter than the quote (head/tail match) —
     clamp to what's actually in the index */
  const endIdx = Math.min(i + q.length - 1, index.map.length - 1);
  const end = index.map[endIdx];
  if (!start || !end) return null;
  return { start, end };
}

/** wrap everything inside `range` in <mark data-ann-id> elements */
export function wrapRangeWithMark(range: Range, annId: string, cls: string): void {
  /* split boundary text nodes so range edges land on node boundaries */
  if (range.startContainer.nodeType === Node.TEXT_NODE && range.startOffset > 0) {
    const t = range.startContainer as Text;
    range.setStart(t.splitText(range.startOffset), 0);
  }
  if (range.endContainer.nodeType === Node.TEXT_NODE) {
    const t = range.endContainer as Text;
    if (range.endOffset < t.length) t.splitText(range.endOffset);
  }

  /* CRITICAL: a selection inside ONE text node makes the range's common
     ancestor that TEXT NODE itself — a TreeWalker rooted at a text node
     yields nothing (nextNode() only walks descendants), so the mark was
     never created and the highlight silently vanished. Walk from the
     parent element instead. */
  const ancestor =
    range.commonAncestorContainer.nodeType === Node.TEXT_NODE
      ? range.commonAncestorContainer.parentElement
      : range.commonAncestorContainer;
  if (!ancestor) return;

  const walker = document.createTreeWalker(ancestor, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (range.intersectsNode(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  /* the ancestor itself can be a text node only via the walker root —
     covered above; also include it when it intersects (single-node case) */
  if (ancestor.nodeType === Node.TEXT_NODE && range.intersectsNode(ancestor)) {
    nodes.push(ancestor as Text);
  }

  for (const t of nodes) {
    /* already inside THIS annotation's mark → skip (idempotent) */
    if (t.parentElement?.closest(`mark[data-ann-id="${annId}"]`)) continue;
    const mark = document.createElement("mark");
    mark.setAttribute("data-ann-id", annId);
    mark.className = cls;
    t.parentNode?.insertBefore(mark, t);
    mark.appendChild(t);
  }
}

function unwrap(mark: Element) {
  const parent = mark.parentNode;
  if (!parent) return;
  while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
  parent.removeChild(mark);
  if (parent instanceof HTMLElement) parent.normalize();
}

/**
 * Sync the live DOM with the annotation list:
 * 1. remove marks whose annotation no longer exists (deleted),
 * 2. add marks for annotations that have none (new / restored drafts).
 * `classOf` maps the annotation color to the mark's CSS class.
 * Returns how many new marks were applied.
 */
export function applyAnnotationMarks(
  root: HTMLElement,
  annotations: { id: string; quote: string; color: string; note?: string }[],
  classOf: (color: string) => string
): number {
  /* 1. stale marks → unwrap */
  const valid = new Set(annotations.map((a) => a.id));
  root.querySelectorAll("mark[data-ann-id]").forEach((m) => {
    const id = m.getAttribute("data-ann-id");
    if (!id || !valid.has(id)) unwrap(m);
  });
  /* keep the note indicator in sync for marks that already exist */
  annotations.forEach((a) => {
    root.querySelectorAll(`mark[data-ann-id="${a.id}"]`).forEach((m) => {
      m.setAttribute("data-has-note", a.note ? "1" : "0");
    });
  });

  /* 2. missing marks → locate + wrap */
  const pending = annotations.filter(
    (a) => a.quote && !root.querySelector(`mark[data-ann-id="${a.id}"]`)
  );
  if (!pending.length) return 0;
  const index = buildTextIndex(root);
  let applied = 0;
  for (const ann of pending) {
    const pos = findQuoteInIndex(index, ann.quote);
    if (!pos) continue;
    try {
      const range = document.createRange();
      range.setStart(pos.start.node, pos.start.offset);
      range.setEnd(pos.end.node, pos.end.offset + 1);
      wrapRangeWithMark(range, ann.id, classOf(ann.color));
      root.querySelectorAll(`mark[data-ann-id="${ann.id}"]`).forEach((m) => {
        m.setAttribute("data-has-note", ann.note ? "1" : "0");
        if (ann.note) m.setAttribute("title", `Your note: ${ann.note.slice(0, 160)}`);
      });
      applied++;
    } catch {
      /* malformed range → skip this annotation */
    }
  }
  return applied;
}

/** remove every annotation mark under `root` (used before serializing edits) */
export function removeAnnotationMarks(root: HTMLElement) {
  root.querySelectorAll("mark[data-ann-id]").forEach((m) => unwrap(m));
}

/** replace the first occurrence of `quote` with the given HTML fragment */
export function replaceQuoteWithHtml(root: HTMLElement, quote: string, html: string): boolean {
  const index = buildTextIndex(root);
  const pos = findQuoteInIndex(index, quote);
  if (!pos) return false;
  try {
    const range = document.createRange();
    range.setStart(pos.start.node, pos.start.offset);
    range.setEnd(pos.end.node, pos.end.offset + 1);
    range.deleteContents();
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    range.insertNode(tpl.content);
    return true;
  } catch {
    return false;
  }
}
