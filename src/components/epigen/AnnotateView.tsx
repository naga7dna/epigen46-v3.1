"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowDownToLine,
  BookOpenCheck,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileEdit,
  FileText,
  Focus,
  Highlighter,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  NotebookPen,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  StickyNote,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEpigenStore } from "@/lib/store";
import { apiPost } from "@/lib/client-ai";
import type { Paper } from "@/lib/types";
import { pdfToEditableHtml } from "@/lib/pdf-to-doc";
import { applyAnnotationMarks, replaceQuoteWithHtml, removeAnnotationMarks } from "@/lib/dom-highlight";
import { HL_COLORS, HL_COLOR_KEYS, hlStyle, type HighlightColor } from "@/lib/annotation-colors";
import { SourceBadge } from "./PaperList";
import { PublicationLogo, pubKeyFromSource } from "./PublicationLogos";
import { LensIcon } from "./LensThrobber";
import PdfReader from "./PdfReader";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/**
 * AnnotateView (Req 3 v2) — the paper annotation WORKSPACE.
 * - Open a saved paper and LOAD ITS FULL TEXT (server-side PDF extraction),
 *   or upload a PDF you own.
 * - Select any text → floating toolbar: highlight (4 colors), attach a
 *   note, ask the AI about the selection, or copy it.
 * - AI assistant chat on the right, grounded in the paper + your highlights.
 * - Edit mode: make the text editable to copy-paste and rework passages.
 * - "Send to Write" turns everything into a structured block (with AI
 *   synthesis) in the Write stage.
 */

type Annotation = {
  id: string;
  quote: string;
  note: string;
  aiInsight?: string;
  color: HighlightColor;
};

type UploadDoc = {
  id: string;
  name: string;
  text: string;
  words: number;
  /** raw PDF bytes when the upload was a PDF — rendered as the real document */
  bytes?: Uint8Array;
};

type ChatMsg = { role: "user" | "assistant"; content: string };

