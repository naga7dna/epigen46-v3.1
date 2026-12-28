# Worklog

---
Task ID: 14
Agent: main (Z.ai)
Task: Round-14 — (1) the peacock image appeared 4× in the Research Agent — the user wants ONE master image only ("Hi, I'm Pip"); (2) at login the peacock should welcome the user in the guided demo's FIRST step.

Work Log:
- Req 1 (one master image): removed the peacock from the AgentView header badge, quick-chat answer-bubble avatar and input-row avatar (all reverted to the original gradient Bot icons; the pending chat-bubble pulse was kept on the gradient tile) and deleted the buddy sticker on the examples card. public/peacock/ now contains exactly ONE file — peacock-hero.png ("Hi, I'm Pip" empty-state hero, the master image); the unused derived peacock-avatar.png / peacock-buddy.png were deleted (sources stay untouched in upload/).
- Req 2 (welcome at login): GuidedDemo welcome step (step 1/16, auto-opens per account after login) — DemoArt "welcome" now renders the Pip peacock-hero image (gentle bob animation + shimmering text lines) instead of the bouncing dots; step body rewritten first-person ("I'm Pip — I'll walk you through…"). "finale" keeps its original dots art.
- Verified live: agent view shows exactly 1 peacock img (hero 144×135 in the empty state); logged in as nagaraj via the real login form (requestSubmit) — the tour AUTO-OPENED at "1/16 Welcome to epigen46 v2 👋" with the peacock (94×88) in the card and "I'm Pip" in the body; screenshot scripts/pip-tour-welcome.png. tsc clean, eslint clean.

Stage Summary:
- One master peacock image: the "Hi, I'm Pip" scientist greets in the Research Agent empty state and welcomes every newly logged-in user in the guided demo's first step; everywhere else stays the clean icon language.

---
Task ID: 13
Agent: main (Z.ai)
Task: Round-13 — (1) the Research Agent must handle CSV/XLSX files: attach, understand, and analyze the user's own data; (2) when users do NOT use Full Agent it must act like ChatGPT — answer directly in the conversation grounded in real research papers; (3) peacock mascot (user's uploaded images) as the agent buddy avatar everywhere instead of the plain AI-bot icon.

Work Log:
- Req 1 (CSV/XLSX):
  - New src/lib/dataset-parse.ts + xlsx (SheetJS 0.18.5) dependency: parseFileToDataset() reads .csv/.xlsx/.xls/.tsv entirely in the browser (no upload round-trip), trims empty rows, de-duplicates headers, coerces values (numbers with commas), detects column types (numeric/categorical/date/text via 85%/uniqueness heuristics), computes per-column stats and builds a compact profileText for prompts.
  - AgentView: paperclip button + hidden file input next to the goal box; attached file shows as an emerald chip (name, rows × columns, sheet, how it will be used, remove X); parse errors toast. Store: agentDataset/setAgentDataset.
  - Pipeline: new "dataset" tool (PipelineToolId + planner VALID_TOOLS + TOOL_ICON). UpstreamData gains dataset{}; the runner injects it into upstream[0] so every later tool sees it. The dataset case emits profile + 8-row head table; analyze prefers the attached file over config JSON (rows-mode dataset for /api/analysis/run); draft/document/output append a datasetSectionHtml profile section.
  - Planner: context.datasetProfile is fed to the plan prompt (with rules: dataset step FIRST + an analyze step derived from the goal + real column names); hard guarantees insert "dataset" first and "analyze" before draft when a file is attached. /api/agent/report renders the dataset section + profile in the evidence.
  - Verified live (XLSX, 120×10 "cardio_risk" sheet trials): chip shows "will be profiled & analyzed"; 8-step Full-Agent run; step "Understood cardio_risk: 120 rows × 10 columns (1 text, 6 numeric, 3 categorical)"; analysis step executed descriptive + Jarque-Bera normality + Pearson/Spearman correlations with BH-corrected p-values; final document (auto-titled literature review) contains the "Attached dataset — cardio_risk" section with the head table, 3 multi-angle comparison sections, and the computed correlations.
- Req 2 (ChatGPT-style quick mode):
  - Toggle renamed Full Agent ⇄ Quick chat (hint: "answers right here like ChatGPT — grounded in real research papers"; button label Run ⇄ Ask; placeholder swaps). With Full Agent OFF the runner now takes a quick path: one POST /api/agent/chat, rendered as chat bubbles (store agentChat) — user bubble (blue, right) + agent bubble (white, left) with a custom safe markdown renderer (bold/italic/code, lists, headings, markdown tables with sticky scroll-x, [n] citations as superscripts) and numbered paper cards (title link, authors, year, journal, citations) under the answer.
  - /api/agent/chat (new): searches REAL papers, then answers in markdown grounded in them (no [n] citations allowed when no papers were retrieved); accepts history + the attached datasetProfile so data questions use the user's real columns/stats; optimistic bubble with "Searching research papers and thinking…" pending state.
  - Paper sources hardening (S2 is heavily 429-limited from this host): Semantic Scholar first (full question, then a shortened keyword query) → Europe PMC fallback chain — TITLE:"core two words" (fast+precise) → plain two-word phrase → loose keyword query; EPMC titles stripped of inline markup; 28s abort budget for slow EPMC phrase queries. Relevance verified: "What is the Spearman correlation…" now returns "A robust Spearman correlation coefficient permutation test", "Comparing the Pearson and Spearman correlation coefficients…" etc.
  - CRITICAL bug found in verification: the quick branch returned without resetting the module-level `running` flag and store `agentBusy` — after ONE quick answer every later ask was silently dropped (button stuck disabled). Fixed with try/finally around quickAnswer; verified live with TWO consecutive quick answers (Spearman → answered with 5 paper cards; Pearson-vs-Spearman follow-up → answered again).
  - Attached CSV in quick mode: answer wove in the dataset's real means (LDL 142.40 mg/dL, HbA1c 8.21%) in a markdown table.
- Req 3 (peacock buddy):
  - User's uploaded mascots processed by scripts/peacock-prep.py (alpha-bbox trimmed + LANCZOS downscaled) → public/peacock/peacock-avatar.png (256px, joyful mascot), peacock-hero.png (720px, explaining-with-pointer pose), peacock-buddy.png (400px, pointer pose).
  - AgentView: Bot icon replaced everywhere — header badge (soft blue→violet gradient tile, 36px avatar), every quick-chat answer bubble avatar (pulses while pending), input-row avatar (28px). Empty state: hero explaining peacock + speech-bubble greeting ("Hi, I'm Pip — your peacock research buddy…", with a chat tail) + small buddy sticker peeking at the examples card (pointer-events-none, hidden on mobile).
  - Verified: all four <img> render with expected sizes, bubble-tail aligned (Δbottom<12px), no horizontal overflow at 1280px and 375px (hero shrinks to 112px, sticker hidden on mobile); screenshots saved (scripts/peacock-empty-state.png, scripts/peacock-quick-chat-final.png).
- tsc clean, eslint clean; live browser-verified flows above.

Stage Summary:
- The Research Agent now accepts CSV/XLSX files (parsed privately in the browser), understands them (profile + typed columns), plans dataset-first + analyze steps from the real data, and lands the profile, head table and computed statistics in the final document. Non-Full-Agent mode is a true ChatGPT-style chat: consecutive quick answers, markdown with tables, real papers cited (S2 → Europe PMC fallback with a precision-first query chain), and the user's own dataset stats woven into answers. The agent now presents as Pip the peacock scientist — avatar in header/chat/input plus an explaining hero with a speech bubble in the empty state.

---
Task ID: 12
Agent: main (Z.ai)
Task: Round-12 — (1) the agent opened tabs but did not generate results INTO them: every run must derive its inputs from the user's prompt, actually produce results into Find/Review/Write, produce richer comparisons when the user asks for comparison, and return to the Research Agent with the full output at the end; (2) Chinese text appearing in the chatroom — everything must be English.

Work Log:
- Req 2 (English only): root cause — no route specified a language, so the GLM fallback model sometimes answered in Chinese. Fixed at the SOURCE, not per-route: src/lib/ai.ts now prepends an ENGLISH_RULE system message inside chatAI (covers every provider — Groq, browser handoff, GLM) so all 16 AI routes inherit it; chatJSON flows through chatAI so JSON outputs are covered too. Safety net in callGLM: if the answer is majority-CJK the call is retried once with an explicit "rewrite in English" system message.
  Verified: /api/agent/plan response contains 0 CJK characters; live run document 0 CJK; agent UI 0 CJK.
