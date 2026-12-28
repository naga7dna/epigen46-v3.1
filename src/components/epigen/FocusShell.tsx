"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Bot,
  Boxes,
  ClipboardList,
  Columns3,
  LayoutGrid,
  Lightbulb,
  Loader2,
  LogOut,
  Map as MapIcon,
  Network,
  PenLine,
  Search,
  TrendingUp,
} from "lucide-react";
import { useEpigenStore } from "@/lib/store";
import type { ViewKind } from "@/lib/types";
import ComparePapersView from "./ComparePapersView";
import DesignView from "./DesignView";
import AgentView from "./AgentView";

/**
 * FocusShell — standalone page for the THREE power apps only (Req 3):
 * Compare Papers · Research Agent · Pipeline Designer. No sidebar — but the
 * user can still reach any workspace tab from the tab strip below the
 * header (jumps into the CONNECTED workspace on that tab), and can go back
 * home at any time. Standalone apps are never a dead end.
 */

const META: Record<string, { title: string; sub: string }> = {
  "compare-papers": { title: "Compare Papers", sub: "AI comparison tables — from a prompt or your saved papers" },
  agent: { title: "Research Agent", sub: "Pip — one goal, full run" },
  design: { title: "Pipeline Designer", sub: "Drag, connect, run, export" },
};

/* the connected workspace is always reachable from a standalone app */
const WORKSPACE_TABS: { key: ViewKind; label: string; icon: React.ElementType }[] = [
  { key: "topic-map", label: "Topic Map", icon: MapIcon },
  { key: "search-papers", label: "Search", icon: Search },
  { key: "related-papers", label: "Related", icon: Network },
  { key: "brainstorm", label: "Brainstorm", icon: Lightbulb },
  { key: "trends", label: "Trends", icon: TrendingUp },
  { key: "review", label: "Review", icon: ClipboardList },
  { key: "write", label: "Write", icon: PenLine },
];

export default function FocusShell() {
  const focusView = useEpigenStore((s) => s.focusView);
  const closeFocusView = useEpigenStore((s) => s.closeFocusView);
  const setView = useEpigenStore((s) => s.setView);
  const user = useEpigenStore((s) => s.user);
  const refreshAuth = useEpigenStore((s) => s.refreshAuth);
  const setProject = useEpigenStore((s) => s.setProject);
  const setSavedPapers = useEpigenStore((s) => s.setSavedPapers);
  const setNotesCount = useEpigenStore((s) => s.setNotesCount);
  const [signingOut, setSigningOut] = useState(false);

  /* load project state (saved papers, counts) on mount — compare & agent
     read the saved library */
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/project");
        const data = await res.json();
        if (data.project) setProject(data.project);
        if (data.savedPapers) setSavedPapers(data.savedPapers);
        if (data.notesCount !== undefined) setNotesCount(data.notesCount);
      } catch {
        /* offline is fine */
      }
    })();
  }, [setProject, setSavedPapers, setNotesCount]);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    }
    await refreshAuth();
    setSigningOut(false);
    closeFocusView();
  }

  if (!focusView) return null;
  const meta = META[focusView] ?? { title: "epigen46", sub: "" };

  return (
    <div className="h-screen flex flex-col bg-[#F9FAFB] font-sans-epi overflow-hidden">
      {/* slim standalone header */}
      <header className="h-14 shrink-0 border-b border-gray-200 bg-white flex items-center justify-between px-4 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={closeFocusView}
            className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-500 hover:text-[#2563EB] transition-colors shrink-0"
            aria-label="Back to home"
          >
            <ArrowLeft className="w-4 h-4" /> Home
          </button>
          <span className="w-px h-5 bg-gray-200 shrink-0" aria-hidden />
          <div className="min-w-0 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
              {focusView === "compare-papers" ? (
                <Columns3 className="w-3.5 h-3.5 text-blue-600" />
              ) : focusView === "agent" ? (
                <Bot className="w-3.5 h-3.5 text-blue-600" />
              ) : (
                <Boxes className="w-3.5 h-3.5 text-blue-600" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-gray-900 leading-tight truncate">{meta.title}</p>
              <p className="text-[10.5px] text-gray-400 leading-tight truncate hidden sm:block">{meta.sub}</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              const v = focusView as ViewKind;
              closeFocusView();
              setView(v);
            }}
            className="flex items-center gap-1.5 text-[12px] font-semibold text-gray-500 hover:text-gray-900 border border-gray-200 hover:border-gray-300 rounded-full px-3 py-1.5 transition-colors"
            title="Open this app inside the full workspace"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">In workspace</span>
          </button>
          {user ? (
            <button
              onClick={() => void signOut()}
              className="flex items-center gap-1.5 text-[12px] font-semibold text-gray-400 hover:text-red-500 transition-colors px-2 py-1.5"
            >
              {signingOut ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Sign out</span>
            </button>
          ) : null}
        </div>
      </header>

      {/* in-page access to every workspace tab (Req 3): jumping here opens
          the CONNECTED workspace on that tab */}
      <div className="h-11 shrink-0 border-b border-gray-200 bg-white/80 backdrop-blur flex items-center gap-1 px-3 overflow-x-auto epi-scroll">
        <span className="text-[10.5px] font-bold text-gray-400 uppercase tracking-wider mr-1.5 shrink-0 hidden sm:inline">
          Workspace
        </span>
        {WORKSPACE_TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              onClick={() => {
                closeFocusView();
                setView(t.key);
              }}
              className="flex items-center gap-1.5 text-[12px] font-semibold text-gray-500 hover:text-[#2563EB] hover:bg-blue-50 rounded-lg px-2.5 py-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
        <span className="w-px h-5 bg-gray-200 mx-1 shrink-0" aria-hidden />
        {(["compare-papers", "agent", "design"] as const)
          .filter((k) => k !== focusView)
          .map((k) => (
            <button
              key={k}
              onClick={() => useEpigenStore.getState().openFocusView(k)}
              className="flex items-center gap-1.5 text-[12px] font-semibold text-blue-600 hover:bg-blue-50 rounded-lg px-2.5 py-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              {k === "compare-papers" ? <Columns3 className="w-3.5 h-3.5" /> : k === "agent" ? <Bot className="w-3.5 h-3.5" /> : <Boxes className="w-3.5 h-3.5" />}
              {META[k].title}
            </button>
          ))}
      </div>

      {/* the ONE app, nothing else */}
      <main className="flex-1 min-h-0 flex flex-col">
        {focusView === "compare-papers" && <ComparePapersView />}
        {focusView === "agent" && <AgentView />}
        {focusView === "design" && <DesignView />}
      </main>
    </div>
  );
}