export default function AnnotateView() {
  const savedPapers = useEpigenStore((s) => s.savedPapers);
  const annotatorSeed = useEpigenStore((s) => s.annotatorSeed);
  const closeAnnotator = useEpigenStore((s) => s.closeAnnotator);
  const setView = useEpigenStore((s) => s.setView);
  const setWriteSeed = useEpigenStore((s) => s.setWriteSeed);
  const annotateSession = useEpigenStore((s) => s.annotateSession);
  const setAnnotateSession = useEpigenStore((s) => s.setAnnotateSession);
  const updateAnnotateDoc = useEpigenStore((s) => s.updateAnnotateDoc);

  /* which source is open */
  const [activePaper, setActivePaper] = useState<Paper | null>(null);
  const [upload, setUpload] = useState<UploadDoc | null>(null);
  const [uploading, setUploading] = useState(false);
  const [picking, setPicking] = useState(false);

  /* extracted text — used ONLY for the AI chat context, not for rendering */
  const [paperText, setPaperText] = useState<string | null>(null);

  /* annotations (persisted per source via store drafts) */
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [color, setColor] = useState<HighlightColor>("yellow");
  const [newNote, setNewNote] = useState("");
  const [noteFor, setNoteFor] = useState<string | null>(null); /* pending quote for the note box */
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  /* selection toolbar */
  const [selection, setSelection] = useState<{ text: string; x: number; y: number } | null>(null);

  /* edit mode */
  const [editing, setEditing] = useState(false);

  /* view mode for PDF-backed sources: converted editable doc (default) or
     the rendered original PDF (with fullscreen) */
  const [readMode, setReadMode] = useState<"doc" | "pdf">("doc");
  /* unified annotation FULLSCREEN (works for both doc and pdf modes) */
  const [annotationFullscreen, setAnnotationFullscreen] = useState(false);

  /* converted editable document (PDF → docx → HTML, figures kept) */
  const [docHtml, setDocHtml] = useState<string | null>(null);
  /* the user's EDITED version of the converted doc (mutated by the
     contentEditable div; kept separate so React never wipes their edits) */
  const [docEditedHtml, setDocEditedHtml] = useState<string | null>(null);
  /* bump to force a conversion retry (EPMC/PDF sources can be flaky) */
  const [convertAttempt, setConvertAttempt] = useState(0);
  const [docMeta, setDocMeta] = useState<{ figures: number; tables: number; words: number } | null>(null);
  const [docBusy, setDocBusy] = useState(false);
  const [docFailed, setDocFailed] = useState(false);
  const [docxDownload, setDocxDownload] = useState<string | null>(null); /* base64 .docx */
  /* which pipeline produced the doc ("server" pdf2docx | "client" pdf.js) */
  const [docPipeline, setDocPipeline] = useState<"server" | "client" | null>(null);
  /* live snapshot of the contentEditable html while the user types (marks
     stripped); committed to docEditedHtml on blur / exit-edit */
  const docEditSnapshot = useRef<string | null>(null);

  /* workspace layout: the floating rail (right edge) replaces the old side
     panel. focusMode (present) hides EVERYTHING for pure reading. */
  const [drawer, setDrawer] = useState<"notes" | "ai" | null>(null);
  const [focusMode, setFocusMode] = useState(false);
  /* show/hide the highlight overlay (both doc marks and PDF rects) */
  const [highlightsVisible, setHighlightsVisible] = useState(true);
  /* color picker popover on the rail */
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  /* right-click context menu on a highlight mark */
  const [ctxMenu, setCtxMenu] = useState<{ annId: string; x: number; y: number } | null>(null);
  /* jump-to-quote request for the PDF reader (nonce drives the effect) */
  const [jumpRequest, setJumpRequest] = useState<{ annId: string; quote: string; nonce: number } | null>(null);

  /* inline AI panel anchored to a selection (null = hidden) */
  const [aiPanel, setAiPanel] = useState<{ quote: string; x: number; y: number } | null>(null);
  const [aiPanelInput, setAiPanelInput] = useState("");

  /* editing an EXISTING annotation (opened by clicking its mark in the doc) */
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [noteAnchor, setNoteAnchor] = useState<{ x: number; y: number } | null>(null);

  /* annotation list tools: search + color filter + export */
  const [annSearch, setAnnSearch] = useState("");
  const [annFilter, setAnnFilter] = useState<HighlightColor | "all">("all");

  /* per-heading AI summaries: heading id → { summary, busy } */
  const [sectionSummaries, setSectionSummaries] = useState<Record<string, { text: string; busy?: boolean }>>({});

  /* AI develop-selection panel: transform the selection with AI and insert
     the result back into the editable document */
  const [aiTransform, setAiTransform] = useState<{
    quote: string;
    kind: "expand" | "simplify" | "rewrite" | "critique";
    busy?: boolean;
  } | null>(null);
  /* the finished AI transform awaiting review/insert (shown in the panel) */
  const [transformResult, setTransformResult] = useState<{
    kind: "expand" | "simplify" | "rewrite" | "critique";
    quote: string;
    text: string;
  } | null>(null);

  /* filtered annotation list (search + color filter) */
  const visibleAnnotations = useMemo(
    () =>
      annotations.filter((a) => {
        if (annFilter !== "all" && a.color !== annFilter) return false;
        if (!annSearch.trim()) return true;
        const q = annSearch.trim().toLowerCase();
        return a.quote.toLowerCase().includes(q) || a.note.toLowerCase().includes(q);
      }),
    [annotations, annSearch, annFilter]
  );

  /* export annotations as markdown */
  function exportAnnotationsMarkdown() {
    if (!activeTitle) return;
    const lines = [
      `# Annotations — ${activeTitle}`,
      "",
      ...annotations.map((a) => {
        const label = hlStyle(a.color).label;
        return [
          `## [${label}] “${a.quote.length > 220 ? a.quote.slice(0, 220) + "…" : a.quote}”`,
          a.note ? `\n**Note:** ${a.note}` : "",
          a.aiInsight ? `\n**AI context:** ${a.aiInsight}` : "",
        ]
          .filter(Boolean)
          .join("\n");
      }),
    ].join("\n\n");
    const blob = new Blob([lines], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `annotations-${activeTitle.replace(/[^\w\s-]/g, "").slice(0, 50).trim().replace(/\s+/g, "-") || "paper"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /* save edits to an existing annotation */
  function saveAnnotationEdit() {
    const quote = noteFor;
    if (!quote) return;
    if (editingAnnId) {
      setAnnotations((list) =>
        list.map((a) => (a.id === editingAnnId ? { ...a, note: newNote.trim(), color } : a))
      );
      /* notes sync on edit too (best-effort) */
      const ann = annotations.find((a) => a.id === editingAnnId);
      if (ann && newNote.trim()) void syncAnnotationToNotes({ ...ann, note: newNote.trim(), color });
    } else if (selection) {
      const ann: Annotation = { id: `an-${Date.now()}`, quote, note: newNote.trim(), color };
      setAnnotations((a) => [...a, ann]);
      void syncAnnotationToNotes(ann);
    }
    setNoteFor(null);
    setNewNote("");
    setEditingAnnId(null);
    setNoteAnchor(null);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  }

  function deleteAnnotationEdit() {
    if (editingAnnId) {
      setAnnotations((list) => list.filter((a) => a.id !== editingAnnId));
    }
    setNoteFor(null);
    setNewNote("");
    setEditingAnnId(null);
    setNoteAnchor(null);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  }

  /* jump-to-quote: scroll an annotation's mark into view. React replaces
     the doc's innerHTML whenever annotations change identity (the marks
     memo recomputes), so the flash class must be applied AFTER the
     re-render settles — hence the double-rAF + timeout chain. In PDF mode
     the request is routed to the PdfReader (which finds the right page). */
  const [jumpAnnId, setJumpAnnId] = useState<string | null>(null);
  const jumpNonce = useRef(0);
  function jumpToAnnotation(id: string) {
    const ann = annotations.find((a) => a.id === id);
    if (!ann) return;
    if (readMode === "pdf" && pdfRenderSrc) {
      jumpNonce.current += 1;
      setJumpRequest({ annId: id, quote: ann.quote, nonce: jumpNonce.current });
    } else {
      setJumpAnnId(id);
    }
  }
  useEffect(() => {
    if (!jumpAnnId) return;
    const id = jumpAnnId;
    setJumpAnnId(null);
    /* wait for the re-render (this effect runs before it) to paint */
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(() => {
          const el = document.querySelector(`mark[data-ann-id="${id}"]`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.classList.add("ann-flash");
            setTimeout(() => el.classList.remove("ann-flash"), 1600);
          }
        }, 50);
      });
    });
  }, [jumpAnnId]);

  /* AI chat */
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const fileRef = useRef<HTMLInputElement>(null);

  const activeTitle = activePaper?.title ?? upload?.name ?? null;
  /* text for AI context: edited doc → converted doc → extracted PDF text → abstract → uploaded text */
  const activeBody = docEditedHtml ?? docHtml
    ? (docEditedHtml ?? docHtml)!.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
    : paperText ?? activePaper?.abstract ?? upload?.text ?? "";

  /* the PDF render source: uploaded bytes, or the proxied OA pdf */
  const pdfRenderSrc: { url: string } | { data: Uint8Array } | null = useMemo(() => {
    if (upload?.bytes) return { data: upload.bytes };
    if (activePaper?.pdfUrl) return { url: `/api/papers/pdf?url=${encodeURIComponent(activePaper.pdfUrl)}` };
    return null;
  }, [upload?.id, upload?.bytes, activePaper?.id, activePaper?.pdfUrl]);
  const isOpenAccess = activePaper?.openAccess ?? false;
  const pdfLink = activePaper?.pdfUrl ?? (activePaper?.url && /\.pdf($|\?)/i.test(activePaper.url) ? activePaper.url : null);
  const sourceKey = activePaper?.id ?? upload?.id ?? null;

  /* ------------------------- store drafts persistence --------------------- */

  useEffect(() => {
    if (annotatorSeed?.paperId) {
      /* match by id first, then by title — the details modal passes the
         search-list id, which differs from the saved-project id */
      const p =
        savedPapers.find((x) => x.id === annotatorSeed.paperId) ??
        savedPapers.find((x) => x.title === annotatorSeed.paperTitle);
      if (p) {
        setActivePaper(p);
        setUpload(null);
      }
      closeAnnotator();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annotatorSeed]);

  useEffect(() => {
    if (!sourceKey) return;
    const drafts = useEpigenStore.getState().annotationDrafts;
    setAnnotations((drafts[sourceKey] ?? []) as Annotation[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey]);

  useEffect(() => {
    if (!sourceKey) return;
    useEpigenStore.getState().setAnnotationDraft(sourceKey, annotations);
  }, [sourceKey, annotations]);

  /* ----------------- workspace session (survives tab switches) -----------------
   * Component state dies whenever the view unmounts — previously the upload
   * AND its converted/edited document were lost on every tab switch. The
   * store session keeps the current upload (text only; pdf bytes are too
   * big) plus the converted + user-edited document HTML. */
  const sessionRestored = useRef(false);
  useEffect(() => {
    if (sessionRestored.current) return;
    sessionRestored.current = true;
    const s = useEpigenStore.getState().annotateSession;
    if (s?.upload && !annotatorSeed?.paperId) {
      restoredUploadId.current = s.upload.id;
      setUpload(s.upload);
      setActivePaper(null);
      if (s.docEditedHtml) setDocEditedHtml(s.docEditedHtml);
      if (s.docHtml) setDocHtml(s.docHtml);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* save the session whenever the upload or the document changes */
  useEffect(() => {
    if (!sessionRestored.current) return;
    const next = {
      upload: upload
        ? { id: upload.id, name: upload.name, text: upload.text, words: upload.words }
        : null,
      docHtml,
      docEditedHtml,
    };
    /* never overwrite a good session with an empty one (mount races) */
    if (!next.upload && !next.docHtml && !next.docEditedHtml) {
      return;
    }
    setAnnotateSession(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upload, docHtml, docEditedHtml]);

  /* --------------------------- text extraction ---------------------------- */

  /* reset text state when the source changes. Mount-run is a no-op (state
     starts null) and MUST be skipped: the session-restore effect sets
     upload + docHtml in the same commit, and a mount-time reset here would
     null the just-restored doc. */
  const restoredUploadId = useRef<string | null>(null);
  const sawFirstSource = useRef(false);
  useEffect(() => {
    if (!sawFirstSource.current) {
      sawFirstSource.current = true;
      return; /* skip the mount run */
    }
    const isRestore =
      restoredUploadId.current !== null && restoredUploadId.current === upload?.id;
    if (isRestore) return;
    setPaperText(null);
    setChat([]);
    setEditing(false);
    setDocHtml(null);
    setDocEditedHtml(null);
    setDocMeta(null);
    setDocFailed(false);
    setDocxDownload(null);
    setReadMode("doc");
  }, [activePaper?.id, upload?.id]);

  /* convert the PDF into an editable document. Chain: server pipeline
     (pdf2docx — keeps tables, gives the Word file) → client converter
     (pdf.js in the browser — ALWAYS works: text + headings + figures as
     screenshots; scanned pages become page screenshots). The editable
     document can never dead-fail anymore. */
  useEffect(() => {
    if (!pdfRenderSrc || docHtml || docBusy || docFailed) return;
    let cancelled = false;
    setDocBusy(true);
    (async () => {
      try {
        let res: Response;
        if ("data" in pdfRenderSrc) {
          /* uploaded PDF bytes → multipart upload (no base64 inflation,
             no JSON body-size limits) */
          const form = new FormData();
          /* copy into a FRESH ArrayBuffer — the source may be a view over a
             larger/detached buffer, which makes the Blob constructor throw */
          const bytes = new Uint8Array(pdfRenderSrc.data.byteLength);
          bytes.set(pdfRenderSrc.data);
          form.append("file", new Blob([bytes.buffer], { type: "application/pdf" }), "paper.pdf");
          res = await fetch("/api/annotate/convert", { method: "POST", body: form });
        } else {
          res = await fetch("/api/annotate/convert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: activePaper?.pdfUrl }),
          });
        }
        const data = (await res.json()) as {
          html?: string;
          figures?: number;
          tables?: number;
          words?: number;
          docxBase64?: string;
          error?: string;
        };
        if (!cancelled && res.ok && data.html) {
          setDocHtml(data.html);
          setDocMeta({ figures: data.figures ?? 0, tables: data.tables ?? 0, words: data.words ?? 0 });
          setDocxDownload(data.docxBase64 ?? null);
          setDocPipeline("server");
        } else if (!cancelled) {
          /* server pipeline unavailable → convert in the browser */
          throw new Error("server-fallback");
        }
      } catch {
        try {
          const out = await pdfToEditableHtml(pdfRenderSrc);
          if (!cancelled) {
            if (out.html && out.words > 20) {
              setDocHtml(out.html);
              setDocMeta({ figures: out.figures, tables: 0, words: out.words });
              setDocPipeline("client");
            } else {
              setDocFailed(true);
            }
          }
        } catch {
          if (!cancelled) setDocFailed(true);
        }
      } finally {
        /* ALWAYS clear busy — a cancelled run must never leave the flag
           stuck (it would block every later conversion attempt) */
        setDocBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfRenderSrc, convertAttempt, docFailed, docHtml]);

  /* ------------------------------ uploads -------------------------------- */

  async function extractPdfText(buf: ArrayBuffer): Promise<string> {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const pdf = await pdfjs.getDocument({ data: buf }).promise;
    let text = "";
    const max = Math.min(pdf.numPages, 40);
    for (let i = 1; i <= max; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      text += tc.items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n\n";
    }
    return text;
  }

  async function handleFile(f: File) {
    setUploading(true);
    try {
      if (f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")) {
        /* pdf.js getDocument() DETACHES (transfers away) the buffer it
           receives — so give extraction its own copy and keep the pristine
           bytes for the conversion pipeline AND the PDF reader */
        const bytes = new Uint8Array(await f.arrayBuffer());
        let text = "";
        try {
          text = await extractPdfText(bytes.slice().buffer);
        } catch {
          text = "";
        }
        if (!text.trim() && bytes.byteLength < 500) throw new Error("empty");
        setUpload({
          id: `up-${Date.now()}`,
          name: f.name.replace(/\.pdf$/i, ""),
          text: text.replace(/\s+/g, " ").trim(),
          words: text.split(/\s+/).filter(Boolean).length,
          bytes,
        });
        setActivePaper(null);
        toast({
          title: "PDF loaded",
          description: `${f.name} — converting to an editable document, ready to annotate.`,
        });
      } else if (/\.(txt|md)$/i.test(f.name)) {
        const text = await f.text();
        setUpload({
          id: `up-${Date.now()}`,
          name: f.name.replace(/\.(txt|md)$/i, ""),
          text: text.replace(/\s+/g, " ").trim(),
          words: text.split(/\s+/).filter(Boolean).length,
        });
        setActivePaper(null);
        toast({ title: "Document loaded", description: f.name });
      } else {
        toast({ title: "Unsupported file", description: "Upload a PDF or text file." });
      }
    } catch {
      toast({
        title: "Could not read the file",
        description: "The file appears empty or damaged — try another PDF.",
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  }

  /* --------------------------- selection toolbar --------------------------- */

  /* selections can start in the PDF text layer OR the abstract text pane */
  const readingRef = useRef<HTMLDivElement>(null);
  const pdfLayerRef = useRef<HTMLDivElement>(null);

  const captureSelection = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) {
      setSelection(null);
      return;
    }
    const anchor = sel.anchorNode;
    const inReading = anchor && readingRef.current?.contains(anchor);
    const inPdf = anchor && pdfLayerRef.current?.contains(anchor);
    if (!inReading && !inPdf) {
      return;
    }
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    setSelection({
      text: sel.toString().replace(/\s+/g, " ").trim().slice(0, 600),
      /* toolbar is position:fixed — use viewport coordinates directly */
      x: rect.left + rect.width / 2,
      y: rect.top - 8,
    });
  }, []);

  /* mouseup listener for selection capture (stable ref, no stale closure) */
  const captureRef = useRef(captureSelection);
  captureRef.current = captureSelection;
  useEffect(() => {
    function onMouseUp() {
      setTimeout(() => captureRef.current(), 10);
    }
    document.addEventListener("mouseup", onMouseUp);
    return () => document.removeEventListener("mouseup", onMouseUp);
  }, []);

  function addHighlight(c: HighlightColor, note?: string) {
    if (!selection) return;
    const ann: Annotation = {
      id: `an-${Date.now()}`,
      quote: selection.text,
      note: note ?? "",
      color: c,
    };
    setAnnotations((a) => [...a, ann]);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    void syncAnnotationToNotes(ann);
  }

  /* annotations with notes also land in the Notes system (best-effort) */
  async function syncAnnotationToNotes(ann: Annotation) {
    if (!activeTitle) return;
    try {
      await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${hlStyle(ann.color).label} — ${activeTitle.slice(0, 70)}`,
          kind: "highlight",
          content: [
            `Quote: “${ann.quote}”`,
            ann.note ? `Note: ${ann.note}` : "",
            `Source: ${activeTitle}`,
          ]
            .filter(Boolean)
            .join("\n\n"),
        }),
      });
    } catch {
      /* notes sync is best-effort — annotation stays local regardless */
    }
  }


  /* ------------------------------- AI chat -------------------------------- */

  async function askAI(question: string, selectionText?: string) {
    if (!activeTitle || chatBusy) return;
    setChat((c) => [...c, { role: "user", content: question }]);
    setChatBusy(true);
    try {
      const data = await apiPost<{ answer?: string; error?: string }>("/api/annotate/ask", {
        title: activeTitle,
        paperText: activeBody.slice(0, 12000),
        selection: selectionText,
        question,
        history: chat.slice(-4),
        highlights: annotations.map((a) => a.quote),
      });
      if (data.answer) {
        setChat((c) => [...c, { role: "assistant", content: data.answer! }]);
      } else {
        setChat((c) => [...c, { role: "assistant", content: "Sorry — the AI is unavailable right now. Try again in a moment." }]);
      }
    } catch {
      setChat((c) => [...c, { role: "assistant", content: "Network error — please try again." }]);
    } finally {
      setChatBusy(false);
    }
  }

  function sendChat() {
    const q = chatInput.trim();
    if (!q) return;
    setChatInput("");
    void askAI(q);
  }

  /* ------------------- AI develop-selection (transform) ------------------- */

  /* run an AI transform (expand / simplify / rewrite / critique) on a quote.
     The result is shown in the inline panel; "Insert into document" swaps
     the original passage for the developed text via a real DOM range. */
  async function runTransform(kind: "expand" | "simplify" | "rewrite" | "critique", quote: string) {
    setAiTransform({ quote, kind, busy: true });
    const prompts: Record<typeof kind, string> = {
      expand: "Expand and elaborate this passage from the paper: add precision and connect it to the surrounding ideas. Keep the author's meaning and academic tone. Return ONLY the developed passage as flowing prose (2-4 sentences), no preamble.",
      simplify: "Rewrite this passage in plain, simple English a first-year student could follow. Return ONLY the simplified passage (2-3 sentences), no preamble.",
      rewrite: "Rewrite this passage in clearer, more direct academic prose without changing its meaning. Return ONLY the rewritten passage, no preamble.",
      critique: "In 2-3 sentences, critically assess this passage: assumptions, limitations, what a reviewer would probe. Be specific.",
    };
    try {
      const data = await apiPost<{ answer?: string; error?: string }>("/api/annotate/ask", {
        title: activeTitle,
        paperText: activeBody.slice(0, 12000),
        selection: quote,
        question: prompts[kind],
      });
      if (data.answer) {
        setAiTransform({ quote, kind, busy: false });
        setTransformResult({ kind, quote, text: data.answer.trim() });
      } else {
        toast({ title: "AI is unavailable right now", variant: "destructive" });
        setAiTransform(null);
      }
    } catch {
      toast({ title: "Network error", variant: "destructive" });
      setAiTransform(null);
    }
  }

  /* insert the AI-developed text into the document, replacing the quote */
  function insertTransformResult() {
    if (!transformResult || !readingRef.current) return;
    const root = readingRef.current;
    const ok = replaceQuoteWithHtml(
      root,
      transformResult.quote,
      `<span class="ai-inserted" title="Developed with AI">${escapeHtml(transformResult.text)}</span>`
    );
    if (ok) {
      /* persist the new html (marks stripped → re-applied by the sync effect) */
      const clone = root.cloneNode(true) as HTMLElement;
      removeAnnotationMarks(clone);
      setDocEditedHtml(clone.innerHTML);
      setTransformResult(null);
      setAiPanel(null);
      toast({ title: "Inserted into the document", description: "The passage was replaced with the AI-developed text." });
    } else {
      toast({ title: "Could not locate the passage", variant: "destructive" });
    }
  }

  /* ------------------------- per-section summaries ------------------------- */

  /* summarize the text under one heading (h2/h3) with AI */
  async function summarizeSection(headingText: string, sectionText: string) {
    const key = headingText.slice(0, 80);
    setSectionSummaries((s) => ({ ...s, [key]: { text: "", busy: true } }));
    try {
      const data = await apiPost<{ answer?: string; error?: string }>("/api/annotate/ask", {
        title: activeTitle,
        paperText: sectionText.slice(0, 9000),
        question:
          "Summarize this section of the paper in 2-3 plain-English sentences: what it establishes, how, and why it matters. No preamble.",
      });
      if (data.answer) {
        setSectionSummaries((s) => ({ ...s, [key]: { text: data.answer!.trim() } }));
      } else {
        setSectionSummaries((s) => ({ ...s, [key]: { text: "AI unavailable — try again." } }));
      }
    } catch {
      setSectionSummaries((s) => ({ ...s, [key]: { text: "Network error — try again." } }));
    }
  }

  /* enrich a single annotation with AI context */
  async function enrichAnnotation(a: Annotation) {
    if (aiBusy) return;
    setAiBusy(a.id);
    try {
      const data = await apiPost<{ insight?: string; error?: string }>("/api/annotate", {
        title: activeTitle,
        context: activeBody.slice(0, 1200),
        quote: a.quote,
        note: a.note,
      });
      if (data.insight) {
        setAnnotations((list) =>
          list.map((x) => (x.id === a.id ? { ...x, aiInsight: data.insight } : x))
        );
      } else {
        toast({ title: "AI could not enrich this note", variant: "destructive" });
      }
    } catch {
      toast({ title: "Network error", variant: "destructive" });
    } finally {
      setAiBusy(null);
    }
  }

  /* ---------------------------- send to Write ---------------------------- */

  async function ensureDoc(title: string): Promise<string | null> {
    let docId = useEpigenStore.getState().currentDocId;
    if (docId) return docId;
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: `Notes — ${title.slice(0, 60)}`, content: "", kind: "doc" }),
      });
      const d = await res.json();
      if (res.ok && d.document?.id) {
        useEpigenStore.getState().upsertDocument(d.document);
        return d.document.id;
      }
    } catch {
      /* ignore */
    }
    return null;
  }

  async function sendToWrite() {
    if (annotations.length === 0) {
      toast({ title: "Add at least one annotation first" });
      return;
    }
    if (!activeTitle) return;
    setSending(true);
    try {
      const data = await apiPost<{ block?: string; error?: string }>("/api/annotate/synthesize", {
        title: activeTitle,
        annotations: annotations.map((a) => ({ quote: a.quote, note: a.note, aiInsight: a.aiInsight })),
      });
      const notesHtml = annotations
        .map(
          (a) =>
            `<li><em>“${escapeHtml(a.quote)}”</em> — ${escapeHtml(a.note)}${
              a.aiInsight ? ` <span class="text-blue-600">[AI: ${escapeHtml(a.aiInsight)}]</span>` : ""
            }</li>`
        )
        .join("");
      const block = data.block ?? `<h3>Notes on “${escapeHtml(activeTitle)}”</h3><ul>${notesHtml}</ul>`;
      const docId = await ensureDoc(activeTitle);
      if (docId) useEpigenStore.getState().setCurrentDocId(docId);
      setWriteSeed(block);
      setView("write");
      toast({
        title: "Annotations sent to Write",
        description: `${annotations.length} note${annotations.length === 1 ? "" : "s"} inserted as a structured block.`,
      });
    } catch {
      const notesHtml = annotations
        .map((a) => `<li><em>“${escapeHtml(a.quote)}”</em> — ${escapeHtml(a.note)}</li>`)
        .join("");
      const docId = await ensureDoc(activeTitle);
      if (docId) useEpigenStore.getState().setCurrentDocId(docId);
      setWriteSeed(`<h3>Notes on “${escapeHtml(activeTitle)}”</h3><ul>${notesHtml}</ul>`);
      setView("write");
      toast({ title: "Annotations sent to Write (without AI draft)" });
    } finally {
      setSending(false);
    }
  }

  function escapeHtml(s: string) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* ---------------------- highlighted reading render ---------------------- */

  /* split the body around existing annotation quotes and wrap them in
     highlight marks. Recomputed whenever annotations change. */
  const renderedSegments = useMemo(() => {
    if (!activeBody) return [] as { text: string; ann?: Annotation }[];
    type Seg = { text: string; ann?: Annotation };
    let segments: Seg[] = [{ text: activeBody }];
    for (const ann of annotations) {
      const next: Seg[] = [];
      for (const seg of segments) {
        if (seg.ann) {
          next.push(seg);
          continue;
        }
        const idx = seg.text.indexOf(ann.quote);
        if (idx === -1) {
          next.push(seg);
          continue;
        }
        if (idx > 0) next.push({ text: seg.text.slice(0, idx) });
        next.push({ text: ann.quote, ann });
        if (idx + ann.quote.length < seg.text.length) {
          next.push({ text: seg.text.slice(idx + ann.quote.length) });
        }
      }
      segments = next;
    }
    return segments;
  }, [activeBody, annotations]);

  useEffect(() => {
    chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: "smooth" });
  }, [chat, chatBusy]);

  /* ------------------ highlights INSIDE the editable doc ------------------ */

  /* The doc div's content is managed IMPERATIVELY: this effect sets
     innerHTML when the source html changes (fresh conversion, committed
     edits) and then paints the annotation marks with real DOM Ranges.
     Cross-paragraph selections get one <mark> per paragraph (all sharing
     data-ann-id), like a desktop PDF annotator. React never touches the
     div's children, so marks / summary pills / AI insertions survive every
     re-render (the old dangerouslySetInnerHTML re-assigned innerHTML on
     each render and wiped them). */
  const lastDocHtmlRef = useRef<string | null>(null);
  useEffect(() => {
    const root = readingRef.current;
    const html = docEditedHtml ?? docHtml;
    if (!root || !html) return;

    if (editing) {
      /* edit mode shows the raw html (marks stripped when editing began);
         only reset when the source actually changes (blur commits) or the
         div was remounted empty (edit-mode key toggle) */
      if (lastDocHtmlRef.current !== `edit:${html}` || root.childNodes.length === 0) {
        root.innerHTML = html;
        lastDocHtmlRef.current = `edit:${html}`;
      }
      return;
    }

    /* reading mode: reset content when the SOURCE changed or the div was
       remounted empty (pdf→doc mode switch), then (re)apply marks — never
       on plain state updates (drawers, chat…) */
    if (lastDocHtmlRef.current !== html || root.childNodes.length === 0) {
      root.innerHTML = html;
      lastDocHtmlRef.current = html;
      /* inject the per-section AI summarize pills under every heading */
      root.querySelectorAll("h2, h3").forEach((h) => {
        if (h.querySelector("button.doc-summarize-btn")) return;
        const btn = document.createElement("button");
        btn.className = "doc-summarize-btn";
        btn.textContent = "Summarize";
        btn.title = "Summarize this section with AI";
        h.appendChild(btn);
      });
    }
    if (highlightsVisible) {
      applyAnnotationMarks(root, annotations, (color) => hlStyle(color).markClass);
    } else {
      removeAnnotationMarks(root);
    }
  }, [docHtml, docEditedHtml, editing, annotations, highlightsVisible, readMode, annotationFullscreen]);

  /* delayed re-sync: after a cold reload, the restored doc and the
     annotation drafts land in different commits — a short tick makes the
     restored highlights deterministic. */
  const [marksTick, setMarksTick] = useState(0);
  useEffect(() => {
    if (!docHtml && !docEditedHtml) return;
    const t = setTimeout(() => setMarksTick((n) => n + 1), 350);
    return () => clearTimeout(t);
  }, [docHtml, docEditedHtml, sourceKey]);
  useEffect(() => {
    const root = readingRef.current;
    if (!root || editing || marksTick === 0) return;
    if (!(docHtml || docEditedHtml)) return;
    if (highlightsVisible) {
      applyAnnotationMarks(root, annotations, (color) => hlStyle(color).markClass);
    } else {
      removeAnnotationMarks(root);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marksTick]);

  /* per-section AI summaries: a small "Summarize" pill is injected after
     every h2/h3 heading in the rendered doc. Clicking it sends the heading's
     section text (up to the next heading) to the AI and shows the summary
     inline under the heading. Delegated click handler — no per-button React
     wiring needed. */
  useEffect(() => {
    const root = readingRef.current;
    if (!root || !docHtml || editing) return;
    root.querySelectorAll("h2, h3").forEach((h) => {
      if (h.querySelector("button.doc-summarize-btn")) return;
      const btn = document.createElement("button");
      btn.className = "doc-summarize-btn";
      btn.textContent = "Summarize";
      btn.title = "Summarize this section with AI";
      h.appendChild(btn);
    });
  }, [docHtml, docEditedHtml, editing, readMode]);

  /* delegated handler for the summarize pills + summary display */
  useEffect(() => {
    const root = readingRef.current;
    if (!root) return;
    function onDocClick(e: Event) {
      const btn = (e.target as HTMLElement).closest("button.doc-summarize-btn");
      if (!btn) return;
      const h = btn.parentElement;
      if (!h) return;
      /* collect this section's text: everything after this heading until
         the next heading of the same or higher level */
      const sectionText: string[] = [];
      let el = h.nextElementSibling;
      while (el && !/^H[1-3]$/.test(el.tagName)) {
        sectionText.push(el.textContent ?? "");
        el = el.nextElementSibling;
      }
      void summarizeSection(h.textContent?.replace("Summarize", "").trim() ?? "Section", sectionText.join("\n\n"));
    }
    root.addEventListener("click", onDocClick);
    return () => root.removeEventListener("click", onDocClick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTitle, activeBody, docHtml, docEditedHtml, editing, readMode, annotationFullscreen]);

  /* reflect summary state in the doc: pill busy spinner + result bubble
     right under the heading (plain DOM — the doc content is imperative) */
  useEffect(() => {
    const root = readingRef.current;
    if (!root) return;
    root.querySelectorAll("h2, h3").forEach((h) => {
      const key = (h.textContent ?? "").replace("Summarize", "").trim().slice(0, 80);
      const state = sectionSummaries[key];
      const btn = h.querySelector("button.doc-summarize-btn") as HTMLButtonElement | null;
      if (btn) {
        btn.textContent = state?.busy ? "Summarizing…" : "Summarize";
        btn.disabled = !!state?.busy;
        btn.classList.toggle("busy", !!state?.busy);
      }
      /* existing bubble → update or remove */
      let bubble = h.nextElementSibling as HTMLElement | null;
      if (bubble && !bubble.classList.contains("doc-summary-bubble")) bubble = null;
      if (state?.text) {
        if (!bubble) {
          bubble = document.createElement("div");
          bubble.className = "doc-summary-bubble";
          h.after(bubble);
        }
        bubble.innerHTML =
          '<span class="doc-summary-badge">AI summary</span>' + escapeHtml(state.text);
      } else if (bubble) {
        bubble.remove();
      }
    });
  }, [sectionSummaries, docHtml, docEditedHtml, editing]);

  /* click on a mark in the doc → open its note editor;
     right-click → context menu (recolor / note / ask AI / delete) */
  useEffect(() => {
    const root = readingRef.current;
    if (!root) return;
    function openAnn(ann: Annotation, x: number, y: number) {
      setNoteFor(ann.quote);
      setNewNote(ann.note);
      setColor(ann.color);
      setEditingAnnId(ann.id);
      setAiPanel(null);
      window.setTimeout(() => {
        setSelection(null);
        setNoteAnchor({ x, y });
      }, 0);
    }
    function onClickDoc(e: Event) {
      const mark = (e.target as HTMLElement).closest("mark[data-ann-id]");
      if (!mark) return;
      const id = mark.getAttribute("data-ann-id");
      const ann = annotations.find((a) => a.id === id);
      if (ann) {
        const r = mark.getBoundingClientRect();
        openAnn(ann, r.left + r.width / 2, r.top);
      }
    }
    function onContextMenuDoc(e: MouseEvent) {
      const mark = (e.target as HTMLElement).closest("mark[data-ann-id]");
      if (!mark) return;
      e.preventDefault();
      const id = mark.getAttribute("data-ann-id");
      if (!id) return;
      setCtxMenu({
        annId: id,
        x: Math.min(e.clientX, window.innerWidth - 190),
        y: Math.min(e.clientY, window.innerHeight - 240),
      });
    }
    root.addEventListener("click", onClickDoc);
    root.addEventListener("contextmenu", onContextMenuDoc);
    return () => {
      root.removeEventListener("click", onClickDoc);
      root.removeEventListener("contextmenu", onContextMenuDoc);
    };
    /* readMode/annotationFullscreen remount the doc div — re-attach */
  }, [annotations, docHtml, docEditedHtml, editing, readMode, annotationFullscreen]);

  /* --------------------------- keyboard shortcuts -------------------------- */
  /* H = highlight the selection · N = note · A = ask AI · C = copy ·
     Esc = close popups — only when not typing in an input/editor */
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setCtxMenu(null);
        setColorPickerOpen(false);
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.target as HTMLElement)?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "h" && selection) {
        e.preventDefault();
        addHighlight(color);
      } else if (k === "n" && selection) {
        e.preventDefault();
        setNoteFor(selection.text);
        setNoteAnchor({ x: selection.x, y: selection.y });
        setEditingAnnId(null);
      } else if (k === "a" && selection) {
        e.preventDefault();
        setAiPanel({ quote: selection.text, x: selection.x, y: selection.y });
        setAiPanelInput("");
        setSelection(null);
        setNoteFor(null);
      } else if (k === "c" && selection) {
        e.preventDefault();
        void navigator.clipboard.writeText(selection.text);
        toast({ title: "Copied" });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, color]);

  /* -------------------------------- render ------------------------------- */

  /* the annotation color-picker popover (shared by the rail) */
  const colorPopover = colorPickerOpen && (
    <div className="fixed inset-0 z-[57]" onMouseDown={() => setColorPickerOpen(false)}>
      <div
        className="absolute bg-white border border-gray-200 rounded-2xl shadow-2xl p-3 w-56 epi-fade-up"
        style={{ right: 70, top: "50%", transform: "translateY(-50%)" }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-2">Highlight color</p>
        <div className="space-y-1">
          {HL_COLOR_KEYS.map((c) => (
            <button
              key={c}
              onClick={() => {
                setColor(c);
                setColorPickerOpen(false);
              }}
              className={cn(
                "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg border transition-colors text-left",
                color === c ? "border-blue-400 bg-blue-50" : "border-transparent hover:bg-gray-50"
              )}
            >
              <span className="w-4 h-4 rounded-full border border-gray-200 shrink-0" style={{ background: HL_COLORS[c].chip }} />
              <span className="text-[12px] font-semibold text-gray-700">{HL_COLORS[c].label}</span>
              {color === c && <Check className="w-3.5 h-3.5 text-blue-600 ml-auto" />}
            </button>
          ))}
        </div>
        <div className="border-t border-gray-100 mt-2 pt-2">
          <button
            onClick={() => {
              setHighlightsVisible((v) => !v);
              setColorPickerOpen(false);
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-gray-50 text-left"
          >
            {highlightsVisible ? <EyeOff className="w-4 h-4 text-gray-400" /> : <Eye className="w-4 h-4 text-gray-400" />}
            <span className="text-[12px] font-semibold text-gray-700">
              {highlightsVisible ? "Hide all highlights" : "Show all highlights"}
            </span>
          </button>
        </div>
        <p className="text-[10px] text-gray-300 mt-2 leading-snug">
          Shortcuts: select text, then <b>H</b> highlight · <b>N</b> note · <b>A</b> ask AI · <b>C</b> copy
        </p>
      </div>
    </div>
  );

  /* the floating icon rail — replaces the old right side panel entirely.
     Always visible while a source is open (even in fullscreen); only focus
     (present) mode hides it. */
  const rail = activeTitle && !focusMode ? (
    <>
      <div className="ann-rail">
        <button
          className={cn("ann-rail-btn", drawer === "notes" && "active")}
          onClick={() => setDrawer(drawer === "notes" ? null : "notes")}
          title="Highlights & notes — click a note to jump to it in the paper"
          aria-label="Highlights and notes"
        >
          <StickyNote className="w-4.5 h-4.5" />
          {annotations.length > 0 && <span className="ann-rail-badge">{annotations.length}</span>}
        </button>
        <button
          className={cn("ann-rail-btn", drawer === "ai" && "active")}
          onClick={() => setDrawer(drawer === "ai" ? null : "ai")}
          title="AI assistant — it reads along with you"
          aria-label="AI assistant"
        >
          <Sparkles className="w-4.5 h-4.5" />
        </button>
        <span className="block h-px bg-gray-100 mx-1" />
        <button
          className={cn("ann-rail-btn", colorPickerOpen && "active")}
          onClick={() => setColorPickerOpen((o) => !o)}
          title="Highlight color & visibility"
          aria-label="Highlight color"
        >
          <Highlighter className="w-4.5 h-4.5" />
          <span
            className="absolute bottom-1 right-1 w-2.5 h-2.5 rounded-full border-2 border-white shadow"
            style={{ background: hlStyle(color).chip }}
          />
        </button>
        <button
          className={cn("ann-rail-btn", !highlightsVisible && "active")}
          onClick={() => setHighlightsVisible((v) => !v)}
          title={highlightsVisible ? "Hide all highlights" : "Show all highlights"}
          aria-label={highlightsVisible ? "Hide highlights" : "Show highlights"}
          aria-pressed={!highlightsVisible}
        >
          {highlightsVisible ? <EyeOff className="w-4.5 h-4.5" /> : <Eye className="w-4.5 h-4.5" />}
        </button>
        <button
          className={cn("ann-rail-btn", annotationFullscreen && "active")}
          onClick={() => setAnnotationFullscreen((f) => !f)}
          title={annotationFullscreen ? "Exit fullscreen (Esc)" : "Fullscreen annotation mode"}
          aria-label="Toggle fullscreen annotation mode"
          aria-pressed={annotationFullscreen}
        >
          {annotationFullscreen ? <Minimize2 className="w-4.5 h-4.5" /> : <Maximize2 className="w-4.5 h-4.5" />}
        </button>
        <button
          className={cn("ann-rail-btn", focusMode && "active")}
          onClick={() => setFocusMode((f) => !f)}
          title="Focus mode — hide every tool for pure reading"
          aria-label="Toggle focus mode"
          aria-pressed={focusMode}
        >
          <Focus className="w-4.5 h-4.5" />
        </button>
        <span className="block h-px bg-gray-100 mx-1" />
        <button
          className="ann-rail-btn"
          onClick={() => void sendToWrite()}
          disabled={sending || annotations.length === 0}
          title="Send annotations to Write with AI"
          aria-label="Send to Write"
        >
          {sending ? <Loader2 className="w-4.5 h-4.5 animate-spin" /> : <Send className="w-4.5 h-4.5" />}
        </button>
      </div>
      {colorPopover}
    </>
  ) : null;

  /* notes drawer — every annotation, searchable & filterable; clicking a
     note jumps to (and flashes) the passage in the paper */
  const notesDrawer = drawer === "notes" && activeTitle && !focusMode && (
    <div className="ann-drawer">
      <div className="shrink-0 flex items-center gap-2 px-4 py-3 border-b border-gray-100 bg-gradient-to-r from-blue-50 to-cyan-50">
        <StickyNote className="w-4 h-4 text-[#2563EB]" />
        <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Highlights &amp; notes</p>
        {annotations.length > 0 && (
          <span className="text-[10px] font-bold bg-blue-100 text-blue-700 rounded-full px-1.5 py-0.5">
            {annotations.length}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          {annotations.length > 0 && (
            <button
              onClick={exportAnnotationsMarkdown}
              title="Export annotations as Markdown"
              className="p-1.5 rounded-lg border border-gray-200 text-gray-400 hover:text-blue-600 hover:border-blue-300 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}
          <button onClick={() => setDrawer(null)} className="text-gray-400 hover:text-gray-700 p-1" aria-label="Close notes">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {annotations.length > 1 && (
        <div className="shrink-0 px-3 py-2.5 border-b border-gray-100 space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-300 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={annSearch}
              onChange={(e) => setAnnSearch(e.target.value)}
              placeholder="Search quotes & notes…"
              className="w-full bg-gray-50 border border-gray-200 rounded-lg pl-8 pr-3 py-1.5 text-[12px] outline-none focus:border-blue-400"
              aria-label="Search annotations"
            />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => setAnnFilter("all")}
              className={cn(
                "text-[10.5px] font-bold px-2.5 py-1 rounded-full border transition-colors",
                annFilter === "all"
                  ? "bg-gray-800 border-gray-800 text-white"
                  : "border-gray-200 text-gray-500 hover:border-gray-400"
              )}
            >
              All
            </button>
            {HL_COLOR_KEYS.map((c) => {
              const count = annotations.filter((a) => a.color === c).length;
              if (!count) return null;
              return (
                <button
                  key={c}
                  onClick={() => setAnnFilter(annFilter === c ? "all" : c)}
                  title={HL_COLORS[c].label}
                  className={cn(
                    "flex items-center gap-1 text-[10.5px] font-bold px-2.5 py-1 rounded-full border transition-colors",
                    annFilter === c
                      ? "bg-gray-800 border-gray-800 text-white"
                      : "border-gray-200 text-gray-500 hover:border-gray-400"
                  )}
                >
                  <span className="w-2 h-2 rounded-full" style={{ background: HL_COLORS[c].chip }} />
                  {HL_COLORS[c].label} {count}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto epi-scroll px-3 py-3 space-y-2.5">
        {annotations.length === 0 && (
          <div className="border border-dashed border-gray-300 rounded-xl py-8 text-center">
            <Highlighter className="w-6 h-6 text-gray-300 mx-auto mb-1.5" />
            <p className="text-xs text-gray-400 px-4">No annotations yet — select text in the paper to start highlighting.</p>
            <p className="text-[10px] text-gray-300 mt-1.5 px-4">Shortcuts: H highlight · N note · A ask AI</p>
          </div>
        )}
        {annotations.length > 0 && visibleAnnotations.length === 0 && (
          <div className="border border-dashed border-gray-300 rounded-xl py-6 text-center">
            <Search className="w-5 h-5 text-gray-300 mx-auto mb-1.5" />
            <p className="text-xs text-gray-400">No annotations match your search or filter.</p>
          </div>
        )}
        {visibleAnnotations.map((a) => (
          <div key={a.id} className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-sm epi-fade-up">
            <div className="flex items-start justify-between gap-2">
              <p
                className="text-[12.5px] font-serif-epi italic text-gray-700 leading-snug cursor-pointer hover:text-blue-800"
                onClick={() => jumpToAnnotation(a.id)}
                title="Show this passage in the paper"
              >
                <span className="inline-block w-2 h-2 rounded-full mr-1.5" style={{ background: hlStyle(a.color).chip }} />
                “{a.quote.length > 180 ? a.quote.slice(0, 180) + "…" : a.quote}”
              </p>
              <div className="flex gap-1 shrink-0">
                <button
                  onClick={() => {
                    setEditingAnnId(a.id);
                    setNoteFor(a.quote);
                    setNewNote(a.note);
                    setColor(a.color);
                    const el = document.querySelector(`[data-ann-id="${a.id}"]`);
                    const r = el instanceof HTMLElement ? el.getBoundingClientRect() : null;
                    setNoteAnchor(r ? { x: r.left + r.width / 2, y: r.top } : { x: window.innerWidth / 2, y: 160 });
                  }}
                  className="text-gray-300 hover:text-blue-500"
                  aria-label="Edit note"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    void navigator.clipboard.writeText(a.quote);
                    toast({ title: "Copied" });
                  }}
                  className="text-gray-300 hover:text-blue-500"
                  aria-label="Copy quote"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setAnnotations((l) => l.filter((x) => x.id !== a.id))}
                  className="text-gray-300 hover:text-red-500"
                  aria-label="Delete annotation"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {a.note && <p className="text-[12.5px] text-gray-600 leading-relaxed mt-2">{a.note}</p>}
            <div className="flex items-center gap-3 mt-2 flex-wrap">
              <button
                onClick={() => {
                  void askAI(`What does this passage mean and why does it matter? "${a.quote}"`, a.quote);
                  setDrawer("ai");
                }}
                disabled={chatBusy}
                className="flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 disabled:opacity-50"
              >
                <Sparkles className="w-3 h-3" /> Ask AI
              </button>
              <button
                onClick={() => jumpToAnnotation(a.id)}
                className="flex items-center gap-1 text-[11px] font-bold text-gray-400 hover:text-blue-600"
              >
                <Maximize2 className="w-3 h-3" /> Show in paper
              </button>
              {!a.aiInsight && (
                <button
                  onClick={() => void enrichAnnotation(a)}
                  disabled={aiBusy !== null}
                  className="flex items-center gap-1 text-[11px] font-bold text-gray-400 hover:text-blue-600 disabled:opacity-50 ml-auto"
                >
                  {aiBusy === a.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <MessageSquarePlus className="w-3 h-3" />}
                  {aiBusy === a.id ? "AI reading…" : "AI context"}
                </button>
              )}
            </div>
            {a.aiInsight && (
              <div className="mt-2 bg-gradient-to-r from-blue-50 to-cyan-50 border border-blue-100 rounded-lg px-3 py-2">
                <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wide flex items-center gap-1 mb-0.5">
                  <Sparkles className="w-3 h-3" /> AI context
                </p>
                <p className="text-[12px] text-gray-600 leading-relaxed">{a.aiInsight}</p>
              </div>
            )}
          </div>
        ))}
      </div>

      {annotations.length > 0 && (
        <div className="shrink-0 p-3 border-t border-gray-100 bg-gradient-to-r from-blue-50 to-cyan-50">
          <p className="text-[11px] text-gray-500 leading-snug mb-2">
            {annotations.length} annotation{annotations.length === 1 ? "" : "s"} — AI will draft a synthesis into your Write document.
          </p>
          <button
            onClick={() => void sendToWrite()}
            disabled={sending}
            className="w-full flex items-center justify-center gap-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs font-bold py-2.5 rounded-lg transition-colors"
          >
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRight className="w-3.5 h-3.5" />}
            {sending ? "Drafting with AI…" : "Send to Write with AI"}
          </button>
        </div>
      )}
    </div>
  );

  /* AI drawer — the same grounded chat, floating beside the rail */
  const aiDrawer = drawer === "ai" && activeTitle && !focusMode && (
    <div className="ann-drawer">
      <div className="shrink-0 flex items-center gap-2 px-4 py-3 border-b border-gray-100">
        <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-blue-500 to-cyan-400 flex items-center justify-center">
          <Sparkles className="w-3.5 h-3.5 text-white" />
        </span>
        <p className="text-xs font-bold text-gray-700">AI assistant</p>
        <span className="text-[10px] text-gray-400 ml-auto">reads along with you</span>
        <button onClick={() => setDrawer(null)} className="text-gray-400 hover:text-gray-700 p-1" aria-label="Close AI assistant">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div ref={chatScrollRef} className="flex-1 overflow-y-auto epi-scroll px-4 py-3 space-y-2.5">
        {chat.length === 0 && !chatBusy && (
          <div className="text-center py-4">
            <p className="text-[12px] text-gray-400 mb-2.5">
              Ask anything about <b className="text-gray-600">{activeTitle?.slice(0, 40)}…</b>
            </p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {["Summarize the paper", "What are the methods?", "Main limitations?", "Key results?"].map((q) => (
                <button
                  key={q}
                  onClick={() => void askAI(q)}
                  className="text-[11px] font-semibold text-blue-600 bg-blue-50 border border-blue-100 rounded-full px-3 py-1.5 hover:bg-blue-100 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
        {chat.map((m, i) => (
          <div
            key={i}
            className={cn(
              "max-w-[88%] rounded-xl px-3 py-2 text-[12.5px] leading-relaxed epi-fade-up",
              m.role === "user"
                ? "ml-auto bg-blue-600 text-white rounded-br-sm"
                : "mr-auto bg-gray-100 text-gray-700 rounded-bl-sm"
            )}
          >
            {m.content}
          </div>
        ))}
        {chatBusy && (
          <div className="mr-auto flex items-center gap-2 text-[12px] text-gray-400 bg-gray-100 rounded-xl px-3 py-2 w-max">
            <LensIcon className="text-blue-500" /> thinking…
          </div>
        )}
      </div>
      <div className="shrink-0 p-2.5 border-t border-gray-100 flex items-center gap-2">
        <input
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              sendChat();
            }
          }}
          placeholder="Ask about the paper…"
          className="flex-1 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-[13px] outline-none focus:border-blue-400"
          aria-label="Ask the AI assistant"
        />
        <button
          onClick={sendChat}
          disabled={chatBusy || !chatInput.trim()}
          className="bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white rounded-lg p-2.5 transition-colors"
          aria-label="Send question"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  /* right-click context menu on a highlight mark */
  const ctxAnn = ctxMenu ? annotations.find((a) => a.id === ctxMenu.annId) : null;
  const contextMenu = ctxMenu && ctxAnn && (
    <div className="fixed inset-0 z-[58]" onMouseDown={() => setCtxMenu(null)} onContextMenu={(e) => { e.preventDefault(); setCtxMenu(null); }}>
      <div
        className="absolute bg-white border border-gray-200 rounded-xl shadow-2xl py-1.5 w-48 epi-fade-up"
        style={{ left: ctxMenu.x, top: ctxMenu.y }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-blue-50 text-[12px] font-semibold text-gray-700"
          onClick={() => {
            setEditingAnnId(ctxAnn.id);
            setNoteFor(ctxAnn.quote);
            setNewNote(ctxAnn.note);
            setColor(ctxAnn.color);
            setNoteAnchor({ x: ctxMenu.x + 90, y: ctxMenu.y - 40 });
            setCtxMenu(null);
          }}
        >
          <Pencil className="w-3.5 h-3.5 text-gray-400" /> Edit note
        </button>
        <div className="flex items-center gap-2 px-3 py-2 border-t border-gray-100 mt-1">
          {HL_COLOR_KEYS.map((c) => (
            <button
              key={c}
              onClick={() => {
                setAnnotations((l) => l.map((x) => (x.id === ctxAnn.id ? { ...x, color: c } : x)));
                setCtxMenu(null);
              }}
              title={`Recolor — ${HL_COLORS[c].label}`}
              className={cn(
                "w-5 h-5 rounded-full border-2 transition-transform hover:scale-110",
                ctxAnn.color === c ? "border-gray-700" : "border-gray-200"
              )}
              style={{ background: HL_COLORS[c].chip }}
            />
          ))}
        </div>
        <button
          className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-blue-50 text-[12px] font-semibold text-gray-700 border-t border-gray-100"
          onClick={() => {
            void askAI(`What does this passage mean and why does it matter? "${ctxAnn.quote}"`, ctxAnn.quote);
            setDrawer("ai");
            setCtxMenu(null);
          }}
        >
          <Sparkles className="w-3.5 h-3.5 text-blue-400" /> Ask AI about it
        </button>
        <button
          className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-red-50 text-[12px] font-semibold text-red-600"
          onClick={() => {
            setAnnotations((l) => l.filter((x) => x.id !== ctxAnn.id));
            setCtxMenu(null);
          }}
        >
          <Trash2 className="w-3.5 h-3.5 text-red-400" /> Delete highlight
        </button>
      </div>
    </div>
  );

  return (
    <div
      className={cn(
        "relative",
        annotationFullscreen
          ? "fixed inset-0 z-[70] bg-gray-50 flex flex-col overflow-hidden"
          : "flex-1 overflow-y-auto epi-scroll"
      )}
      onMouseDown={(e) => {
        /* clicking elsewhere closes the selection toolbar */
        if (selection && !(e.target as HTMLElement).closest("[data-sel-toolbar]")) setSelection(null);
      }}
      onContextMenu={(e) => {
        /* right-click on plain (unmarked) text → clear the context menu */
        if (!(e.target as HTMLElement).closest("mark[data-ann-id], .pdf-hl")) setCtxMenu(null);
      }}
    >
      {/* fullscreen top bar */}
      {annotationFullscreen && (
        <div className="shrink-0 flex items-center gap-3 px-4 py-2 bg-white border-b border-gray-200">
          <NotebookPen className="w-4 h-4 text-[#2563EB] shrink-0" />
          <p className="text-[13px] font-bold text-gray-800 truncate flex-1">{activeTitle}</p>
          {docMeta && (
            <span className="hidden sm:inline text-[10.5px] text-gray-400 font-semibold shrink-0">
              {docMeta.words.toLocaleString()} words · {docMeta.figures} figures · {docMeta.tables} tables
            </span>
          )}
          <button
            onClick={() => setAnnotationFullscreen(false)}
            className="flex items-center gap-1.5 text-[12px] font-semibold text-gray-600 border border-gray-200 hover:border-blue-300 rounded-lg px-3 py-1.5 transition-colors shrink-0"
          >
            <Minimize2 className="w-3.5 h-3.5" /> Exit fullscreen
          </button>
        </div>
      )}

      <div className={cn("mx-auto w-full", annotationFullscreen ? "flex-1 min-h-0 flex flex-col max-w-none p-3 sm:p-4" : "max-w-[1800px] p-4 sm:p-7 pr-16 sm:pr-20")}>
        {/* Header */}
        {!annotationFullscreen && (
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h1 className="font-serif-epi text-3xl font-semibold text-gray-800 flex items-center gap-2.5">
                <NotebookPen className="w-7 h-7 text-[#2563EB]" /> Annotate Papers
              </h1>
              <p className="text-sm text-gray-500 mt-1 leading-relaxed max-w-2xl">
                Open the full paper, highlight what matters, attach notes and ask the
                AI assistant anything — it reads along with you. Everything flows
                into your Write document.
              </p>
            </div>
            <span className="hidden sm:flex items-center gap-1.5 bg-blue-50 text-blue-700 text-xs font-semibold px-3 py-1.5 rounded-full whitespace-nowrap">
              <Highlighter className="w-3.5 h-3.5" /> Reading workspace
            </span>
          </div>
        )}

        {/* Source bar */}
        {!annotationFullscreen && (
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm p-3 mb-5 flex flex-wrap items-center gap-2">
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="flex items-center gap-1.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-colors disabled:opacity-60"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              Upload PDF
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.txt,.md,application/pdf,text/plain"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
                e.target.value = "";
              }}
              aria-label="Upload a PDF to annotate"
            />
            <button
              onClick={() => setPicking((p) => !p)}
              className="flex items-center gap-1.5 border border-gray-200 hover:border-blue-300 hover:text-[#2563EB] text-gray-700 text-xs font-bold px-3.5 py-2 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> From saved papers
              {savedPapers.length > 0 && (
                <span className="text-[10px] font-bold bg-blue-100 text-blue-700 rounded-full px-1.5 py-0.5">
                  {savedPapers.length}
                </span>
              )}
            </button>
            {activeTitle && (
              <span className="ml-auto text-xs text-gray-400 truncate max-w-[40%]" title={activeTitle}>
                Reading: <b className="text-gray-600">{activeTitle.slice(0, 60)}{activeTitle.length > 60 ? "…" : ""}</b>
              </span>
            )}
          </div>
        )}

        {/* Saved-paper picker */}
        {!annotationFullscreen && picking && (
          <div className="bg-white border border-blue-200 rounded-xl p-3 mb-5 epi-fade-up">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Pick a paper to read &amp; annotate</p>
              <button onClick={() => setPicking(false)} className="text-gray-400 hover:text-gray-700" aria-label="Close picker">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto epi-scroll space-y-1.5 pr-1">
              {savedPapers.length === 0 && (
                <p className="text-xs text-gray-400 py-4 text-center">
                  No saved papers yet — save some from Search first.
                </p>
              )}
              {savedPapers.map((p) => {
                const pubKey = pubKeyFromSource(p.source);
                const hasPdf = p.pdfUrl ?? (p.url && /\.pdf($|\?)/i.test(p.url ?? ""));
                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      setActivePaper(p);
                      setUpload(null);
                      setPicking(false);
                    }}
                    className={cn(
                      "w-full text-left rounded-lg border p-2.5 transition-colors flex items-center gap-2.5",
                      activePaper?.id === p.id
                        ? "border-blue-400 bg-blue-50"
                        : "border-gray-200 hover:border-blue-300 bg-white"
                    )}
                  >
                    <span className="w-12 h-8 rounded bg-white border border-gray-200 flex items-center justify-center px-1.5 shrink-0">
                      {pubKey !== "default" ? (
                        <PublicationLogo pub={pubKey} className="h-3.5" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-gray-300" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-semibold text-gray-800 leading-snug truncate">
                        {p.title}
                      </span>
                      <span className="block text-[10.5px] text-gray-400">
                        {p.year} · {hasPdf ? "Open access — full paper loads" : p.openAccess ? "Open access" : "Paywalled — abstract only"}
                      </span>
                    </span>
                    {hasPdf ? (
                      <BookOpenCheck className="w-4 h-4 text-green-500 shrink-0" />
                    ) : (
                      <span className="w-4" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!activeTitle ? (
          <div className="bg-white border border-dashed border-gray-300 rounded-xl py-16 text-center px-6">
            <NotebookPen className="w-10 h-10 text-gray-300 mb-3 mx-auto" />
            <p className="text-base font-medium text-gray-600">Nothing open yet</p>
            <p className="text-sm text-gray-400 mt-1 max-w-md mx-auto">
              Upload a PDF you own, or pick one of your saved papers — open-access
              papers load their <b>full text</b> right here for highlighting.
            </p>
          </div>
        ) : (
          <div
            className={cn(
              annotationFullscreen
                ? "flex-1 min-h-0 bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden flex flex-col"
                : "bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden flex flex-col min-h-[520px]"
            )}
          >
            <div className="shrink-0 border-b border-gray-100 px-4 sm:px-5 py-3 flex items-center gap-2 flex-wrap">
              {activePaper && pubKeyFromSource(activePaper.source) !== "default" && (
                <span className="w-14 h-9 rounded-lg bg-gray-50 border border-gray-200 flex items-center justify-center px-1.5">
                  <PublicationLogo pub={pubKeyFromSource(activePaper.source)} className="h-4" title />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold text-gray-800 leading-snug">{activeTitle}</p>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {activePaper ? (
                    <>
                      {activePaper.authors.split(",")[0]} et al. · {activePaper.year}
                      {activePaper.journal ? ` · ${activePaper.journal}` : ""}
                      {" · "}
                      {pdfLink
                        ? "full paper (PDF)"
                        : activePaper.abstract
                          ? "abstract (no open-access PDF)"
                          : ""}
                    </>
                  ) : (
                    <>Uploaded document · {upload?.words.toLocaleString()} words</>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {activePaper && <SourceBadge source={activePaper.source} size="xs" />}
                {/* fullscreen annotation mode */}
                <button
                  onClick={() => setAnnotationFullscreen((f) => !f)}
                  title={annotationFullscreen ? "Exit fullscreen" : "Fullscreen annotation mode"}
                  aria-pressed={annotationFullscreen}
                  className={cn(
                    "p-1.5 rounded-lg border transition-colors",
                    annotationFullscreen
                      ? "bg-blue-50 border-blue-300 text-blue-700"
                      : "border-gray-200 text-gray-400 hover:text-gray-700"
                  )}
                >
                  {annotationFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                </button>
                {/* focus mode: hide every tool, paper fills the screen */}
                <button
                  onClick={() => setFocusMode((f) => !f)}
                  title={focusMode ? "Exit focus mode" : "Focus mode — hide every tool"}
                  aria-pressed={focusMode}
                  className={cn(
                    "p-1.5 rounded-lg border transition-colors",
                    focusMode
                      ? "bg-blue-50 border-blue-300 text-blue-700"
                      : "border-gray-200 text-gray-400 hover:text-gray-700"
                  )}
                >
                  <Focus className="w-3.5 h-3.5" />
                </button>
                {/* edit mode toggle */}
                <button
                  onClick={() => {
                    if (editing) {
                      /* leaving edit mode → commit the edited html (marks
                         were already stripped when editing began) */
                      const html = docEditSnapshot.current ?? readingRef.current?.innerHTML;
                      if (html) setDocEditedHtml(html);
                    } else {
                      /* entering edit mode → strip highlight marks so the
                         edit buffer stays clean (re-applied on exit) */
                      if (readingRef.current) removeAnnotationMarks(readingRef.current);
                      docEditSnapshot.current = null;
                    }
                    setEditing((e) => !e);
                    setSelection(null);
                    setAiPanel(null);
                    setNoteFor(null);
                  }}
                  title={editing ? "Done editing" : "Edit text (copy-paste & rework)"}
                  aria-pressed={editing}
                  className={cn(
                    "p-1.5 rounded-lg border transition-colors",
                    editing ? "bg-amber-50 border-amber-300 text-amber-700" : "border-gray-200 text-gray-400 hover:text-gray-700"
                  )}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                {pdfLink && (
                  <a
                    href={pdfLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                  >
                    <ExternalLink className="w-3 h-3" /> PDF
                  </a>
                )}
              </div>
            </div>

            {/* reading area */}
            <div className={cn("flex-1 overflow-y-auto epi-scroll px-4 sm:px-6 py-5", annotationFullscreen && "min-h-0")}>
              {/* a restored session has the doc html but no pdf bytes —
                 still render the editable document (pdf mode unavailable) */}
              {pdfRenderSrc || docHtml ? (
                <>
                  {/* mode switch: editable document (default) ↔ original PDF */}
                  <div className="flex items-center gap-2 mb-3 flex-wrap">
                    <div className="flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
                      <button
                        onClick={() => setReadMode("doc")}
                        className={cn(
                          "px-3 py-1.5 rounded-md text-[11.5px] font-bold transition-colors flex items-center gap-1.5",
                          readMode === "doc" ? "bg-white text-blue-700 shadow-sm" : "text-gray-500 hover:text-gray-700"
                        )}
                      >
                        <FileEdit className="w-3.5 h-3.5" /> Editable document
                      </button>
                      <button
                        onClick={() => setReadMode("pdf")}
                        disabled={!pdfRenderSrc}
                        className={cn(
                          "px-3 py-1.5 rounded-md text-[11.5px] font-bold transition-colors flex items-center gap-1.5",
                          readMode === "pdf" ? "bg-white text-blue-700 shadow-sm" : "text-gray-500 hover:text-gray-700",
                          !pdfRenderSrc && "opacity-40 cursor-not-allowed"
                        )}
                      >
                        <FileText className="w-3.5 h-3.5" /> Original PDF
                      </button>
                    </div>
                    {readMode === "doc" && docxDownload && (
                      <a
                        href={`data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${docxDownload}`}
                        download={`${(activeTitle ?? "paper").replace(/[^\w\s-]/g, "").slice(0, 60)}.docx`}
                        className="flex items-center gap-1 text-[11px] font-bold px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-500 hover:text-blue-700 hover:border-blue-300 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" /> Word file
                      </a>
                    )}
                    {readMode === "doc" && docMeta && !annotationFullscreen && (
                      <span className="text-[10.5px] text-gray-400 font-semibold">
                        {docMeta.words.toLocaleString()} words · {docMeta.figures} figures · {docMeta.tables} tables kept
                      </span>
                    )}
                  </div>

                  {readMode === "doc" ? (
                    docBusy ? (
                      <div className="py-16 flex flex-col items-center gap-3">
                        <LensIcon className="w-8 h-8 text-blue-500" />
                        <p className="text-sm font-semibold text-gray-600">Converting the PDF into an editable document…</p>
                        <p className="text-xs text-gray-400 max-w-sm text-center">
                          Rebuilding the layout — headings, tables and every figure — so you can highlight, note and edit it like a Word file.
                        </p>
                      </div>
                    ) : docFailed ? (
                      <div className="py-10 flex flex-col items-center gap-3">
                        <p className="text-sm font-semibold text-gray-600 text-center">
                          The editable conversion failed — the source was slow or unavailable.
                        </p>
                        <div className="flex items-center gap-2 flex-wrap justify-center">
                          <button
                            onClick={() => {
                              setDocFailed(false);
                              setConvertAttempt((a) => a + 1);
                            }}
                            className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold px-4 py-2 rounded-lg"
                          >
                            Retry conversion
                          </button>
                          <button
                            onClick={() => setReadMode("pdf")}
                            className="border border-gray-200 hover:border-blue-300 text-gray-600 hover:text-blue-700 text-xs font-bold px-4 py-2 rounded-lg transition-colors"
                          >
                            Read the original PDF instead
                          </button>
                        </div>
                      </div>
                    ) : docHtml ? (
                      /* the converted document — selectable, highlightable, and
                         editable (contentEditable) with figures inline.

                         IMPORTANT: the content is managed IMPERATIVELY (an
                         effect sets innerHTML when the source html changes).
                         dangerouslySetInnerHTML made React re-assign
                         innerHTML on EVERY re-render (annotation added,
                         drawer opened…), which wiped the highlight marks the
                         sync effect had just painted into the live DOM. With
                         no React-owned children, our marks, section-summary
                         pills and AI insertions are safe. */
                      <div
                        ref={readingRef}
                        contentEditable={editing}
                        suppressContentEditableWarning
                        spellCheck={false}
                        onInput={(e) => {
                          /* user typed in edit mode → snapshot the html (marks
                             stripped) so React never re-renders away their work */
                          if (!editing) return;
                          const el = e.currentTarget as HTMLElement;
                          docEditSnapshot.current = el.innerHTML;
                        }}
                        onBlur={(e) => {
                          if (editing) setDocEditedHtml(e.currentTarget.innerHTML);
                        }}
                        className={cn(
                          "paper-doc select-text",
                          editing && "bg-amber-50/40 border border-amber-200 rounded-xl p-4 outline-none focus:border-amber-400"
                        )}
                        key={editing ? "editing-mode" : docEditedHtml ? "edited" : "fresh"}
                      />
                    ) : null
                  ) : pdfRenderSrc ? (
                    <div ref={pdfLayerRef}>
                      <PdfReader
                        src={pdfRenderSrc}
                        annotations={annotations.map((a) => ({ id: a.id, quote: a.quote, color: a.color, note: a.note }))}
                        highlightsVisible={highlightsVisible}
                        onToggleHighlights={() => setHighlightsVisible((v) => !v)}
                        onMarkClick={(annId, x, y) => {
                          const ann = annotations.find((a) => a.id === annId);
                          if (!ann) return;
                          setNoteFor(ann.quote);
                          setNewNote(ann.note);
                          setColor(ann.color);
                          setEditingAnnId(ann.id);
                          setAiPanel(null);
                          window.setTimeout(() => {
                            setSelection(null);
                            setNoteAnchor({ x: x + 60, y });
                          }, 0);
                        }}
                        onSelection={(t) => {
                          /* position the floating toolbar right above the
                             real selection rect */
                          const sel = window.getSelection();
                          const rect = sel?.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
                          setSelection({
                            text: t,
                            x: rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
                            y: rect ? rect.top : 120,
                          });
                        }}
                        onTextExtracted={(text) => setPaperText(text.replace(/\s+/g, " ").trim())}
                        jumpRequest={jumpRequest}
                      />
                    </div>
                  ) : null}
                </>
              ) : editing ? (
                <>
                  <p className="text-[11px] font-bold text-amber-600 uppercase tracking-wide mb-2">
                    Edit mode — copy, paste and rework the text
                  </p>
                  <textarea
                    value={activeBody}
                    onChange={(e) => {
                      if (upload) setUpload({ ...upload, text: e.target.value });
                      else setPaperText(e.target.value);
                    }}
                    className="w-full min-h-[420px] bg-amber-50/40 border border-amber-200 rounded-xl p-4 text-[14px] leading-[1.85] text-gray-700 font-serif-epi outline-none focus:border-amber-400 resize-y"
                    aria-label="Editable paper text"
                  />
                </>
              ) : (
                <>
                  <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wide mb-3">
                    {upload ? "Uploaded document" : "Abstract"}
                  </p>
                  <div
                    ref={readingRef}
                    className="text-[14.5px] leading-[1.95] text-gray-700 font-serif-epi select-text"
                  >
                    {renderedSegments.map((seg, i) =>
                      seg.ann ? (
                        <mark
                          key={i}
                          className={cn("rounded px-0.5 cursor-pointer", hlStyle(seg.ann.color).markClass)}
                          title={seg.ann.note ? `Your note: ${seg.ann.note}` : hlStyle(seg.ann.color).label}
                        >
                          {seg.text}
                        </mark>
                      ) : (
                        <span key={i} className="whitespace-pre-wrap">{seg.text}</span>
                      )
                    )}
                  </div>
                  {activePaper && !isOpenAccess && !upload && (
                    <p className="text-[12px] text-gray-400 italic mt-4 border-t border-gray-100 pt-3">
                      This paper is paywalled — you&apos;re reading the abstract. Upload the
                      PDF from your library to annotate the full text.
                    </p>
                  )}
                  {activePaper && isOpenAccess && !pdfLink && (
                    <p className="text-[12px] text-gray-400 italic mt-4 border-t border-gray-100 pt-3">
                      No open-access PDF link could be found for this record — showing
                      the abstract.
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* floating icon rail + drawers (hidden in focus mode) */}
      {rail}
      {notesDrawer}
      {aiDrawer}
      {contextMenu}

      {/* exit-focus floating button (focus mode hides every tool) */}
      {focusMode && activeTitle && (
        <button
          onClick={() => setFocusMode(false)}
          className="fixed bottom-5 right-5 z-[57] flex items-center gap-2 bg-gray-900/90 hover:bg-gray-900 text-white text-xs font-bold px-4 py-2.5 rounded-full shadow-2xl transition-colors"
        >
          <Focus className="w-4 h-4" /> Exit focus mode
        </button>
      )}

      {/* floating selection toolbar — clamped so it's always fully visible */}
      {selection && (
        <div
          data-sel-toolbar
          className="fixed z-50"
          style={{
            left: Math.min(Math.max(selection.x, 150), window.innerWidth - 150),
            top: Math.min(Math.max(selection.y - 12, 64), window.innerHeight - 60),
          }}
        >
          <div className="flex items-center gap-0.5 bg-gray-900/95 backdrop-blur rounded-xl shadow-2xl px-2 py-1.5 epi-fade-up -translate-x-1/2">
            {HL_COLOR_KEYS.map((c) => (
              <button
                key={c}
                onClick={() => addHighlight(c)}
                title={`Highlight — ${HL_COLORS[c].label}`}
                aria-label={`Highlight ${HL_COLORS[c].label}`}
                className="w-6 h-6 rounded-full border-2 border-white/40 hover:scale-110 transition-transform"
                style={{ background: HL_COLORS[c].chip }}
              />
            ))}
            <span className="w-px h-5 bg-white/20 mx-1" />
            <button
              onClick={() => {
                setColor("yellow");
                setNoteFor(selection.text);
                setNoteAnchor({ x: selection.x, y: selection.y });
                setEditingAnnId(null);
              }}
              className="flex items-center gap-1 text-[11px] font-bold text-white hover:text-blue-300 px-2 py-1"
              title="Attach a note to this passage (N)"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" /> Note
            </button>
            <button
              onClick={() => {
                /* inline AI panel right at the selection (not the side chat) */
                setAiPanel({ quote: selection.text, x: selection.x, y: selection.y });
                setAiPanelInput("");
                setSelection(null);
                setNoteFor(null);
              }}
              className="flex items-center gap-1 text-[11px] font-bold text-white hover:text-blue-300 px-2 py-1"
              title="Ask the AI about this passage — opens right here (A)"
            >
              <Sparkles className="w-3.5 h-3.5" /> Ask AI
            </button>
            <button
              onClick={() => {
                void navigator.clipboard.writeText(selection.text);
                toast({ title: "Copied" });
                setSelection(null);
              }}
              className="flex items-center gap-1 text-[11px] font-bold text-white hover:text-blue-300 px-2 py-1"
              title="Copy the selected text (C)"
            >
              <Copy className="w-3.5 h-3.5" /> Copy
            </button>
          </div>
        </div>
      )}

      {/* floating note editor — anchored to the passage (selection or mark) */}
      {noteFor && (noteAnchor || selection) && (
        <div
          data-note-editor
          className="fixed z-50 w-[320px] max-w-[calc(100vw-24px)]"
          style={{
            left: Math.min(
              Math.max((noteAnchor ?? selection!).x, 170),
              window.innerWidth - 170
            ),
            top: Math.min(Math.max((noteAnchor ?? selection!).y - 8, 64), window.innerHeight - 140),
          }}
        >
          <div className="bg-white border border-blue-200 rounded-xl shadow-2xl p-3.5 epi-fade-up -translate-x-1/2">
            <div className="flex items-start justify-between gap-2 mb-2">
              <p className="text-[11px] font-serif-epi italic text-blue-800 leading-snug line-clamp-3">
                “{noteFor.slice(0, 140)}{noteFor.length > 140 ? "…" : ""}”
              </p>
              <button
                onClick={() => {
                  setNoteFor(null);
                  setNewNote("");
                  setEditingAnnId(null);
                  setNoteAnchor(null);
                }}
                className="text-gray-300 hover:text-gray-600 shrink-0"
                aria-label="Close note editor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              rows={3}
              autoFocus
              placeholder="Your note — why does this passage matter?"
              className="w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-[13px] text-gray-700 outline-none focus:border-blue-400 resize-none"
              aria-label="Note for the selected passage"
            />
            <div className="flex items-center gap-1.5 flex-wrap mt-2">
              {HL_COLOR_KEYS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  title={HL_COLORS[c].label}
                  aria-label={`Highlight color: ${HL_COLORS[c].label}`}
                  className={cn(
                    "w-6 h-6 rounded-full border-2 transition-all",
                    color === c ? "border-gray-700 scale-110" : "border-white"
                  )}
                  style={{ background: HL_COLORS[c].chip }}
                />
              ))}
              <div className="ml-auto flex items-center gap-1.5">
                {editingAnnId && (
                  <button
                    onClick={deleteAnnotationEdit}
                    className="flex items-center gap-1 border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-bold px-2.5 py-1.5 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                )}
                <button
                  onClick={saveAnnotationEdit}
                  className="flex items-center gap-1 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-bold px-3 py-1.5 rounded-lg transition-colors"
                >
                  <Check className="w-3.5 h-3.5" /> {editingAnnId ? "Update" : "Save"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* inline AI panel — appears AT the selection, hides when not used */}
      {aiPanel && (
        <div
          data-ai-panel
          className="fixed z-50 w-[380px] max-w-[calc(100vw-24px)]"
          style={{
            left: Math.min(Math.max(aiPanel.x, 200), window.innerWidth - 200),
            top: Math.min(Math.max(aiPanel.y - 8, 64), window.innerHeight - 220),
          }}
        >
          <div className="bg-white border border-blue-200 rounded-xl shadow-2xl overflow-hidden epi-fade-up -translate-x-1/2">
            <div className="flex items-center gap-2 px-3.5 py-2 border-b border-gray-100 bg-gradient-to-r from-blue-50 to-cyan-50">
              <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-blue-500 to-cyan-400 flex items-center justify-center shrink-0">
                <Sparkles className="w-3.5 h-3.5 text-white" />
              </span>
              <p className="text-[11.5px] font-bold text-gray-700">Ask about this passage</p>
              <button
                onClick={() => setAiPanel(null)}
                className="ml-auto text-gray-300 hover:text-gray-600"
                aria-label="Close AI panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-3.5 py-2 border-b border-gray-100">
              <p className="text-[11px] font-serif-epi italic text-blue-800 leading-snug line-clamp-2">
                “{aiPanel.quote.slice(0, 120)}{aiPanel.quote.length > 120 ? "…" : ""}”
              </p>
            </div>
            <div className="px-3.5 py-3 space-y-2">
              {/* AI develop-selection: transform the text and insert back */}
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">Develop with AI</p>
              <div className="grid grid-cols-4 gap-1.5">
                {([
                  ["expand", "Expand"],
                  ["simplify", "Simplify"],
                  ["rewrite", "Rewrite"],
                  ["critique", "Critique"],
                ] as const).map(([kind, label]) => (
                  <button
                    key={kind}
                    onClick={() => void runTransform(kind, aiPanel.quote)}
                    className={cn(
                      "text-[11px] font-bold rounded-lg px-1 py-1.5 border transition-colors",
                      aiTransform?.kind === kind && aiTransform.quote === aiPanel.quote
                        ? "bg-blue-600 border-blue-600 text-white"
                        : "bg-white border-blue-200 text-blue-700 hover:bg-blue-50"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {/* the finished transform → review + insert into the doc */}
              {transformResult && transformResult.quote === aiPanel.quote && (
                <div className="bg-green-50 border border-green-200 rounded-lg p-2.5 space-y-2 epi-fade-up">
                  <p className="text-[10px] font-bold text-green-700 uppercase tracking-wide">
                    AI {transformResult.kind} — review &amp; insert
                  </p>
                  <p className="text-[12px] text-gray-700 leading-relaxed max-h-40 overflow-y-auto">
                    {transformResult.text}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={insertTransformResult}
                      className="flex-1 flex items-center justify-center gap-1 bg-green-600 hover:bg-green-700 text-white text-[11px] font-bold py-1.5 rounded-lg transition-colors"
                    >
                      <ArrowDownToLine className="w-3.5 h-3.5" /> Insert into document
                    </button>
                    <button
                      onClick={() => setTransformResult(null)}
                      className="border border-gray-200 text-gray-500 hover:text-gray-700 text-[11px] font-bold px-2.5 py-1.5 rounded-lg transition-colors"
                    >
                      Discard
                    </button>
                  </div>
                </div>
              )}
              {aiTransform?.busy && aiTransform.quote === aiPanel.quote && (
                <div className="flex items-center gap-2 text-[12px] text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" /> Developing the passage…
                </div>
              )}
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide pt-1">Ask about it</p>
              {(["Explain this passage simply", "Why does it matter?", "Find related concepts in the paper"] as const).map(
                (q) => (
                  <button
                    key={q}
                    onClick={() => {
                      void askAI(`${q}: "${aiPanel.quote}"`, aiPanel.quote);
                      setDrawer("ai");
                      setAiPanel(null);
                    }}
                    className="w-full text-left text-[11.5px] font-semibold text-blue-700 bg-blue-50 border border-blue-100 rounded-lg px-3 py-1.5 hover:bg-blue-100 transition-colors"
                  >
                    {q}
                  </button>
                )
              )}
              <div className="flex items-center gap-1.5">
                <input
                  value={aiPanelInput}
                  onChange={(e) => setAiPanelInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && aiPanelInput.trim()) {
                      void askAI(`${aiPanelInput.trim()} — regarding: "${aiPanel.quote}"`, aiPanel.quote);
                      setDrawer("ai");
                      setAiPanel(null);
                    }
                  }}
                  placeholder="Ask something else…"
                  className="flex-1 bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 text-[12px] outline-none focus:border-blue-400"
                  aria-label="Custom question about the passage"
                />
                <button
                  onClick={() => {
                    if (!aiPanelInput.trim()) return;
                    void askAI(`${aiPanelInput.trim()} — regarding: "${aiPanel.quote}"`, aiPanel.quote);
                    setDrawer("ai");
                    setAiPanel(null);
                  }}
                  className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg p-2 transition-colors"
                  aria-label="Send question"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-[10px] text-gray-400 leading-snug">
                Answers appear in the AI assistant drawer ({drawer === "ai" ? "open on the right" : "click the Sparkles icon"}).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}