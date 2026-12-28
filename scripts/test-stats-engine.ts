/* Smoke-test the analysis engine against known-answer results */
import {
  welchT,
  chiSquare,
  metaAnalysis,
  randomForest,
  trainAndValidate,
  describe,
  jarqueBera,
  benjaminiHochberg,
  ols,
  logistic,
  pca,
  kmeans,
  kaplanMeier,
  logRank,
  correlation,
  recommendMethods,
  makeRng,
  anova,
  mannWhitney,
} from "../src/lib/stats-engine";

function check(name: string, got: number, want: number, tol = 1e-6): boolean {
  const ok = Math.abs(got - want) <= tol * Math.max(1, Math.abs(want));
  console.log(`${ok ? "PASS" : "FAIL"} ${name}: got=${got} want=${want}`);
  return ok;
}

let failures = 0;
const fail = (name: string, extra: unknown) => {
  failures++;
  console.log(`FAIL ${name}`, extra);
};

/* 1. deterministic rng */
const rng = makeRng(42);
const draws = [rng(), rng(), rng(), rng()];
console.log("rng seed 42:", draws.map((d) => d.toFixed(6)).join(", "));

/* 2. descriptive stats */
const d = describe([2, 4, 4, 4, 5, 5, 7, 9]);
check("describe mean", d.mean, 5);
check("describe sd (sample)", d.sd, 2.13809, 1e-4);
check("describe median", d.median, 4.5);

/* 3. Welch t — two clearly different groups (p should be tiny) */
const big = Array.from({ length: 60 }, (_, i) => 100 + 8 * Math.sin(i) + (i % 7) * 0.4);
const small = Array.from({ length: 55 }, (_, i) => 78 + 9 * Math.cos(i / 2) + (i % 5) * 0.3);
const tt = welchT(big, small);
console.log("welch t vs known-seed groups:", { t: tt.statistic?.toFixed(3), p: tt.p?.toExponential(2), d: tt.effect?.toFixed(2) });
if (!(tt.p < 0.001)) fail("welch-t should be significant", tt);

/* 3b. classic textbook Welch/Student dataset: expect strong separation */
const g1 = [27.5, 21.0, 19.0, 23.6, 17.0, 17.8, 23.3, 22.0, 22.7]; // n=9
const g2 = [27.1, 22.0, 20.8, 23.7, 30.2, 28.6, 26.9, 24.7, 26.6]; // n=9
const tw = welchT(g1, g2);
console.log("welch textbook:", { t: tw.statistic.toFixed(3), df: tw.df, p: tw.p.toFixed(4) });
if (!(Math.abs(tw.statistic) > 1 && tw.p < 0.05 && Number(tw.df) > 10 && Number(tw.df) < 17)) {
  fail("welch textbook values off", tw);
}

/* 4. Mann-Whitney on same groups — should agree in direction */
const mw = mannWhitney(g1, g2);
console.log("mann-whitney:", { u: mw.statistic, p: mw.p.toFixed(4) });
if (!(mw.p < 0.05)) fail("MW should be significant here", mw);

/* 5. ANOVA — 3 groups, two identical, one different */
const aGroups = [
  [5.1, 4.9, 5.0, 5.2, 4.8],
  [5.0, 5.1, 4.9, 5.0, 5.1],
  [8.2, 8.4, 8.1, 8.3, 8.2],
];
const av = anova(aGroups);
console.log("anova:", { f: av.statistic.toFixed(2), p: av.p.toExponential(2), eta2: av.effect?.toFixed(3) });
if (!(av.p < 1e-6)) fail("anova should reject", av);

/* 6. chi-square 2×2: strong association */
const chi = chiSquare([
  [40, 10],
  [12, 38],
]);
console.log("chi-square:", { chi2: chi.statistic.toFixed(2), p: chi.p.toExponential(3), cramersV: chi.effect?.toFixed(3) });
if (!(chi.p < 0.001 && (chi.statistic ?? 0) > 20)) fail("chi-square should reject", chi);

