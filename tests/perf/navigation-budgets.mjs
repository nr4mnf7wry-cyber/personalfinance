// Budgets de performance de la navigation (contrôlés en CI, job « perf »).
// Pour chaque navigation principale, sur ordinateur puis sur un mobile bridé (processeur ×4, 150 ms de latence,
// 1,6 Mbit/s) : clic → premier changement visuel, clic → page interactive, INP du clic.
// Chaque navigation est mesurée 3 fois ; on retient la médiane. Échec (code 1) si un budget est dépassé.
//   node tests/perf/navigation-budgets.mjs [--port 3123] [--out perf-results.json]
/* eslint-disable no-console */
import { writeFileSync, appendFileSync } from "node:fs";
import { chromium } from "playwright";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PORT = +arg("--port", process.env.PORT || 3123);
const OUT = arg("--out", "perf-results.json");
const RUNS = +arg("--runs", 3);
const BUDGET = { first: 100, inp: 200, interactive: { desktop: 500, mobile: 1000 } };
const NAVS = [
  ["Vue d'ensemble → Plan", "/dashboard", 'a[href="/plan"]'],
  ["Plan → Patrimoine", "/plan", 'a[href="/patrimoine"]'],
  ["Investissements → Fiscalité", "/patrimoine/investissements", 'a[href="/patrimoine/fiscalite"]'],
  ["Plan → Projection", "/plan", 'a[href="/plan/projection"]'],
  ["Ouvrir + Saisie", "/dashboard", 'a[href^="/input"]'],
];
const median = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

async function measure(browser, mobile) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => {
    window.__lt = []; window.__ev = [];
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push({ s: e.startTime, d: e.duration }))).observe({ type: "longtask", buffered: true }); } catch {}
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__ev.push({ n: e.name, s: e.startTime, d: e.duration }))).observe({ type: "event", durationThreshold: 16, buffered: true }); } catch {}
  });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await p.goto(`http://localhost:${PORT}/login`); await p.fill("#f1", "demo@demo.com"); await p.fill("#f2", "demo1234"); await p.keyboard.press("Enter");
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
  if (mobile) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
  }
  const out = [];
  for (const [label, from, sel] of NAVS) {
    const runs = [];
    for (let r = 0; r < RUNS; r++) {
      await p.goto(`http://localhost:${PORT}${from}`, { waitUntil: "networkidle" }); await p.waitForTimeout(mobile ? 3000 : 1500);
      await p.evaluate(() => {
        window.__lt = []; window.__ev = []; window.__t0 = performance.now(); window.__tc = null; window.__mut = null; window.__f = []; window.__vt = null;
        document.addEventListener("pointerdown", (e) => { if (window.__tc == null) window.__tc = e.timeStamp; }, { capture: true, once: true });
        const mo = new MutationObserver(() => { if (window.__mut == null) window.__mut = performance.now(); mo.disconnect(); });
        mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
        const raf = (t) => { window.__f.push(t); if (performance.now() - window.__t0 < 8000) requestAnimationFrame(raf); }; requestAnimationFrame(raf);
        const o = document.__svt || document.startViewTransition?.bind(document);
        if (o) { document.__svt = o; document.startViewTransition = (cb) => { const v = o(cb); window.__vt = {}; v.updateCallbackDone.then(() => (window.__vt.updated = performance.now())).catch(() => {}); return v; }; }
      });
      const link = p.locator(sel).filter({ visible: true }).first();
      const target = (await link.getAttribute("href"))?.split("?")[0];
      await link.click();
      let ready = null;
      for (let i = 0; i < 400 && ready == null; i++) {
        const ok = await p.evaluate(() => { const m = document.querySelector("main"); return !!m && !m.querySelector('.animate-pulse, [aria-busy="true"]') && m.innerText.length > 50; }).catch(() => false);
        if (ok && new URL(p.url()).pathname === target) ready = await p.evaluate(() => performance.now());
        else await p.waitForTimeout(25);
      }
      // Interactif : prêt, puis 500 ms sans tâche longue
      let quiet = 0, last = 0;
      for (let i = 0; i < 200 && quiet < 500; i++) { await p.waitForTimeout(50); const m = await p.evaluate(() => Math.max(0, ...window.__lt.map((e) => e.s + e.d))); if (m > last) { last = m; quiet = 0; } else quiet += 50; }
      for (let i = 0; i < 50; i++) { if (await p.evaluate(() => !window.__vt || window.__vt.updated != null)) break; await p.waitForTimeout(100); }
      const m = await p.evaluate(({ ready, last }) => {
        const click = window.__tc ?? window.__t0;
        const after = Math.max(window.__mut ?? 0, window.__vt?.updated ?? 0);
        const frame = window.__f.find((x) => x >= after);
        const inp = Math.max(0, ...window.__ev.filter((e) => e.s >= click - 5 && ["pointerdown", "pointerup", "click", "touchstart", "touchend", "mousedown", "mouseup"].includes(e.n)).map((e) => e.d));
        return { first: frame == null ? null : frame - click, interactive: ready == null ? null : Math.max(ready, last, frame ?? 0) - click, inp };
      }, { ready, last });
      runs.push(m);
    }
    const res = { label, first: median(runs.map((x) => x.first)), interactive: median(runs.map((x) => x.interactive)), inp: median(runs.map((x) => x.inp)) };
    for (const k of ["first", "interactive", "inp"]) res[k] = res[k] == null ? null : Math.round(res[k]);
    out.push(res);
  }
  // Non-régression : la projection « Selon le plan » sort de son chargement (elle se relançait sans fin) et le reste.
  if (!mobile) {
    await p.goto(`http://localhost:${PORT}/plan/projection?mode=plan`);
    const busy = () => p.locator("main .animate-pulse").count();
    for (let i = 0; i < 60 && (await busy()); i++) await p.waitForTimeout(250);
    for (let i = 0; i < 10; i++) { await p.waitForTimeout(200); if (await busy()) { console.error("Projection « Selon le plan » bloquée en chargement"); process.exit(1); } }
  }
  await ctx.close();
  return out;
}

