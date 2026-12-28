"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Compass,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useEpigenStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * LoginGate — modern split-screen sign-in / sign-up.
 * The app opens without login; when a guest triggers a research action
 * (search, compare, agent…) this dialog asks them to sign in or create an
 * account — with a one-tap "continue as guest" that runs the action.
 *
 * On sign-in the peacock demo tour opens with Pip's welcome (first step);
 * on sign-up the tour always opens. If the gate was opened BY an action
 * (e.g. a search), that action runs instead — the user asked for it.
 */

const PERKS = [
  { title: "Unlimited projects", desc: "Papers, notes, documents & pipelines — kept separate per project." },
  { title: "Everything saves", desc: "Screening decisions, tables and drafts sync across sessions." },
  { title: "6+ AI models on tap", desc: "GLM + Groq with automatic rate-limit switching." },
];

export default function LoginGate() {
  const loginGate = useEpigenStore((s) => s.loginGate);
  const closeLoginGate = useEpigenStore((s) => s.closeLoginGate);
  const refreshAuth = useEpigenStore((s) => s.refreshAuth);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!loginGate.open) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${mode === "signin" ? "login" : "signup"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Try again.");
        setBusy(false);
        return;
      }
      await refreshAuth();
      closeLoginGate(false);
      if (mode === "signin") {
        /* the gate was opened BY an action → run it; a plain sign-in opens
         * the peacock welcome demo (first step greets the user) */
        if (loginGate.retry) {
          loginGate.retry();
        } else {
          window.dispatchEvent(new Event("epigen46:welcome-login"));
        }
      } else {
        /* brand-new account → straight into the welcome demo */
        window.dispatchEvent(new Event("epigen46:welcome-login"));
      }
      setBusy(false);
    } catch {
      setError("Network error — please try again.");
      setBusy(false);
    }
  }

  function guest() {
    closeLoginGate(true);
    loginGate.retry?.();
  }

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-[#04222B]/80 backdrop-blur-md p-4"
      role="dialog"
      aria-label="Sign in to continue"
      onClick={(e) => e.target === e.currentTarget && closeLoginGate(false)}
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="w-full max-w-4xl overflow-hidden rounded-3xl shadow-[0_32px_100px_-20px_rgba(0,0,0,0.8)] flex flex-col md:flex-row max-h-[92vh]"
      >
        {/* ---------------- left: branding panel ---------------- */}
        <div className="relative hidden md:flex w-[44%] bg-[#04222B] p-8 flex-col overflow-hidden">
          <div
            aria-hidden
            className="absolute inset-0 bg-[radial-gradient(500px_300px_at_90%_-10%,rgba(45,212,191,0.28),transparent_60%),radial-gradient(400px_300px_at_-10%_110%,rgba(37,99,235,0.35),transparent_60%)]"
          />
          {/* animated dots */}
          <div aria-hidden className="absolute inset-0 opacity-40">
            {[...Array(5)].map((_, i) => (
              <motion.span
                key={i}
                className="absolute w-1.5 h-1.5 rounded-full bg-teal-300/60"
                style={{ left: `${12 + i * 18}%`, top: `${68 + (i % 3) * 8}%` }}
                animate={{ y: [0, -10, 0], opacity: [0.25, 0.9, 0.25] }}
                transition={{ repeat: Infinity, duration: 2.6, delay: i * 0.35 }}
              />
            ))}
          </div>

          <div className="relative flex items-center gap-2">
            <img src="/epigen46-logo-dark.png" alt="epigen46" className="h-8 w-auto" />
            <span className="text-[10px] font-bold text-teal-300/80 uppercase tracking-widest mt-0.5">v2</span>
          </div>

          <div className="relative mt-10 mb-8">
            <h2 className="text-[26px] leading-tight font-semibold text-white mb-3">
              {mode === "signin" ? (
                <>
                  Welcome back to{" "}
                  <span className="font-serif-epi italic text-teal-300">your research desk</span>
                </>
              ) : (
                <>
                  Start researching in{" "}
                  <span className="font-serif-epi italic text-teal-300">seconds</span>
                </>
              )}
            </h2>
            <p className="text-[13px] text-teal-100/60 leading-relaxed">
              Find → Review → Write, with an autonomous research agent and pipeline
              designer on top. One workspace, every step connected.
            </p>
          </div>

          <div className="relative mt-auto space-y-4">
            {PERKS.map((p, i) => (
              <motion.div
                key={p.title}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.15 + i * 0.1 }}
                className="flex items-start gap-3"
              >
                <span className="w-6 h-6 rounded-lg bg-teal-400/15 border border-teal-300/25 flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-3 h-3 text-teal-300" />
                </span>
                <div>
                  <p className="text-[12.5px] font-bold text-white/90">{p.title}</p>
                  <p className="text-[11px] text-teal-100/50 leading-snug">{p.desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        {/* ---------------- right: form panel ---------------- */}
        <div className="relative flex-1 bg-white p-7 sm:p-9 overflow-y-auto epi-scroll">
          {/* mobile logo */}
          <div className="md:hidden flex items-center gap-2 mb-5">
            <img src="/epigen46-logo.png" alt="epigen46" className="h-7 w-auto" />
          </div>

          <div className="mb-5">
            <span className="inline-flex w-11 h-11 rounded-2xl bg-gradient-to-br from-[#2563EB] to-violet-500 items-center justify-center shadow-lg shadow-blue-600/25 mb-4">
              <Lock className="w-5 h-5 text-white" />
            </span>
            <h2 className="text-xl font-bold text-gray-900">
              {mode === "signin" ? "Sign in" : "Create your account"}
            </h2>
            {loginGate.reason && (
              <p className="text-[12.5px] text-gray-500 mt-1.5 flex items-start gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                {loginGate.reason}
              </p>
            )}
          </div>

          {/* segmented tabs */}
          <div className="grid grid-cols-2 gap-1 bg-gray-100 border border-gray-200 rounded-xl p-1 mb-5" role="tablist">
            {(["signin", "signup"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => {
                  setMode(m);
                  setError(null);
                }}
                className={cn(
                  "py-2 rounded-lg text-[13px] font-bold transition-all",
                  mode === m ? "bg-white text-[#2563EB] shadow" : "text-gray-400 hover:text-gray-600"
                )}
              >
                {m === "signin" ? "Sign in" : "Sign up"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-3.5">
            <div>
              <label htmlFor="gate-username" className="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5">
                Username
              </label>
              <input
                id="gate-username"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. researcher01"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 transition-all"
                required
              />
            </div>
            <div>
              <label htmlFor="gate-password" className="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5">
                Password
              </label>
              <input
                id="gate-password"
                type="password"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:bg-white focus:border-[#2563EB] focus:ring-2 focus:ring-blue-100 transition-all"
                required
              />
            </div>

            {error && (
              <div role="alert" className="text-xs bg-red-50 border border-red-200 text-red-600 rounded-xl px-3 py-2.5">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white font-bold text-sm rounded-xl py-3 transition-all shadow-lg shadow-blue-600/25 flex items-center justify-center gap-2"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {mode === "signin" ? "Signing in…" : "Creating account…"}
                </>
              ) : (
                <>
                  {mode === "signin" ? "Sign in" : "Create account"}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* divider + guest */}
          <div className="flex items-center gap-2.5 my-4">
            <span className="flex-1 h-px bg-gray-200" />
            <span className="text-[10px] font-bold text-gray-300 uppercase tracking-widest">or</span>
            <span className="flex-1 h-px bg-gray-200" />
          </div>
          <button
            onClick={guest}
            className="w-full border border-gray-200 hover:border-[#2563EB] hover:bg-blue-50/50 text-gray-700 text-sm font-bold rounded-xl py-2.5 flex items-center justify-center gap-2 transition-colors"
          >
            <Compass className="w-4 h-4 text-[#2563EB]" /> Continue as guest
          </button>

          <p className="text-[11px] text-gray-400 mt-4 text-center leading-snug flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            Guests run live searches; projects & saving are kept for accounts.
          </p>

          <button
            onClick={() => closeLoginGate(false)}
            className="mx-auto mt-3 flex items-center gap-1 text-[12px] font-semibold text-gray-400 hover:text-gray-700 transition-colors"
          >
            Maybe later <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </motion.div>
    </div>
  );
}