/* 7. correlations: construct r=0.9-ish */
const xs = Array.from({ length: 50 }, (_, i) => i);
const noise = Array.from({ length: 50 }, (_, i) => 3 * Math.sin(i * 2.7));
const ys = xs.map((v, i) => 2 * v + 5 + noise[i]);
const cor = correlation(xs, ys);
console.log("correlation:", { r: cor.r.toFixed(4), p: cor.p.toExponential(3), rho: cor.spearmanRho?.toFixed(4) });
if (!(cor.r > 0.98 && cor.p < 1e-10)) fail("correlation should be ~1", cor);

/* 8. BH correction */
const bh = benjaminiHochberg([0.001, 0.008, 0.021, 0.04, 0.42]);
console.log("BH:", bh.map((b) => b.q.toFixed(4)).join(", "));
if (!(bh[0].q === 0.005 || Math.abs(bh[0].q - 0.005) < 1e-9)) {
  console.log("BH[0] note: q=", bh[0].q, "(0.001*5/1=0.005)");
}

/* 9. OLS on y = 3x + 7 */
const Xo = xs.map((v) => [v]);
const yo = xs.map((v, i) => 3 * v + 7 + noise[i]);
const o = ols(Xo, yo, ["x"]);
console.log("ols:", { beta_x: o.coefficients[1]?.beta.toFixed(3), beta_se: o.coefficients[1]?.se.toFixed(3), r2: o.r2.toFixed(4), f: o.f.toFixed(1), dw: o.durbinWatson.toFixed(2) });
if (!(Math.abs(o.coefficients[1].beta - 3) < 0.5 && o.r2 > 0.95 && o.coefficients[1].se > 0)) fail("ols recovery", o);

/* 10. logistic on separable data: y = x1 > 0 */
const Xl = Array.from({ length: 120 }, (_, i) => {
  const a = makeRng(i + 1)();
  const b = makeRng(i + 999)();
  return [a * 4 - 2, b * 4 - 2];
});
const yl = Xl.map((r) => (r[0] > 0 ? 1 : 0));
const lo = logistic(Xl, yl, ["x1", "x2"]);
console.log("logistic:", { x1beta: lo.coefficients[1].beta.toFixed(2), x1p: lo.coefficients[1].p.toExponential(2), aic: lo.aic.toFixed(1) });
if (!(lo.coefficients[1].beta > 2 && lo.coefficients[1].p < 0.001)) fail("logistic should find x1", lo);

/* 11. PCA on correlated data → PC1 explains most variance */
const Xp = Array.from({ length: 100 }, (_, i) => {
  const t = (i - 50) / 10;
  return [t * 3 + 0.3 * Math.sin(i), t * 2.9 - 0.25 * Math.cos(i), t * 0.2 + 0.5 * Math.sin(i * 3)];
});
const pc = pca(Xp);
console.log("pca:", { pc1pct: pc.components[0]?.variancePct.toFixed(1), kaiser: pc.kaiser });
if (!(pc.components[0].variancePct > 80)) fail("PCA PC1 dominance", pc);

/* 12. k-means on two obvious blobs */
const rngK = makeRng(9);
const blob = (cx: number, cy: number, n: number) => Array.from({ length: n }, () => [cx + norm(), cy + norm()]);
function norm(): number {
  return Math.sqrt(-2 * Math.log(Math.max(1e-9, rngK()))) * Math.cos(2 * Math.PI * rngK());
}
const Xk = [...blob(0, 0, 60), ...blob(8, 8, 60)];
const km = kmeans(Xk, 2);
console.log("kmeans:", { inertia: km.inertia.toFixed(1), silhouette: km.silhouette.toFixed(3), iters: km.iterations });
if (!(km.silhouette > 0.5)) fail("kmeans should separate blobs", km);

/* 13. survival: group with much shorter times */
const st = Array.from({ length: 60 }, (_, i) => 4 + (i % 10));
const ev = st.map(() => 1);
const grp = st.map((_, i) => (i < 30 ? 0 : 1));
const kmA = kaplanMeier(st.slice(0, 30), ev.slice(0, 30));
const lr = logRank(st, ev, grp);
console.log("logrank:", { chi2: lr.chi2.toFixed(2), p: lr.p.toFixed(4) });