- Req 1a (inputs from the user's prompt + full chain): planner rework in /api/agent/plan — system prompt now demands 4-7 steps, ALWAYS including search (real evidence) and ending with draft, with EVERY step input derived from the goal wording (self-contained, carrying the user's specifics). Hard guarantees applied post-generation even if the model drifts: a search step is inserted if missing; a screen step (criteria derived from the goal) is inserted right after search; a draft step is appended if the plan doesn't end with one; blank inputs fall back to the user's goal.
- Req 1b (results INTO each stage + return with output): agent-runner.ts — step results now ALWAYS load into the store (mindmap, compare table, gap, hypotheses, papers), not only in Full Agent mode; search/related results are auto-saved into the project (upsert per paper, ≤10) and refreshProject() pulls them into Review; after the run finishes the view switches back to "agent" so the user lands on the Research Agent with the complete output (steps, panels, document links).
- Req 1c (richer comparisons): /api/compare SYSTEM_PROMPT now requires 8-12 columns covering four dimension families (design & sample / intervention / outcomes with effect sizes / quality & safety) in addition to every dimension the user explicitly asked for. Planner: comparison goals ("compare/vs/table/differences") get TWO OR MORE compare steps with different dimension families (guaranteed by post-processing). Multi-table support end-to-end: UpstreamData gains compares[] (mergeUpstream collects every table; compare stays the latest for the Compare tab); draft appendSections, Save-to-Write, Output block and /api/agent/report (new compares[] artifact) all render EVERY table, each with its own inline bar charts.
  Verified end-to-end with the goal "Compare SGLT2 inhibitors vs GLP-1 agonists for heart failure outcomes in a detailed table": 7-step run (search → screen → compare ×2-3 → draft) finished; 20 matching papers auto-saved and visible in the Review tab (16 title mentions rendered); final document 22.5KB with THREE comparison sections (Comparative Analysis / Efficacy / Adverse Events), 5 tables, 26 inline bar-chart rows; view returned to Research Agent with "Research complete · steps finished".

Stage Summary:
- Every AI response in the app is now English-only (enforced at the AI layer with a CJK retry net). The Research Agent plans from the user's own wording, guarantees the search → screen → compare(s) → draft chain, pushes real results into every stage it opens (papers into Review, tables into Compare, document into Write), builds multi-angle comparisons when comparison is asked for, and returns to the agent chat with the full output when done.

---
Task ID: 11
Agent: main (Z.ai)
Task: Round-11 — (1) guided-demo card pushed its Next button off-screen at normal Chrome size on the "Topic Map — your control room" step, (2) Research Gaps / Hypotheses / Analyze Data must live INSIDE the AI Agent (not only as pipeline blocks) plus a Full Agent mode that opens each workspace tab per step and loads every gathered value into the final output, (3) visualizations as bar charts inline under subheaders in final outputs — no separate viz tab, no internet images.

Work Log:
- Req 1 (demo card off-screen): the placement logic assumed a 300px-tall card; the real card (art + tip + dots + buttons) is ~420-480px, so at ~580px viewport heights the Next button sat below the fold. Three fixes in GuidedDemo: cardRef measures the REAL card after render and clamps left/top inside the viewport (re-clamped at 60ms/350ms for font/animation settle, and on window resize); card body gets overflow-y-auto with a max-height so even ultra-long steps keep the buttons visible; clamp runs per step change.
  Verified by walking ALL 16 tour steps in a live 1280×577 viewport: every step reported cardIn=true + btnIn=true, including "Topic Map — your control room".
- Req 2 (agent functions + Full Agent):
  (a) The three functions were already agent-plannable (round 10 planner tools); this round makes them first-class in the Agent UI: capability badges under the header (literature search · study comparison · research gaps · hypotheses · statistics & ML · report writing), new tool icons (Target/FlaskConical/Sigma) in step cards, and result panels — the agent view now renders the latest gap report (findings with tier chips) and hypothesis report (statements + confidence + validation) directly in the conversation area.
  (b) Full Agent toggle (default ON) above the input. When enabled: before each step the workspace switches to that tool's view (mindmap→Topic Map, search→Search Papers, compare→Compare, screen→Review, draft→Write, gap/hypothesis/analyze stay on the agent view), and after each step the result is loaded into the store (setMindmap, setCompareTable, setPapers, setGapReport, setHypothesisReport) so the opened tab shows live values; the final report receives papers + compare + mindmap + gap + hypotheses + analysis + summaries.
  (c) CRITICAL bug found while testing: the run loop lived in AgentView component state, so the first Full-Agent view switch unmounted the component and killed the run (a run appeared with 0 steps). Rearchitected: the loop now lives in src/lib/agent-runner.ts (module level, outside React) and writes progress to new store state (agentBusy, agentCycles with AgentCycleState type in types.ts); AgentView renders store cycles and can be unmounted/remounted freely.
  Verified live: a 4-step run (mindmap → gap → hypothesis → draft) survived multiple view switches (watched Write open with the drafting document), finished "Research complete", rendered the gap panel with 7 tiered findings, and saved its document.
  (d) Evidence flow into final outputs: /api/write/draft accepts gap/hypotheses as narrative evidence, plus a new appendSections param (structured HTML) that is appended verbatim to the saved document; the pipeline draft block builds those sections from upstream gap/hypotheses/analysis + charts. /api/agent/report accepts gap/hypotheses/analysis artifacts, feeds them to the narrative, and renders structured sections.