const browser = await chromium.launch();
const results = { desktop: await measure(browser, false), mobile: await measure(browser, true) };
await browser.close();
writeFileSync(OUT, JSON.stringify(results, null, 1));

const fails = [];
const lines = ["| Navigation | Appareil | Clic → 1er changement | Clic → interactif | INP |", "|---|---|---|---|---|"];
for (const dev of ["desktop", "mobile"]) for (const r of results[dev]) {
  const lim = BUDGET.interactive[dev];
  const ok = (v, max) => (v != null && v < max ? `${v} ms` : `**${v ?? "—"} ms ✗**`);
  if (!(r.first != null && r.first < BUDGET.first)) fails.push(`${r.label} (${dev}) : 1er changement ${r.first} ms ≥ ${BUDGET.first} ms`);
  if (!(r.interactive != null && r.interactive < lim)) fails.push(`${r.label} (${dev}) : interactif ${r.interactive} ms ≥ ${lim} ms`);
  if (!(r.inp < BUDGET.inp)) fails.push(`${r.label} (${dev}) : INP ${r.inp} ms ≥ ${BUDGET.inp} ms`);
  lines.push(`| ${r.label} | ${dev === "desktop" ? "Ordinateur" : "Mobile bridé"} | ${ok(r.first, BUDGET.first)} | ${ok(r.interactive, lim)} | ${ok(r.inp, BUDGET.inp)} |`);
}
const md = `### Budgets de navigation\n\nBudgets : 1er changement < ${BUDGET.first} ms · interactif < ${BUDGET.interactive.desktop} ms (ordinateur) / < ${BUDGET.interactive.mobile} ms (mobile) · INP < ${BUDGET.inp} ms. Médiane de ${RUNS} mesures.\n\n${lines.join("\n")}\n`;
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
if (fails.length) { console.error("Budgets dépassés :\n- " + fails.join("\n- ")); process.exit(1); }
