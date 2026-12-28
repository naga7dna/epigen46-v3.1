"use client";

import { useEffect, useState } from "react";
import { useEpigenStore } from "@/lib/store";
import LandingPage from "@/components/epigen/LandingPage";
import AppShell from "@/components/epigen/AppShell";
import FocusShell from "@/components/epigen/FocusShell";
import LoginGate from "@/components/epigen/LoginGate";
import GuidedDemo from "@/components/epigen/GuidedDemo";
import PaperDetailsModal from "@/components/epigen/PaperDetailsModal";
import { Loader2 } from "lucide-react";

export default function Home() {
  const view = useEpigenStore((s) => s.view);
  const focusView = useEpigenStore((s) => s.focusView);
  const refreshAuth = useEpigenStore((s) => s.refreshAuth);
  const [checking, setChecking] = useState(true);

  /* session check on first load — guests go straight to the landing page;
     the login gate (LoginGate) only appears when they trigger a research
     action like search / compare / agent */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await refreshAuth();
      if (!cancelled) setChecking(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshAuth]);

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#070B14]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-500 to-teal-400 flex items-center justify-center text-white font-bold shadow-lg">
            e
          </div>
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading epigen46 v3…
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* a focused tool page (e.g. Compare Papers alone) takes priority */}
      {focusView ? (
        <FocusShell />
      ) : view === "landing" ? (
        <LandingPage />
      ) : (
        <AppShell />
      )}
      <PaperDetailsModal />
      <LoginGate />
      <GuidedDemo />
    </>
  );
}