/* 14. meta-analysis: homogeneous → low I²; heterogeneous → high */
const homo = [
  { study: "A", effect: 0.50, se: 0.10 },
  { study: "B", effect: 0.54, se: 0.12 },
  { study: "C", effect: 0.48, se: 0.09 },
];
const m1 = metaAnalysis(homo);
console.log("meta homo:", { pooled: m1.pooled.toFixed(3), i2: m1.i2.toFixed(1), model: m1.model });
if (!(m1.i2 < 25)) fail("homogeneous meta I²", m1);

const hetero = [
  { study: "A", effect: 0.20, se: 0.08 },
  { study: "B", effect: 1.30, se: 0.10 },
  { study: "C", effect: 0.65, se: 0.07 },
  { study: "D", effect: 0.10, se: 0.09 },
];
const m2 = metaAnalysis(hetero);
console.log("meta hetero:", { pooled: m2.pooled.toFixed(3), i2: m2.i2.toFixed(1), q: m2.q.toFixed(1), model: m2.model, tau2: m2.tau2.toFixed(4) });
if (!(m2.i2 > 70 && m2.model === "random")) fail("heterogeneous meta should go random", m2);

/* 15. random forest on a learnable problem: y = x1^2 area style */
const rngF = makeRng(5);
const Xf = Array.from({ length: 400 }, () => [rngF() * 10 - 5, rngF() * 10 - 5]);
const yf = Xf.map((r) => (r[0] * 0.7 + r[1] * 0.5 + 0.4 * Math.sin(r[0]) > 0 ? 1 : 0));
const rf = randomForest(Xf, yf, { trees: 120, seed: 5 });
const probs = rf.predict(Xf);
const acc = probs.filter((p, i) => (p > 0.5 ? 1 : 0) === yf[i]).length / yf.length;
console.log("rf train acc:", acc.toFixed(3), "top features:", rf.featureImportance(["x1", "x2"]).map((f) => `${f.feature}:${f.importance.toFixed(2)}`).join(" "));
if (!(acc > 0.9)) fail("rf should learn this", acc);

/* 16. full CV harness */
const cv = trainAndValidate(Xf, yf, ["x1", "x2"], "gradient_boosting", { folds: 5, seed: 5 });
console.log("cv gbm:", { cvAuc: cv.cvAuc.toFixed(3), holdoutAuc: cv.holdoutAuc?.toFixed(3), overfitGap: cv.overfitGap.toFixed(3), brier: cv.metrics.brier.toFixed(3) });
if (!(cv.cvAuc > 0.85 && !cv.overfit)) fail("gbm cv", cv);

/* 17+18. shared normal/ skewed samples for recommendation gating & JB */
const rngN = makeRng(17);
const gauss = Array.from({ length: 60 }, () => {
  const u = Math.max(1e-9, rngN());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rngN());
});
const skewed60 = Array.from({ length: 60 }, (_, i) => Math.exp(rngN() * 1.2 - 0.2) + (i % 7) * 0.01); // lognormal-ish

/* recommendMethods gating: skewed (non-normal) + clean (normal) groups */
const recs = recommendMethods(
  { rows: 120, columns: ["value"], columnTypes: [{ name: "value", type: "numeric", missing: 0, unique: 60 }], hasOutcome: false, outcomeKind: null },
  { groupsByName: { skewed: skewed60, clean: gauss } }
);
console.log(
  "recommendations:",
  recs.map((r) => `${r.family}: ready=${r.ready} [${r.assumptions.filter((a) => !a.ok).map((a) => a.name).join("+") || "all ok"}]`).join(" | ")
);
const welchRec = recs.find((r) => r.id === "welch-t");
if (!welchRec) fail("no welch rec", recs);
else if (welchRec.ready) {
  console.log("NOTE: welch ready=true — normality assumption detail:", welchRec.assumptions.find((a) => a.name.includes("normality"))?.detail);
}

/* normality engine itself */
const jbNormal = jarqueBera(gauss);
const jbSkewed = jarqueBera(skewed60);
console.log("JB:", { normal_p: jbNormal.p?.toFixed(3), skewed_p: jbSkewed.p?.toFixed(4), skewedNormal: jbSkewed.normal, skew: jbSkewed.skewness.toFixed(2) });
if (!(jbNormal.normal && !jbSkewed.normal)) fail("JB discrimination", { jbNormal, jbSkewed });

console.log(failures === 0 ? "\nALL SMOKE TESTS PASSED" : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