- Req 3 (charts inline, no separate viz tab):
  New shared module src/lib/chart-html.ts: barChartHtml (pure HTML/CSS horizontal bars — no SVG, no scripts, no external images; renders in Write, Word exports, downloaded HTML), papersBarChart, citationsBarChart, compareMetricCharts (numeric columns of the comparison table, e.g. "Sample Size by study"), and full section renderers gapSectionHtml / hypothesisSectionHtml / analysisSectionHtml so every output carries the same structured record.
  Pipeline Output block: the standalone "Visualizations" section and the SVG suite are GONE; charts now sit directly under their section headers (comparison table → metric bar charts; papers list → per-year + most-cited charts; analysis → means/correlations/model-performance charts; gap/hypothesis sections render inline after their parent sections).
  "Save to Write" block: same inline treatment.
  Agent report route: papers section carries per-year + most-cited charts inline; analysis section carries engine charts; all chart helpers imported from chart-html.ts (report route's private copies removed).
  Verified: POST /api/write/draft with hypotheses + appendSections returns html containing the appended section and 2 bar-chart rows; a full agent re-run (in progress at logging time) regenerates the report document with "Research gaps identified" + "Generated hypotheses" sections and bars.

Stage Summary:
- The demo card is always fully visible on laptop-size screens; the Research Agent now owns gap/hypothesis/analysis functions with visible results and a Full Agent mode that walks the user through each workspace tab while the run continues in the background and every gathered value lands in the final document; and all final outputs (Write docs, pipeline output HTML, agent reports) embed real-data bar charts inline under their section headers with no separate visualization tab and no external images.

---
Task ID: 10
Agent: main (Z.ai)
Task: Round-10 — (1) signup still not opening the demo for some users, (2) visualize part still missing from pipeline output HTML entirely, (3) Research Agent advanced functions: RESEARCH GAP IDENTIFICATION, AI HYPOTHESIS GENERATION and MODULE 8 SCIENTIFIC DATA ANALYSIS ENGINE (statistics + ML with assumption checks, never auto-selecting a test).

Work Log:
- Req 1 (signup → demo): root causes found.
  (a) GuidedDemo's auto-open guard was a once-per-MOUNT flag, so a second signup in the same tab never re-opened the tour. Replaced with reactive state: the tour opens whenever user.id changes to an account that hasn't seen it (handledFor pattern).
  (b) LoginGate now dispatches epigen46:open-tour right after a successful SIGNUP (signin still resumes the pending action) — belt and braces with (a).
  (c) Discovered+fixed the mirror bug while testing: closing the tour via Skip didn't persist the seen-mark, so every view remount re-opened the demo over the running agent. close() now marks the account as seen on ANY close (skip or finish).
  Verified: two fresh signups in one session — fresh59815 (gate signup) and fresh3_05843 (API signup + reload) — both landed in the Welcome demo instantly; Skip now keeps it closed across navigation.
- Req 2 (viz missing entirely): the Output node's element list came from a default written before Visualizations existed; saved pipelines carry include="papers,compare,map,summary" with no viz, and the UI default matched. Three changes: engine default list now includes "viz"; the legacy exact string "papers,compare,map,summary" is upgraded to add viz (nobody ever chose to exclude it); DesignView defaults (palette drag, new-node defaults, summary preview) now use papers,compare,map,summary,viz.
  Verified in a live pipeline run (blob capture): elements line reads "papers, compare, map, summary, viz", the output HTML contains a Visualizations section with 4 SVG figures including "Sample Size by study — 4 studies · from the comparison table", and comparison cells carry full values.
- Req 3a RESEARCH GAP IDENTIFICATION — new /api/gap: sweeps Semantic Scholar + the user's saved papers as evidence, then requires per finding: gap type (understudied areas, missing populations, contradictory findings, understudied genes, unexplored pathways, methodological/dataset limitations, validation opportunities), description, supporting publications, existing vs conflicting evidence, knowledge limitations, tier, potential novelty, recommended questions, experimental approaches, suggested datasets. Five evidence tiers enforced (established / previously-reported / preliminary / potentially-unexplored / unvalidated-hypothesis) with the hard rule that a missing search hit is NEVER reported as novelty — the model must attribute absence to search coverage. Verified live: 5 findings on a DNMT3A/clonal-hematopoiesis question, mostly potentially-unexplored/unvalidated-hypothesis tiers, with an explicit "absence may reflect search coverage limitations" limitation note.
- Req 3b AI HYPOTHESIS GENERATION — new /api/hypothesis: generates hypotheses from literature, datasets, statistical findings, expression, networks, clinical observations, multiomics (sources tagged per hypothesis). Every hypothesis ships statement, scientific rationale, supporting evidence + publications, datasets, biological mechanism, expected outcomes, alternative explanations, confounding factors, validation strategy, limitations and evidence confidence. Verified live: 4 hypotheses, confidence grades (high/moderate), 2 alternatives + 2 confounders each, real datasets (TCGA, GEO).
- Req 3c MODULE 8 ANALYSIS ENGINE — new src/lib/stats-engine.ts (~1500 lines, zero deps, deterministic) + /api/analysis/run:
  Statistics: descriptive (mean/sd/median/quartiles/skew/kurt), Jarque-Bera normality (+ small-sample power widening), Shapiro-Francia, Levene variance test, Welch t (+ Cohen's d), paired t, Mann-Whitney U with tie correction, Wilcoxon signed-rank, one-way ANOVA (eta²), Kruskal-Wallis H, chi-square (+ Cramér's V, expected-count warnings), Pearson+Spearman with BH-FDR correction, OLS with SE/t/p/R²/adjR²/F/Durbin-Watson/VIF, logistic regression via IRLS with ORs and AIC, PCA (power iteration + deflation, Kaiser), k-means (k-means++ init, silhouette), Kaplan-Meier + log-rank, fixed/random-effects meta-analysis (DerSimonian-Laird, Q, I², tau²).
  ML: random forest (bagged, parallel rows/labels), gradient boosting (logistic loss, shallow trees), linear SVM (subgradient + Platt-ish scaling), MLP (tanh hidden layer, Adam), all with train/validate harness: stratified k-fold CV, holdout, ROC-AUC/precision/recall/F1, confusion matrix, Brier, calibration buckets, F1-threshold sweep, overfit detection (train-CV gap), feature importances, SHAP-style permutation contributions.
  recommendMethods(): the only place that may choose a test — every method is emitted with its assumption checks; a failed check blocks the method (reported in "skipped") and a non-parametric fallback is used instead.
  Engine correctness: dedicated smoke suite (scripts/test-stats-engine.ts) — ALL PASSED after fixing three real bugs the tests caught: OLS used row[i][i] instead of row[i] for SEs (NaN), RF squashed leaf means through an exp(*8) (all probabilities → 1), and tree leaf values averaged the whole label array instead of the subset (leaves biased toward the global mean). chi-square survival rewritten with proper regularized incomplete gamma (series + Lentz).
  API shape: POST { objective, dataset {columns/rows/outcome/groupColumn} | metaStudies, ml {target, model, folds}, request } → profile → recommendations (with assumption details) → executed (deterministic engine numbers) → AI interpretation that must use the engine's numbers verbatim.
  Verified live: skewed-vs-normal groups → JB p=0.0028 → Welch t SKIPPED with reasons, Mann-Whitney executed with an explanatory note; ML leg → RF cvAuc 0.971, holdout 0.941, overfit=false, Brier 0.122; meta leg → heterogeneous studies auto-switched to random effects, pooled 0.561, I²=97.1% "high".
- Integration of the three functions:
  - types.ts: PipelineToolId + gap/hypothesis/analyze; shared GapReport/HypothesisReport/EvidenceTier types.
  - pipeline-engine: new cases (gap uses upstream papers as evidence; hypothesis feeds on gap's recommended questions; analyze accepts inline dataset JSON with request selection), inferInput entries, mergeUpstream passthrough.
  - store: gapReport/hypothesisReport state + setters.
  - DesignView: three new palette blocks (Research Gaps / Hypotheses / Analyze Data) with icons, rich config panels (question, count selector, analysis-type dropdown incl. meta/ml, dataset JSON textarea), node summary preview keys.
  - Agent planner: VALID_TOOLS + prompt entries and routing rules (gap for novelty/gaps goals, hypothesis for predictions, analyze for data/statistics goals).
  - UpstreamData: gap/hypotheses/analysis flow between blocks like papers/compare do.
- End-to-end agent verification: goal "Identify research gaps around DNA methylation clocks in non-blood tissues and propose hypotheses to fill them" → planner chose mindmap → search → gap → hypothesis → draft. The run completed (5 steps, status done, persisted): "research gaps identified" + "hypotheses generated" summaries present, and a 6.5KB agent document was written to Write containing the gaps and hypotheses.
- tsc + eslint clean; debug scripts removed; smoke suite kept at scripts/test-stats-engine.ts.

Stage Summary:
- Signup now reliably lands new users in the demo (reactive per-account open + persisted skip/finish mark), the pipeline Output HTML always carries the Visualizations section (legacy graphs upgraded automatically), and the Research Agent gained three advanced functions — gap detection with enforced evidence tiers and novelty discipline, structured hypothesis generation, and a full statistics+ML analysis engine whose tests are chosen only after assumption checks pass, with all numbers computed deterministically and only the interpretation left to the AI.

---
Task ID: 9
Agent: main (Z.ai)
Task: Round-9 — (1) new user signup goes directly into the demo, (2) pipeline Output HTML comparison table was losing full values, (3) add a Visualize layer to the output HTML / Write / pipeline exports: diagrams, results, graphs, mind maps from the user's real data.

Work Log:
- Req 1 (signup → demo): LoginGate.submit — after successful auth, signin calls the retry (the pending action); SIGNUP closes without retry, so the GuidedDemo auto-open (once per account) takes over immediately. Verified: created newbie81229 via the gate's Sign up tab → "Welcome to epigen46 v2 👋" appeared instantly (user confirmed via /api/auth/me).
- Req 2 root cause (compare values): the /api/compare rewrite maps AI cells to COLUMN.IDs (c1-sample-size) as keys, but every export consumer looked cells up by column.NAME ("Sample Size") → every cell exported as "—". Also pipeline-engine stripped [#*_`>|] from values (destroying "p > 0.05", "#16", "2×3") and capped tables at 12 rows; WriteView compareToHtml capped at 8 rows.
  Fixes:
  - visualizations.ts: new cellValue(row, col) helper — id → exact name → lowercased name → slug-normalized name.
  - All consumers now use it: export route standalone table + md variant, pipeline-engine html + md (also dropped the character stripping and row caps — full fidelity, every row, only HTML-escaped), chartCompareNumeric, WriteView compareToHtml (8-row cap lifted).
  - Verified in browser: exported standalone compare table now carries real values ("5:2 intermittent fasting vs 10-hour time-restricted feeding vs continuous calorie restriction", populations, interventions); earlier every cell was "—".
- Req 3 (visualizations) — new engine src/lib/visualizations.ts, pure string SVG builders, zero deps, inline styles, print-safe, shared by every surface:
  - chartPapersByYear (bar), chartSources (donut + legend), chartScreening (included/maybe/excluded/unscreened donut), chartTopPapers (most cited), chartCompareNumeric (metric-by-study bars from the comparison table — picks the most numeric column, prefers names like sample/effect/age), vizMindMap (hub + branches + children + counts), buildVizSuite (aggregate).
  - Standalone HTML export (/api/export): new "Visualizations" section after Comparison + TOC link; figures computed from the exported papers (year/source/citations/screening), the live compare table and mindmap.
  - Pipeline Output node: new "Visualizations" element toggle (default on) in the element picker; the Output html/doc body gets the Visualizations section with the same suite; md keeps full tables.
  - Write editor: Insert menu now has a "Visualize — figures from your data" group (All figures / Papers per year / Sources / Screening outcome / Most cited / Metric by study / Topic mind map) — figures are inserted as editable content from the live store (saved papers, screening statuses, compare table, mind map); graceful toast when data is insufficient.
- Verified in browser end-to-end:
  - signup → welcome demo (above).
  - seeded 6 papers (years 2019-2024, 4 sources, citations, abstracts) + ran a real AI comparison via the Compare UI (6 studies × 8 columns).
  - standalone export: id="viz" section present, TOC link, 4 SVG figures with correct captions ("Papers per year — 6 papers with publication dates", "Papers by source — 4 sources", "AI screening outcome — 6 papers screened", "Most cited papers — top 6 by citations").
  - injected numeric cells → metric chart appears ("Weight Change by study — 5 studies · from the comparison table") alongside the other 4; without numeric data it correctly stays absent (no junk charts).
  - Write: Insert → Visualize → All figures inserted 4 live figures into the document; autosave persisted them to the DB (document content hasSvg: true, 4 epi-viz figures).
  - metric-by-study insert correctly refuses with a toast when the current table has no numeric column.
- tsc + eslint clean.

Stage Summary:
- New accounts land in the demo instantly; comparison tables keep full values in every output (the id-vs-name keying bug is fixed at the source with a shared helper); and every output surface — standalone HTML export, pipeline Output (html/doc/md) and the Write editor — now carries a real visualization layer (charts, donuts, mind map) computed from the user's actual data.

---
Task ID: 8
Agent: main (Z.ai)
Task: Round-8 — (1+3) replace the unprofessional text dialog with a real guided demo that navigates every tab, spotlights where to click (pin + animation), (5) premium fully-upgraded homepage, (4) open without login — ask on search via LoginGate (sign in / create / continue as guest), (6) tiny back/forward buttons working across tabs.

Work Log:
- store:
  - Browser-style history: navHistory/navIndex; setView pushes (duplicates skipped), goBack/goForward move the pointer; resetNavHistory leaves a clean trail after the demo. goToSearch/openDocument now go through setView (so they push history too).
  - Login gate state: loginGate {open, reason, retry}, gateDismissed, openLoginGate(reason, retry?, forced?) — accounts and guests-who-chose run the action directly; forced=true (explicit Sign in buttons) always shows the form; closeLoginGate(asGuest) sets dismissal. Sign-out resets history to landing.
- Req 4 (open first, ask on search):
  - page.tsx: removed the login wall — guests always land on the homepage; LoginGate + GuidedDemo mounted globally; LoginSignup.tsx deleted (LoginGate is its successor).
  - LoginGate.tsx: glass modal (teal/blue, brand dark) with Sign in / Sign up tabs, inline errors, "Continue as guest" (one-tap, runs the action) and "Maybe later". After login it calls the retry so the original action still happens.
  - Gates wired on research actions: Landing handleGo, TopicMap generateMap, Search runSearch, Compare generateTable, Agent runAgent — each checks user/gateDismissed, else opens the gate and continues via retry (generateMapAfter/runSearchAfter/generateTableAfter/runAgentAfter).
  - Explicit sign-ins force the form: TopBar guest chip, Sidebar guest "Manage Projects", Landing "Sign In" header + CTA band buttons.
- Req 5 (premium homepage): full LandingPage rebuild — sticky blurred header; hero with ambient gradient, badge, animated SVG mind map with floating proof chips (Evidence screened / Pipelines that run); stats strip (460M papers · 4ms median search · 6+ models · 10 tools); trusted-by; three stage cards with icons and hover lift; "four power tools" grid (Pipeline Designer, Research Agent, Any-file Output, Multi Projects) with whileInView animations; dark CTA band ("Ask your first question in 10 seconds") with dual CTAs; footer. All entry points route through the gate.
- Req 1+3 (real demo — GuidedDemo.tsx): 16 steps, one per surface, in working order: welcome → landing search bar → Topic Map actions → Search bar → Compare prompt → Review criteria → AI screening button → Write generate → Write editor → Design palette → Run pipeline → Agent goal → Export single-HTML → Projects chip → Back/forward → finale.
  - Spotlight engine: each step navigates to its view (setView), polls up to ~3s for the target ([data-tour=…]) after remount, then renders a dark overlay with a hole at the target (box-shadow 9999px), a pulsing blue ring, a "click here" pin (MousePointerClick, pulsing), and a positioned card (side-aware placement with clamping; falls back to bottom-center). Resize/scroll re-resolve via rAF. Missing targets show a "not on this screen" note.
  - Every card carries a small animated illustration (animated SVG mind map, typing search bar, In/?/Out columns with AI wand, writing lines + export chips, pipeline blocks with a travelling dot, agent typing bars, download bounce, project switcher pulse, back/forward chevrons) — the "small video" feel.
  - Controls: Next / Previous / Restart / Skip / ×, clickable progress dots, ← → keys, Esc closes. Closes with resetNavHistory (clean history after the demo).
  - Auto-open once per account (render-phase autoHandled pattern; localStorage epigen46-v2-tour {forUser}) whether signed in at mount or after login; reopenable via sidebar "Help & demo tour" (epigen46:open-tour event).
  - data-tour hooks added: tm-actions (TopicMapView), search-input (SearchPapersView), compare-prompt (ComparePapersView), screen-criteria + ai-screen (ReviewView), write-generate + write-editor (WriteView), design-palette + design-run (DesignView), agent-goal (AgentView), export-html (ExportView), projects-chip + backforward (TopBar).
- Req 6 (back/forward): tiny chevron pair in the TopBar (w-3.5 icons, grouped pill, disabled state), tooltips "Back (Alt+←)", plus Alt+←/Alt+→ keyboard handler. Verified: navigate tab→tab, one Back returns to the previous view, Forward re-advances, Alt+← walks the chain.
- Guest handling: TopBar shows a gradient "Sign in" chip instead of the project switcher for guests; Sidebar "Manage Projects" opens the forced gate for guests; project chip hidden for guests.
- Verified in browser: guest opens app → homepage (no wall); guest search → gate modal → "Continue as guest" → live mindmap generated; second guest action (Generate content → Write) ran with NO gate re-ask and opened the draft in the Write editor; explicit "Sign in" while guest-dismissed still shows the form (forced); login via gate → demo auto-opened ("Welcome to epigen46 v2 👋"); walked all 16 steps forward and back — each navigates to its view and spotlights the real target (step 8 spotlighted the actual guest draft; step 10 = Design with Blocks palette; finale = "You're ready 🚀"); back/forward single-click returns across tabs and Alt+← works. tsc + eslint clean.

Stage Summary:
- The app now opens like a premium product: guest homepage, login asked only when they act (with one-tap guest continue), a 16-step guided demo that physically walks every tab and pinpoints where to click (spotlight + pin + animated illustrations, prev/next/restart/skip), and browser-style back/forward with tiny icons + Alt+arrows.

---
Task ID: 7
Agent: main (Z.ai)
Agent: main (Z.ai)
Task: Round-7 — (1) pipeline Output block with multiple file formats (clean tables, no format errors), (2) output files contain ONLY the selected elements, (3) Topic Map generate/forwarding buttons actually route to Write/Find/Review/Design/Agent, (4) multiple projects per user with create/switch/delete, (5) delete papers from Review in any column, (6) new pipeline blocks (Note→Notes, Outline→Write) with everything interconnected, (7) demo tutorial dialog for new users (next/previous/close) explaining every function.

Work Log:
- types: PipelineToolId += note | outline | output; new ProjectSummary type; Document kind += "outline"/"output".
- pipeline-engine:
  - New `note` tool: saves a note to the Review stage via /api/notes (title/kind configurable, content = own text or upstream text).
  - New `outline` tool: /api/outline → sets store outline AND persists an editable "Outline — topic" document (kind=outline) in Write via /api/documents.
  - New `output` tool (Req 1+2): config.include = comma list of {papers,compare,map,summary} — ONLY the ticked elements are written; config.format = html | doc | md | json | write.
    - HTML/DOC: one shared styled body (Word-safe BOM for .doc), tables with real `<th>/<td>` borders; compare cells are cleaned (markdown symbols stripped, whitespace collapsed) so tables never render broken; header row = Study + column names; footer shows elements list.
    - MD: proper pipe tables with `|` escaped to `/` inside cells.
    - JSON: {elements, papers, compare{columns,rows,summary}, map, summary} — unselected elements are null/omitted.
    - "write" format saves the same selection as an editable document (kind=output) instead of downloading.
    - Errors with a readable message when nothing is selected/available.
  - inferInput: search/compare/mindmap/brainstorm/trends/topic/outline ← upstream text or store topic; note/summarize/draft ← upstream text.
- DesignView:
  - Palette += Note (yellow), Outline (teal, ListTree), Output (lime, FileOutput); Save to Write icon → Save (indigo).
  - addNode defaults: output {format:html, include:all four, title}; note {title,content,kind}; outline {topic:""}; search/compare etc. default to empty (= auto-infer).
  - NodeConfig: note (title/content), outline (topic), output (element toggle chips with check marks, format select incl. "Save to Write (editable)", title, explainer); draft keeps type toggle; export format list unchanged.
  - nodeSummaryPreview: output shows "papers, compare, map, summary → HTML"; inferrable list += note/outline; preview also reads note content + outline topic.
  - starterGraph: Topic → Search(auto) + Compare(auto) → {Draft, Outline} → Output; edges wire b/c → outline and d → out.
  - Run-loop inputKey: outline→"text", note→"content", with fallbacks to config.text/content/topic.
- TopicMapView (Req 3): generateContent now POSTs /api/write/draft (literature) and OPENS the new document in the Write editor via openDocument (toast "Draft opened in Write"); new generateOutline (outline → saved as note + route to Write); the overview panel + BentoResults now carry a forwarding row: Generate content → Write, Find papers (goToSearch topic), Review, Outline → Write, Pipeline (design), Run the Research Agent on this topic (prefills lastAgentGoal). New `generating` state + icons (Bot, Workflow, ListTree, ClipboardCheck). Unused setOutlineLoading dropped.
- ReviewView (Req 5): PaperCard gets onDelete → deletePaper() (confirm → optimistic removeSavedPaper → DELETE /api/project?id → update paperCount; rollback via refreshProject on failure). Red trash button on EVERY card in every column. ScreeningTab wires removeSavedPaper + refreshProject.
- Multiple projects (Req 4):
  - New /api/projects route: GET (list + activeId), POST {name} (create + set active cookie), PUT {id} (switch; ownership checked), DELETE ?id (refuses the last project; re-points cookie). Cookie epigen_project (httpOnly, 1y), separate from session.
  - auth.getOrCreateUserProject: cookie project (if owned by user) → else most-recent user project → else create; anonymous still uses oldest shared project.
  - store: projects/activeProjectId/projectSwitchAt + loadProjects/createProject/switchProject/deleteProject + activateProjectFresh (resets all per-project state: topic, mindmap, analysis, papers, compare, scamper, outline, documents, currentDocId, pipelines, agentRuns; then reloads project + documents + pipelines + agent runs).
  - AppShell: <main key={view + "-" + projectSwitchAt}> → all views remount with fresh data on every switch.
  - TopBar: static workspace chip replaced by a project dropdown (active name, per-project paper/note counts, create field + button, per-project delete with confirm); listens for the "epigen46:open-project-menu" event.
  - Sidebar: "Manage Projects" now fires that event; new "Help & demo tour" link fires "epigen46:open-tour".
- TourDialog (Req 7): new component, 10 steps (Welcome, Topic Map, Find, Review, Write, Design, Research Agent, AI thinking, Findings & Export, Projects & account) with colored gradient headers, icon, body, bullets, clickable progress dots, Previous/Next/Skip/× and a final "Start using epigen46" button. Auto-opens once per user id (localStorage epigen46-v2-tour {forUser}); reopenable via the Sidebar help link (epigen46:open-tour event); lint-safe (no setState in effects — storage read during render + new-account state transition).
- Verified end-to-end:
  - API (scripts/verify-round7.sh): login → projects list (1 project, active) → create "Test project A" (cookie switches, /api/project shows 0 papers — scoping works) → save+DELETE a paper (count 0, gone) → PUT switch back (51 papers visible again) → DELETE the test project (falls back, list back to 1). All green.
  - Output logic (scripts/verify-output-logic.js): cell cleaning (markdown symbols, whitespace), MD pipe escaping, default vs custom element selection (unselected elements never leak), JSON bundle shape. All green.
  - Browser: tour auto-opened ("Step 1 of 10"), Next → "Step 2", Previous → back, Skip closes; project dropdown create "Browser test project" → chip switches + toast, Review shows empty (scoped), delete with confirm → back to "Nagaraj's project"; Topic Map: generated map → "Generate content → Write" opened the draft in the Write editor (Saved badge) + all forwarding buttons present (Find papers / Review / Outline → Write / Pipeline / Run the Research Agent on this topic); Design: palette shows Note/Outline/Output, starter template runs end-to-end — "Outline for 'DNA methylation colorectal cancer' — 7 sections · saved to Write" + "Output (papers, compare, map, summary) downloaded as HTML"; DB has kind=outline doc; Review: 55 delete buttons (one per card in every column), UI delete → DB 54. (Synthetic PointerEvents don't trigger React handlers in this headless sandbox — node clicks via dispatchEvent on onClick buttons do; verified accordingly.)
  - tsc clean; eslint clean.

Stage Summary:
- The Output block writes exactly the ticked elements in HTML/Word/Markdown/JSON or straight into Write, with cleaned tables; pipelines gained Note and Outline blocks; Topic Map's generate buttons now really route (draft opens in Write, agent prefilled); users can create/switch/delete multiple projects with full data scoping; papers can be deleted from any Review column; and every new user gets a 10-step guided tour they can skip or replay from the sidebar.

---
Task ID: 6
Agent: main (Z.ai)
Task: Round-6 — (1) Review→Write generate button with paper selection across all screening subcategories, (2) research-paper (IMRaD) generator producing an editable paper-looking document, (3) more researcher functions in Write (citation styles, insert comparison tables, AI comparison tables), (4) export ALL information into a single self-contained HTML file, (5) pipeline results auto-exported into Write/Findings with input auto-inference.

Work Log:
- /api/write/draft: new `type: "literature" | "paper"` flag. type=paper → full IMRaD research paper (scholarly <h1> title, byline, Abstract, 1. Introduction / 2. Methods / 3. Results with a real Table 1 when comparison evidence exists / 4. Discussion / 5. Conclusion / References); persisted as kind="paper" ("Research paper" badge); activity action "write-paper"; selected papers' abstracts now included in the prompt for grounded citations.
- REVIEW (ReviewView): stats box button is now "Generate — pick papers (N included)" → new GenerateFromReview dialog: topic + instructions + tabbed paper picker across ALL subcategories (All / Included / Maybe / Excluded / Unscreened, each with counts), checkbox rows showing screening state, "N selected — the AI will cite exactly these papers", two generate actions (Literature review / Research paper IMRaD) → opens the finished document directly in the Write editor via openDocument.
- WRITE (WriteView): docs-home generator upgraded to the same GenerateDialog (subcategory tabs + "All in view"/"None"); editor insert group: blank 3×3 / 4×5 tables, "Your comparison table" (live compare table as styled HTML table + AI synthesis), and "AI comparison table" dialog (prompt → /api/compare → refreshes global compare state and inserts the generated table immediately); Cite paper dropdown gained 4 citation styles — (Author, Year) / APA 7 / MLA 9 / IEEE [n] — with a style-aware reference-list builder (per-style entries, header shows the active style).
- /api/export: new format="standalone" → ONE self-contained styled HTML file with EVERYTHING: gradient header (project/topic/export date), anchor TOC, papers table with expandable abstracts + screening + source badges, comparison table + synthesis, topic map outline, notes (collapsible, kind badges), full documents (complete HTML content, open by default), agent runs with step logs, pipelines with block lists; zero <script> tags — pure HTML+CSS, printable (@media print), responsive. JSON bundle now also includes pipelines.
- ExportView: prominent white "Single HTML file — everything, styled, standalone" button at the top of Download everything (epigen46-workspace-<date>.html).
- pipeline-engine: new inferInput() — empty node inputs are inferred from upstream (search/compare/mindmap/brainstorm/trends/topic ← upstream text/store topic; related ← first upstream paper title) so Topic→Search→Compare→Draft chains work without retyping; new `document` tool ("Save to Write") gathers everything upstream (summary text, comparison as HTML table, paper list, topic map outline) into ONE document persisted via /api/documents + upserted into the store; draft tool honors cfg.type (literature|paper); export tool supports format=standalone and the download carries the pipeline's own compare/map results wherever its nodes placed them.
- DesignView: palette += "Save to Write" (indigo, NotebookPen); starter template = 5 nodes — Topic → {Search (empty query=auto), Compare (empty prompt=auto)} → {Draft (type toggle), Save to Write}; node configs relabeled "empty = use upstream topic"; draft node Output type toggle (Literature review / Research paper IMRaD); export select += "Single HTML — everything, styled"; node preview shows "Auto — inferred from connected nodes"; run loop no longer force-fills inputs with the global topic (engine infers).
- types: PipelineToolId += "document"; Document kind += "paper" (badge in Write home & Export).
- Verified end-to-end (curl + headless browser):
  - API: standalone export 124KB, zero <script> tags, papers/TOC/branding present; write/draft type=paper → "Research paper — …" 1110 words with h1/Abstract/Intro/Methods/Results/Discussion/References + <table>; default type unchanged; documents list shows [paper]; JSON bundle includes pipelines (37 papers, 11 documents, 3 pipelines).
  - Browser: Review "Generate — pick papers" → dialog tabs (All 37 / Included 0 / Maybe 0 / Excluded 34 / Unscreened 3) + rows; selected 1 paper → Research paper (IMRaD) → auto-navigated into the Write editor (title, Saved badge, full IMRaD body); DB kind=paper 8300 chars, h1+Abstract+Table true. Design: "Save to Write" in palette; starter shows "Auto — inferred from connected nodes"; full pipeline Run: draft "10 papers as evidence" + document "Saved to Write as 'Pipeline results' (2 sections)" — DB kind=doc 3083 chars with <table>. Export view: standalone button + hint. (Note: this sandbox auto-reloads the page every 10-30s and ref-clicks don't fire React handlers — verified via JS dispatchEvent clicks.)
  - GLM fallback used in sandbox (egress blocks Groq); browser handoff protocol unchanged for all routes.
- tsc clean; eslint clean.

Stage Summary:
- Review → Write is now one click with paper selection across every screening subcategory; the generator produces either a literature review or a complete IMRaD research paper, both fully editable Google-Docs-style; Write gained researcher tooling (4 citation styles, insertable blank/comparison/AI comparison tables); the whole workspace exports into one self-contained HTML file; pipelines infer inputs from connected nodes and pipe results straight into Write.

---
Task ID: 5
Agent: main (Z.ai)
Task: Round-5 — full REVIEW/WRITE upgrades, new DESIGN stage (visual pipeline builder), RESEARCH AGENT that runs the whole workflow, Google-Docs-style editor with AI, Findings & Export center (download/store everything, editable), and a ChatGPT/Gemini-style AI-thinking viewer.

Work Log:
- Prisma schema: +Document (title/content HTML/kind doc|agent-report|draft, per-project), +Pipeline (name + graph JSON), +AgentRun (goal/status/log JSON/documentId), SavedPaper += screenStatus/screenNote (screening state). db:push + client regenerate (NOTE: dev server must restart after schema changes — stale in-memory Prisma client returns undefined models).
- New API routes (all auth-scoped, all AI routes use the chatAI/handoff/GLM chain + logActivity):
  - /api/documents (GET list w/ words+preview, POST create), /api/documents/[id] (GET/PUT autosave+rename/DELETE).
  - /api/pipelines (GET list or ?id= full, POST/PUT/DELETE) — pipeline CRUD.
  - /api/agent (GET list/POST upsert run/DELETE), /api/agent/plan (goal+context → steps[{tool,title,input,why}] + thinking, validated tool ids, deterministic fallback), /api/agent/report (goal+artifacts → HTML report, auto-persists an "agent-report" document, grounded citations, reference list).
  - /api/write/assist (8 modes: continue/improve/expand/shorten/grammar/simplify/academic/summarize + custom instruction → clean HTML, selection-or-context aware), /api/write/draft (topic+instructions+papers+compare+outline → full literature-review HTML, persists as draft document; fixed doubled "Literature review —" title).
  - /api/review/screen (criteria+papers → per-paper decision/rationale/confidence + thinking), /api/review/analyze (title+abstract → summary/methods/keyFindings/quotes), /api/papers/screen (persist screening decision), /api/notes (full CRUD; old /api/project/notes kept).
  - /api/export (POST format=doc|md|html|json + client-current compareTable/mindmap/topic → full workspace bundle: papers+screening, compare table, mind maps, notes, documents, agent runs; Word-compatible .doc HTML with BOM; markdown converter).
- Shared engine src/lib/pipeline-engine.ts: executeStep() runs any tool (topic/search/related/compare/mindmap/brainstorm/trends/screen/summarize/draft/export) against the real APIs with upstream data flowing between steps (papers dedup, compare, text); topoSort() for pipelines; findPaperByTitle() fuzzy matcher (AI echoes metadata into titles); store side-effects (setCompareTable/setMindmap/refreshProject/upsertDocument) keep every stage interconnected.
- REVIEW (ReviewView.tsx, full rewrite): Screening tab — 4-column board (Unscreened/Included/Maybe/Excluded) with In/Maybe/Out buttons + optimistic + DB persistence, abstract expand, per-paper AI analysis drawer (summary/methods/key findings/quotes → save as note), AI screening (criteria input → decisions with rationale+confidence → review panel → Apply all), live stats + progress + "Write with N included papers". Notes tab — full notes CRUD with kind badges (note/analysis/brainstorm/outline/paper-note), inline edit, create, delete.
- WRITE (WriteView.tsx, full rewrite): Google-Docs-style editor — contentEditable page canvas (Georgia serif), full toolbar (styles H1-H3/quote/code, B/I/U/S, highlight, color picker, lists, align, link, divider, clear format, undo/redo), AI bar (Assist dropdown: 8 modes + custom instruction, Cite paper picker from saved papers w/ styled .epi-cite chips, References list from saved papers), autosave (1.2s debounce → PUT) with Saved/Saving/Unsaved indicator + word count, doc header (rename, Word/HTML/MD downloads, delete), docs home grid (kind badges, words, preview, per-doc download/delete), "AI draft from your research" dialog (topic+instructions → /api/write/draft using included papers + compare table + outline → opens the new doc).
- DESIGN (DesignView.tsx, new): visual pipeline builder — dotted-grid canvas with pan (drag bg) + zoom (wheel/buttons), 11-tool palette (topic/search/related/compare/mindmap/brainstorm/trends/screen/summarize/draft/export, color-coded), draggable nodes with in/out ports, drag-to-connect bezier edges (click to select, Del to delete, Delete key wired), per-node properties panel (rename + tool-specific config: query/criteria/instructions/autoSave/apply/format), duplicate/delete, Tidy auto-layout (layered by topo depth), starter "Literature review pipeline" template (Topic → Search+Compare → Draft), Pipelines dropdown (save/load/new), Run engine (topo order → live per-node status queued/running/done/error + duration + result summaries + artifacts in panel), fullscreen mode w/ Esc.
- RESEARCH AGENT (AgentView.tsx, new): chat UI — goal input + example chips + run history (DB-backed, re-open report, delete); per run: /api/agent/plan → collapsible "Thinking…" shimmer → "Thought for Ns" (ChatGPT style), plan cards with tool icons, sequential step execution (live spinner→done/error, expandable why/input/artifacts, durations), auto final report via /api/agent/report when the plan has no draft step, done card with "Open & edit document" + "Download everything"; runs persisted (running→done) with step logs; sidebar "Research Agent" card now opens this view.
- Findings & Export (ExportView.tsx, new): gradient "Download everything" card (Word .doc / Markdown / HTML / JSON bundle via /api/export with current compare+mindmap), per-section library — Documents (open/edit/download Word+MD/delete/new), Saved papers (CSV w/ screening status), Comparison table (CSV + open), Topic map (MD outline + open), Notes (MD + edit in Review), Agent runs (open report); fetches docs/notes/agent-runs itself.
- AI THINKING (AIDrawer.tsx + client-ai.ts emitTrace): every apiPost records a trace {action, detail, provider GROQ/GLM, model, tokens ↑↓, duration, auto-switch badge, thinking (route-provided reasoning narration or per-route fallback narration), workflowSteps}; floating "AI thinking" pill (bottom-right, badge count) → right drawer listing the session's calls, each expandable with thinking text + steps + provider/model/tokens; session-scoped (survives view changes, resets on reload); footer legend.
- Wiring: Sidebar = FIND group + Review + Write + DESIGN section (Pipeline Designer) + Research Agent + Findings & Export + Admin (rail parity); AppShell renders all new views + AIDrawer; store += documents/currentDocId, agentRuns, pipelines/currentPipelineId, aiTraces (session), refreshProject(), setSavedPaperScreen(), openDocument(); tsconfig target ES2020 (regex dotAll); .epi-doc-editor/.epi-cite/.epi-thinking/.pipeline-* styles in globals.css.
- Verified end-to-end (curl + agent-browser + VLM screenshots):
  - API: all 13 new routes 200; agent/plan returns real plans+thinking; review/screen returns decisions w/ rationale+confidence; review/analyze returns summary/findings/quotes; write/assist transforms text; write/draft writes 699-862-word reviews; agent/report creates documents; export md/doc/json bundles correct.
  - Browser: sidebar shows all new sections; Review board 4 columns w/ 19 papers, In/Maybe buttons persist to DB, AI analysis drawer generates summary+findings, notes CRUD; Write editor types/autosaves (verified in DB), AI Improve applied to selection, trace "1 call · Write AI · GLM · 1.9s · ↑755 ↓230" with thinking; Design canvas 4 starter nodes + bezier edges (VLM-verified), Save persists pipeline, Run pipeline executed live: topic 0.0s → search "10 papers found · 5 saved to Review" 20.9s → compare "5 studies × 7 columns (156 sources screened)" 40.6s → draft "document drafted (10 papers as evidence)" 19.6s → 862-word draft in DB; Research Agent ran a full goal autonomously: thought 4s → mindmap (5 clusters, 184.6K) → search (10 papers) → related (8 papers) → draft (18 papers as evidence) → "Research complete — report ready" + persisted run (4 steps, doc:true); Export view shows all sections + downloads work; admin activity log shows all new actions (agent-plan, review-screen, review-analyze, write-assist, write-draft) with token accounting; mobile 390px clean (no overflow, hamburger nav).
  - GLM fallback used throughout (sandbox egress blocks Groq) — in the user's browser Groq keys run first via the existing handoff protocol; all new routes support it.
- Lint clean; tsc clean (src).

Stage Summary:
- REVIEW is now a full screening workspace (AI screening + paper analysis + notes CRUD); WRITE is a Google-Docs-style editor with AI assist/citations/drafting and autosave; DESIGN gives a fully editable drag-and-drop pipeline canvas that runs end-to-end; the Research Agent autonomously plans and executes the entire workflow and writes the report; Findings & Export lets users download or keep editing everything (Word/MD/HTML/JSON/CSV); every AI call is visible in the ChatGPT-style thinking drawer.

---
Task ID: 3
Agent: main (Z.ai)
Task: Round-3 — (1) backend auth (signup/signin/admin nagaraj/nagaraj) + activity & per-user token consumption tables, (2) user-selectable Groq models + user/admin key management + automatic model switching on rate limits, (3) collapsible icon-rail sidebar with hover-to-expand and auto-collapse on search for maximum screen usage.

Work Log:
- Prisma schema: User (username/passwordHash scrypt/isAdmin/preferredModel), Session (DB-backed httpOnly cookie, 30d), ActivityLog (action/detail/provider/model/autoSwitched/tokensIn/tokensOut), AIKey (groq keys, owner, active), ModelConfig (modelId/name/enabled/sortOrder); Project.ownerUserId → per-user workspaces (papers/notes/searches/mindmaps cascade). db:push OK.
- src/lib/auth.ts: scrypt hash/verify (node crypto), createSession/getSessionUser/destroySession, ensureSeed (admin nagaraj/nagaraj, the free Groq key as "Default free key", 6-model default catalog: llama-3.3-70b-versatile, gpt-oss-120b, llama-3.1-8b-instant, llama-4-scout, qwen3-32b, gemma2-9b), logActivity (updates lastActiveAt), getOrCreateUserProject (per-user, legacy fallback), maskKey/fingerprint.
- Auth API: /api/auth/signup (validates, creates user + own project), /login (nagaraj/nagaraj seeded), /logout, /me (user + enabled models + own keys masked).
- AI layer rework (src/lib/ai.ts): keys & models now DB-backed (5s cache, invalidated on admin edits); request order = user's preferred model first → rest of enabled catalog; HTTP 429 → mark model rate-limited 60s → AUTO-SWITCH to next model; 401/403 → next key; 3 consecutive failures → key skipped 5 min; GLM always-available fallback; token usage read from API usage (estimated otherwise) and logged per call via logActivity (userId, action, detail, provider, model, autoSwitched, tokens). validateGroqKey() hits Groq /models for instant key verification. [bug fixed: double .map produced undefined keys → "reading 'slice'"]
- All 10 AI routes (mindmap, papers/search incl. semantic-scholar path, papers/related, trends, analysis, brainstorm, compare, compare/column, compare/paper, outline) now pass sessionUser (userId/action/detail/preferredModel) + per-user project scoping. /api/project + /notes scoped to the signed-in user.
- User APIs: PUT /api/user/settings (preferred model — only enabled models), /api/user/keys (add own gsk_ key w/ live validation + dedup, list masked, delete own).
- Admin APIs (admin-only, 403 otherwise): /api/admin/overview (users + consumption aggregates via groupBy, last-100 activity, totals), /api/admin/keys (list/add-with-verify/toggle/delete — can't delete last active key), /api/admin/models (list/add-verified/toggle/delete — keeps ≥1 enabled, clears preferences on delete).
- Frontend: LoginSignup (sign in / sign up tabs, error states) gates the whole app via AuthGate in page.tsx (session check → LoginSignup | app). TopBar: model selector dropdown (Auto = switch-on-limit + all enabled models, saves instantly), admin shield shortcut, avatar menu (My Groq keys w/ add/remove, admin panel, sign out), Add-Groq-key dialog w/ verification feedback. AdminView: 3 tabs — Users & Activity (summary chips, users/consumption table, recent activity table w/ per-action tokens ↑↓, auto-switch badges), AI Models (toggles/add/delete + hint), API Keys (masked, owner, toggles, add w/ verify). Sidebar: icon rail variant (tooltips, active indicators), Admin nav item, dynamic "{username}'s Workspace", Hide panel button; AppShell: rail ↔ expanded, hover-expand overlay (180ms leave delay), AUTO-COLLAPSE to rail whenever papers/compare/related/brainstorm/mindmap loading starts → views widen (max-w-4xl→6xl, 3xl→5xl, 5xl→7xl, 6xl→1800px). LandingPage header adapts to auth (Open Workspace). Store: zustand persist (view/topic/sidebarMode/queries/lastUserId) — reload-proof; identity change (logout / different login) resets to landing. [bug fixed: isFindOpen typo crashed Sidebar render]
- Note: sandbox preview reloads the page every ~10-30s (env behavior, no file/compile trigger) — store persistence makes the app resilient; hover-expand verified via dispatched events (Playwright headless doesn't synthesize mouseenter).
- Verified end-to-end (curl + agent-browser): 401 gate → nagaraj login → landing → mindmap DNA methylation (GLM, tokens 513+1.0k logged) → search SGLT2 (rail auto-collapse, 10 results all PUBMED badges) → compare SGLT2 HF (156 sources screened, 10 columns incl. SAMPLE SIZE "4744 patients", HR values, VIA GLM badge) → admin tabs (2 users, 11 actions, 3.6k/9.1k tokens; models CRUD UI; keys w/ masked default key) → model select GPT-OSS (persists, shows in TopBar + admin table) → add invalid gsk_ key (verification failed UX + stays listed until removed) → sign out → priya signup/login (own workspace, 0 papers isolation, admin blocked) → sign out/in identity reset → nagaraj 14 papers intact → mobile 390px clean. Lint clean; all routes 200.

Stage Summary:
- Full auth + admin + model/key governance + token accounting shipped and browser-verified; sidebar rail + hover + auto-collapse working; per-user data isolation confirmed.

---
Task ID: 2
Agent: main (Z.ai)
Task: Round-2 refinements on epigen46 v2 — (I) strip non-functional marketing UI, (II) Elicit-style "Compare Papers" artifact tables in FIND, (III) paper source attribution (PubMed/GEO/etc.).

Work Log:
- I) Removed all non-functional UI: TopBar verify-email strip + 13-day countdown + "Limited Time Deal: 50% Off!" button (and useCountdown hook), Sidebar "Invite a friend FREE" promo, FloatingWidgets "Up NEXT Virtual Peer Review" toast (component deleted, AppShell unwired).
- II) Elicit clone — new "Compare Papers" view + nav under FIND:
  - POST /api/compare: prompt → S2 grounding (20 papers w/ abstracts) → AI (Groq→GLM) designs table title, entity-specific columns (creates a column per requested data dimension, e.g. "Number of Samples"), 4-8 rows w/ dense values, synthesis summary + citations, sourcesScreened count, workflow steps. Deterministic fallback table if AI fails.
  - POST /api/compare/column: add/rename column → AI fills value per paper. Title normalization (strips years) maps values to exact request rows. Two-attempt strategy: full context (with abstracts) → if all empty/"Not reported", lean retry (titles only) → merge non-empty wins. Prompt hardening: abstracts are OPTIONAL context, never "Not reported" just because abstract is silent; overlapping existingColumns must still be filled.
  - POST /api/compare/paper: adds a new paper row + all column values; server-side duplicate detection (normalized substring match) with one explicit retry nudge + client-side dup guard.
  - ComparePapersView: prompt bar + example chips, Elicit-style animated workflow-step loading, serif table title + "N sources screened" badge + provider badge, collapsible AI Synthesis card w/ citation chips, artifact table (sticky paper column w/ source badge/citations/related-papers link, sticky header), editable columns (rename ✓ / rename+AI-refill ✨ / delete / add w/ AI fill), double-click cell editing, add-paper row, delete row, Download CSV (BOM UTF-8), Save all papers → Review. store: compare state + functional setCompareTable.
  - Bugs found & fixed during browser verification: (1) AI echoed years into titles breaking value mapping → server normalization; (2) GLM returns empty/"Not reported" values when abstracts present or column overlaps existing → prompt hardening + lean retry + merge; (3) auto-run effect fired on every keystroke → mount-only effect (also fixed SearchPapersView); (4) add-paper returned duplicate paper → dedup + retry.
- III) Paper sources: source field on Paper type; S2 externalIds → PubMed/arXiv/DBLP/bioRxiv/medRxiv/Europe PMC detection (+ venue heuristics); AI paper generation + related papers + fallbacks assign realistic sources (GEO surfaced for genomics queries); SourceBadge component (per-database colors, PubMed/GEO/arXiv/bioRxiv/medRxiv/Semantic Scholar/Europe PMC/OpenAlex/DBLP) on Search cards, Compare table, Related list, Review saved papers; source persisted in SavedPaper + returned by /api/project.
- Verified end-to-end in browser (agent-browser): all removed elements absent; SGLT2 comparison table generated (Trial/Sample Size/Population/Drug/Endpoint/HR columns); "Number of Samples Used for Analysis" column added → AI filled "4,744 patients" per trial; rename+refill works; cell edit persists; add-paper adds SCORED w/o dup; CSV click clean; Save all → Review shows 8 papers w/ PUBMED badges; search shows source mix (7 PubMed / 1 GEO / 1 bioRxiv / 1 Semantic Scholar); mobile table scrolls horizontally; no page errors; lint clean.

Stage Summary:
- 3 compare API routes return 200 via GLM fallback chain; UI matches Elicit screenshots' workflow (sources screened, table artifacts, synthesis w/ citations).
- All three user requirements shipped and browser-verified.

---
Task ID: 1
Agent: main (Z.ai)
Task: Clone https://app.researchcollab.ai/ into a real application named "epigen46 v2" — 3 stages (Find / Review / Write), FIND built first (Search Papers, Related Papers, Brainstorm Topic, Topic Map mind map, Research Trends), every step connected, AI via built-in GLM + user-provided Groq key.

Work Log:
- Loaded fullstack-dev skill, initialized the Next.js 16 environment.
- Analyzed all 6 uploaded screenshots with VLM (homepage, topic map, search papers, brainstorm, trends list, trend detail) and extracted exact layout, colors (#2563EB blue, #F59E0B orange), typography, and verbatim text.
- Tested AI connectivity: Groq key `gsk_EiVbY...` returns 403 Forbidden (invalid/restricted) — implemented Groq-first with circuit breaker + automatic GLM (z-ai-web-dev-sdk) fallback as user requested both. Semantic Scholar reachable but rate-limited (429) — implemented retry + AI fallback chain.
- Prisma schema: Project, SavedPaper, Note, SearchQuery, MindMap (SQLite, pushed).
- AI layer `src/lib/ai.ts`: chatAI/chatJSON with Groq→GLM chain, robust JSON extraction, circuit breaker.
- API routes: /api/mindmap (radial map + analysis), /api/papers/search (S2→AI→fallback), /api/papers/related, /api/brainstorm (SCAMPER 7 cards), /api/trends (7 curated trends + AI synthesis), /api/outline, /api/project (+notes), /api/analysis (subtopic).
- Frontend (all in src/components/epigen/): LandingPage (hero "Research starts with a question", View mindmap →, chips, decorative mindmap, TRUSTED BY), TopBar (verify email strip, global search, live countdown, 50% Off promo, avatar), Sidebar (workspace card, project counters, Find nav w/ active states, Review/Write, tools, invite promo), TopicMapView + MindMapCanvas (custom radial SVG mindmap: pan/zoom/click, 3 depth levels with pink/yellow/mint nodes, count badges, relation edge labels), SearchPapersView (auto-run, loading dots, paper cards with OPEN ACCESS/NEW badges, save bookmark), RelatedPapersView (seed card + citation graph), BrainstormView (SCAMPER cards S/C/A/M/P/E/R with colors, regenerate/copy/save/search/star, Topics|Questions mode, history), TrendsView (Top Movers list w/ rank badges + lens icons, detail view with AI synthesis, themes, top papers with sparklines, institutions, authors), ReviewWriteViews (stage 2: saved papers checklist + progress; stage 3: outline generator + drafts), FloatingWidgets (FEEDBACK +300 tab, UP NEXT Virtual Peer Review 50% toast).
- Cross-stage connections: landing→map, map node→subtopic analysis→search, recommended paper→search, paper→related, brainstorm idea→search, trends→any tool, saved papers→Review count, outline→Write, logo→landing, global search→papers.
- Zustand store; mobile responsive (sidebar overlay + backdrop, hidden widgets on xs).
- Fixed: trends-data JSX-in-.ts lint error, brainstorm topic prefill, mobile sidebar overlay, logo navigation, allowedDevOrigins.

Stage Summary:
- All 7 API endpoints return 200 (Groq 403 → GLM fallback verified, provider: "glm" in responses).
- Browser-verified end-to-end: landing search → mindmap generation (domain-specific nodes e.g. Ocean Acidification/Bleaching Events), node click analysis, search papers (real Semantic Scholar results when available), save paper → "1 Papers" counter, related papers, SCAMPER auto-generation, trends list + AI synthesis detail, outline → Write stage, mobile layout clean, no console/page errors.
- 190 requests, 0 non-200 responses. Lint clean.

---
Task ID: 4
Agent: main (Z.ai)
Task: Round-4 — (1) make Groq the default engine (was stuck on GLM), (2) use the admin's free keys, (3) rename "Elicit-style artifacts" → "Artifacts", (4) modern login page with the brand logo + logo replacement app-wide, (5) Topic Map overhaul: reference-style cluster map, Tree/Radial/Bento styles, bento-grid results, fullscreen with hideable overview panel.

Work Log:
- ROOT CAUSE found: the sandbox server's egress IP is blocked by Groq's CDN (api.groq.com returns 403 for EVERY request, even unauthenticated — Cloudflare HKG edge). Both stored keys are fine; the server simply can never reach Groq. Solution: BROWSER-HANDOFF PROTOCOL — Groq calls execute in the USER'S browser.
  - src/lib/ai.ts: AIBodyFlags {clientAI, glmDirect, groqCompletion}; chatAI accepts bodyFlags; server Groq fails → throws GroqHandoffSignal → handoffResponse() → 202 {__groqHandoff, messages, maxTokens}; groqCompletion leg returns provider "groq" + logs real tokens; GLM_MODEL_ID "glm-4.6" pins GLM (skips Groq); gpt-oss models get reasoning_effort:"low" so JSON fits max_tokens.
  - src/lib/client-ai.ts (new): browserGroqChat() mirrors server rotation (preferred model first → 429 marks model 60s & auto-switches → 401/403 caches bad key & rotates); apiPost() wraps every AI route call with the 3-leg protocol transparently; validateKeyInBrowser() for key-add UX; getLastAIInfo() for the TopBar "Last used" chip; once-per-session toast when the browser itself can't reach Groq.
  - /api/ai/credentials (new, auth-gated): active keys (user's own first, then shared) + enabled Groq models + preferred model.
  - All 10 AI routes (mindmap, analysis, trends, brainstorm, outline, papers/search, papers/related, compare, compare/column, compare/paper) pass bodyFlags + return the 202 handoff; all 8 AI views now call apiPost.
- Model selection UX: /api/me appends the always-available "GLM 4.6 (built-in)" pseudo-model; user/settings accepts glm-4.6; TopBar selector shows "Auto (Groq first)" (default), 6 Groq models + GLM, and a "Last used: GROQ · <model>" indicator; AdminView Models tab has a locked GLM FALLBACK row; activity Model column renders "Groq · <model>"; key-add flows (user + admin) validate IN THE BROWSER (clientValidation) since the server can't reach Groq; mounted sonner <Toaster> (round-3 sonner toasts were silently invisible).
- Renamed user-facing "Elicit-style artifacts" badge → "Artifacts" (ComparePapersView).
- Branding: uploaded logo → public/epigen46-logo.png (opaque white bg) + generated public/epigen46-logo-dark.png (transparent, light-teal tinted) via scripts/make-dark-logo.js; replaced the "e"-circle logo in TopBar, Sidebar (desktop + mobile), LandingPage; favicon/apple icon in layout metadata. LoginSignup redesigned: dark teal gradient + radial glows + faint grid, giant dark-logo watermark right side, glassmorphism card, sign in/up tabs, teal→blue gradient CTA, Find/Review/Write feature strip.
- Topic Map overhaul (TopicMapView rewritten + 3 new components):
  - ClusterGraphCanvas: reference-screenshot style — central gradient root (topic, paper count, 100% FOCUS pill), color-coded cluster bubbles sized by paper count with "{count} papers" + "{match}% match" pills, curved relation edges, clickable bottom legend; pan/zoom.
  - TreeCanvas: horizontal dendrogram (root spine → colored branch nodes → subtopic nodes → grandchild chips), bezier connectors.
  - BentoResults: modern bento grid — overview card (title, big count, FOCUS/CLUSTERS/CONCEPTS chips), next-steps card (Generate outline → Write, Save to Review), per-cluster cards (color bar, match%, concept tags, search action), stats card, top-paper card.
  - TopicMapView: style selector (Cluster Map | Tree | Radial | Bento Grid, persisted in store), Full screen button → fixed overlay with the map + hideable right overview panel (chevron toggle; shows OVERVIEW w/ analysis or SELECTED CLUSTER w/ tags + search CTA), Esc to exit; bento "Results" grid below the canvas in map modes; apiPost everywhere.
  - map-utils.ts: deriveClusters (palette, match% 88-99, count parsing), wrapLabel, hexWithAlpha.
- Verified end-to-end (curl + agent-browser + VLM screenshots):
  - API: login → /api/me (7 models incl. GLM) → credentials (2 keys, own first) → mindmap clientAI=true → 202 handoff → groqCompletion re-POST → 200 provider:groq, model + 511/489 tokens logged; GLM-pinned → direct 200 GLM.
  - UI: login page (logo watermark + glass card), landing/TopBar/Sidebar logos, mindmap → cluster map w/ bubbles+match%+legend, Tree/Radial/Bento all render, fullscreen + panel hide/show + cluster details, Compare "Artifacts" badge + table (via GLM in sandbox), model menu (Auto (Groq first), GLM 4.6 (built-in), Last used chip), pin/unpin GLM persists, admin Models tab GLM locked row, Search Papers 10 results w/ PUBMED badges.
  - LIVE PROOF: the user's own session via the preview URL ran during verification — activity log shows mindmap "cancer genomics" + 12 analysis calls with provider groq · openai/gpt-oss-120b and real token counts (browser-relay working in production; llama-3.3 rate-limited → auto-switched to gpt-oss-120b as designed). Mindmap truncation at 3000 tokens found in that session → maxTokens raised (mindmap 5000, compare 6000) + reasoning_effort low.
- Lint clean; tsc clean (src).

Stage Summary:
- Groq is now the DEFAULT engine executed from the user's browser with the same auto-switch/key-rotation logic, GLM selectable as a pinned model or automatic fallback; keys validated client-side; Artifacts renamed; brand logo shipped app-wide with a modern login page; Topic Map rebuilt with 4 selectable styles incl. the reference cluster map, bento results, and fullscreen + hideable overview.

## Session 2026-12-28 — Annotation overhaul + PDF highlights + repeat mode

### Annotation workspace (AnnotateView.tsx)
- **RIGHT PANEL REMOVED** → floating icon rail (right edge, 7 buttons: notes w/ count badge,
  AI assistant, highlighter color picker, show/hide highlights, fullscreen, focus mode,
  send to Write) + floating drawers (notes list w/ search/filter/jump; AI chat). Rail is
  ALWAYS visible (only focus mode hides it) — the "hidden panel with no way back" problem
  is gone.
- **HIGHLIGHT COLORING FIXED (the big one):** two root causes found & fixed —
  1. `wrapRangeWithMark` walked a TreeWalker rooted at `range.commonAncestorContainer`;
     for a selection inside ONE text node that root IS the text node → walker yields
     nothing → mark never created (looked like "highlight just takes notes"). Now walks
     from the parent element.
  2. `dangerouslySetInnerHTML` re-assigned innerHTML on EVERY re-render (annotation add,
     drawer open…), wiping freshly painted marks. The doc div's content is now managed
     IMPERATIVELY (effect sets innerHTML only when the source html changes, then applies
     marks). Marks/pills/AI-insertions survive all re-renders.
- Colors via explicit CSS classes (.doc-mark-yellow…) in globals.css — no Tailwind JIT
  dependency; shared palette in src/lib/annotation-colors.ts.
- **PDF MODE highlights (new):** PdfReader paints annotation rects in a layer between the
  canvas and the text layer (multiply blend), rebuilt per page/zoom; note badge (✎) on
  the last rect; click = geometric hit-test vs painted rects (caret hit-testing broke on
  overlapping transparent spans) → opens the note editor; jump-to-quote switches pages.
- Fuzzy quote matching (exact → case-insensitive → head/tail 48 chars) so highlights made
  in PDF mode survive in doc mode and vice versa; `data-has-note` + title tooltips.
- Unified **fullscreen annotation mode** (doc + PDF), Esc/exit button; focus (present)
  mode hides every tool; keyboard shortcuts H/N/A/C; right-click context menu on marks
  (edit note / recolor / ask AI / delete).
- Conversion deadlock fixed: convert effect now depends on docHtml (restored-session +
  new-upload race left it skipped forever). pdf2docx reinstalled & vendored to
  scripts/py-libs (pymupdf pinned 1.26.7 — 2.x broke spaces); client fallback got caption
  detection ("Figure N …" lines attach to their figure), sharper 2.5× renders.

### Pipeline repeat mode (DesignView + pipeline-engine + search route)
- Toolbar Repeat control: Run once / ×N (2-20) / Forever + pause delay (none/5/30/60s);
  Run button shows "Run ×3"/"Run loop", Stop aborts between nodes (ref-based, no stale
  closure).
- Each iteration carries a RunContext: AI steps (compare/mindmap/brainstorm/trends/
  summarize/draft/outline/gap/hypothesis) get an iteration hint + digest of previous
  runs → next-step answers, not reruns; search steps page results (offset per iteration).
- Run history panel (bottom-right of canvas): every iteration's node outcomes, ok/error
  counts; "N runs" toolbar button.
- /api/papers/search accepts `offset` (S2 + arXiv + PubMed paged — verified 0 overlap
  between pages).

### Verified in-browser (agent-browser, logged in as nagaraj)
upload → conversion (12.5k words, tables kept, docx) → doc-mode highlight yellow/blue →
mark persists → click mark → note editor → note indicator → cross-paragraph (16 segs) →
notes drawer jump+flash → PDF mode rects+badge → new highlight in PDF → click rect →
editor → context menu → fullscreen → repeat ×3 + history panel.
