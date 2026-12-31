// Plan pluriannuel — Atterrissage N (pur, testé : tests/fplan/landing.test.ts).
//  Atterrissage = Réel YTD (mois 1…M connus) + estimation des mois à prévoir (M+1…12, plus les mois YTD manquants).
//  Méthodes (par ligne, défaut dans les réglages) :
//   • schedule  : montants connus de l'échéancier (charges fixes, salaire, contrats) sur les mois à prévoir.
//   • seasonal  : mêmes mois l'an passé × ratio YTD N / YTD N-1 (mois comparables uniquement).
//   • run_rate  : moyenne des n derniers mois complets (n = réglages) × nombre de mois à prévoir.
//   • last_year : mêmes mois l'an passé, sans ratio.
//   • manual    : montant restant saisi (null tant qu'il n'est pas saisi).
//  Règles : les ponctuels connus (planificateur, projets ; ScheduleItem.kind ≠ « recurring ») sont TOUJOURS ajoutés en plus
//  et retirés de la base des moyennes/ratios (jamais moyennés). Mois incomplet ou manquant : signalé, exclu des moyennes
//  (réglage « exclude » ; « flag_only » : gardé mais signalé). Première année (aucun N-1 exploitable) : seasonal et last_year
//  passent au rythme moyen, signalé (fallback « run_rate_first_year »). Rien d'exploitable → null (jamais 0).
import { flag, monthRange, monthShort, newExplain, step, markMonth } from "@/lib/fplan/explain";
import type { AsOf, Explain, LandingMethod, MonthActual, PlanLine, PlanSettings, ScheduleItem } from "@/lib/fplan/types";
import { monthIndex, monthKey } from "@/lib/month";
import { r2 } from "@/lib/num";

export type LandingResult = {
  year: number; asOfMonth: number; method: LandingMethod; ytd: number | null; remaining: number | null; landing: number | null;
  /** Ponctuels de l'année N (tous mois) compris dans l'atterrissage : retirés de la base de la référence N+1. */
  oneOffs: number;
  incomplete: boolean; fallback?: "run_rate_first_year"; explain: Explain;
  /** Montant de l'année N écrit à la main (Plan annuel) : `landing` vaut ce montant, `estimate` ce que donnaient les saisies. */
  manual?: boolean; estimate?: number | null;
};

/** Réel de l'année N écrit à la main : il remplace le total calculé (saisies + estimation), gardé dans `estimate`. Aucun mois inventé. */
export function manualYear(l: LandingResult, value: number, known: boolean): LandingResult {
  const estimate = known ? l.landing : null; const explain: Explain = { steps: known ? [...l.explain.steps] : [], monthsUsed: known ? [...l.explain.monthsUsed] : [], flags: ["manual_year"] };
  step(explain, `${l.year}, écrit à la main`, r2(value));
  const { fallback: _f, ...rest } = l;
  return { ...rest, method: "manual", landing: r2(value), remaining: r2(value - (l.ytd ?? 0)), incomplete: false, manual: true, estimate, explain };
}

const METHOD_LABEL: Record<LandingMethod, string> = { schedule: "échéancier", seasonal: "saisonnier", run_rate: "rythme moyen", last_year: "comme l'an passé", manual: "saisie manuelle" };
const isOneOff = (s: ScheduleItem) => s.kind !== "recurring";

/** Atterrissage d'une ligne pour l'année asOf.year. */
export function landing(line: PlanLine, actualsN_1: MonthActual[], actualsN: MonthActual[], schedule: ScheduleItem[], asOf: AsOf,
  settings: Pick<PlanSettings, "runRateMonths" | "incompleteMonths" | "seasonality">, manualRemaining: number | null = null): LandingResult {
  const N = asOf.year; const M = Math.max(0, Math.min(12, asOf.month)); const ex = newExplain();
  const byN = new Map(actualsN.filter((a) => a.year === N).map((a) => [a.month, a]));
  const byN1 = new Map(actualsN_1.filter((a) => a.year === N - 1).map((a) => [a.month, a]));
  const scheduleOf = (y: number, m: number, pred: (s: ScheduleItem) => boolean = () => true) => schedule.filter((s) => s.year === y && s.month === m && pred(s)).reduce((a, s) => a + s.amount, 0);
  // Compte à deux : un mois où seule une personne avait commencé (partial) ne sert pas de base dès qu'un mois des deux existe
  const shared = [...actualsN_1, ...actualsN].some((a) => a.amount != null && !a.partial && (a.year < N || a.month <= M));
  const usable = (a: MonthActual | undefined): a is MonthActual & { amount: number } => !!a && a.amount != null && (a.complete || settings.incompleteMonths === "flag_only") && !(shared && a.partial);
  // base d'un mois pour les moyennes : réel − ponctuels prévus de ce mois (jamais moyennés)
  const base = (y: number, a: MonthActual & { amount: number }) => a.amount - scheduleOf(y, a.month, isOneOff);

  // Réel YTD et mois à prévoir
  let ytdSum = 0; let known = 0; const forecast: number[] = []; let incomplete = false;
  for (let m = 1; m <= M; m++) {
    const a = byN.get(m);
    if (a?.amount != null) { ytdSum += a.amount; known++; }
    else { forecast.push(m); flag(ex, `missing_month:${monthKey(N, m)}`); incomplete = true; }
    if (a && a.amount != null && !a.complete) { flag(ex, `incomplete:${monthKey(N, m)}`); incomplete = true; }
  }
  for (let m = M + 1; m <= 12; m++) forecast.push(m);
  const ytd = known > 0 ? r2(ytdSum) : M === 0 ? 0 : null;
  step(ex, `Réel YTD (${monthRange(N, 1, M)})`, ytd);

  // Rythme moyen : n derniers mois exploitables (N et N-1) jusqu'au dernier mois complet
  const runRate = () => {
    const cand: { y: number; a: MonthActual & { amount: number } }[] = [];
    for (let i = monthIndex(N, M === 0 ? 0 : M); cand.length < settings.runRateMonths && i > monthIndex(N - 2, 12); i--) {
      const y = Math.floor(i / 12); const m = (i % 12) + 1; const a = (y === N ? byN : y === N - 1 ? byN1 : null)?.get(m);
      if (y === N && m > M) continue;
      if (usable(a)) cand.push({ y, a }); else if (a && a.amount != null && !a.complete) incomplete = true;
    }
    if (!cand.length) return null;
    if (cand.length < settings.runRateMonths) flag(ex, `run_rate_short:${cand.length}`);
    cand.forEach((c) => markMonth(ex, c.y, c.a.month));
    if (cand.some((c) => !c.a.complete)) incomplete = true;
    return cand.reduce((s, c) => s + base(c.y, c.a), 0) / cand.length;
  };

  let method = line.method; let fallback: LandingResult["fallback"];
  const hasN1 = Array.from(byN1.values()).some(usable);
  if ((method === "seasonal" || method === "last_year") && !hasN1) { method = "run_rate"; fallback = "run_rate_first_year"; flag(ex, "run_rate_first_year"); }
  if (method === "seasonal" && !settings.seasonality) { method = "run_rate"; flag(ex, "seasonality_off"); }

  let remaining: number | null = null;
  if (forecast.length === 0) remaining = 0;
  else if (method === "schedule" && !schedule.some((s) => s.year === N && !isOneOff(s))) {
    // « échéancier » sans aucune échéance connue pour l'année (ex. revenus saisis par catégorie) : les mois à venir et
    // les mois non remplis sont estimés au rythme moyen (signalé) — jamais comptés pour 0
    flag(ex, "schedule_empty_run_rate");
    const avg = runRate();
    if (avg == null) flag(ex, "no_data");
    else { step(ex, `Moyenne mensuelle (${ex.monthsUsed.length} mois)`, r2(avg)); remaining = avg * forecast.length + forecast.reduce((s, m) => s + scheduleOf(N, m, isOneOff), 0); }
    step(ex, `${METHOD_LABEL.run_rate} × ${forecast.length} mois (aucune échéance)`, remaining == null ? null : r2(remaining));
  } else if (method === "schedule") {
    remaining = forecast.reduce((s, m) => s + scheduleOf(N, m), 0);
    step(ex, `Échéancier (${forecast.length} mois)`, r2(remaining));
  } else if (method === "manual") {
    remaining = manualRemaining;
    if (remaining == null) flag(ex, "manual_missing");
    step(ex, "Montant restant saisi", remaining);
  } else if (method === "run_rate") {
    const avg = runRate();
    if (avg == null) flag(ex, "no_data");
    else { step(ex, `Moyenne mensuelle (${ex.monthsUsed.length} mois)`, r2(avg)); remaining = avg * forecast.length; }
    step(ex, `${METHOD_LABEL.run_rate} × ${forecast.length} mois`, remaining == null ? null : r2(remaining));
  } else {
    // seasonal / last_year : mêmes mois l'an passé (× ratio pour « seasonal »)
    let ratio = 1;
    if (method === "seasonal") {
      let sN = 0, sN1 = 0, n = 0;
      for (let m = 1; m <= M; m++) { const a = byN.get(m), b = byN1.get(m); if (usable(a) && usable(b)) { sN += base(N, a); sN1 += base(N - 1, b); n++; markMonth(ex, N, m); markMonth(ex, N - 1, m); } }
      if (n > 0 && sN1 > 0) ratio = sN / sN1; else flag(ex, "seasonal_ratio_unavailable");
      step(ex, `Ratio YTD ${N} / ${N - 1}`, Math.round(ratio * 10000) / 10000);
    }
    let rr: number | null | undefined; let sum = 0; let ok = true;
    for (const m of forecast) {
      const b = byN1.get(m);
      if (usable(b)) { sum += base(N - 1, b) * ratio; markMonth(ex, N - 1, m); if (!b.complete) incomplete = true; continue; }
      flag(ex, `filled_run_rate:${monthKey(N - 1, m)}`); incomplete = true;
      if (rr === undefined) rr = runRate();
      if (rr == null) { ok = false; break; }
      sum += rr;
    }
    remaining = ok ? sum : null;
    if (!ok) flag(ex, "no_data");
    step(ex, `${METHOD_LABEL[method]} (${forecast.map(monthShort).join(", ")})`, remaining == null ? null : r2(remaining));
  }

  // Ponctuels connus des mois à prévoir : toujours en plus (la méthode « schedule » les compte déjà)
  if (method !== "schedule" && remaining != null) {
    const extra = forecast.reduce((s, m) => s + scheduleOf(N, m, isOneOff), 0);
    if (extra !== 0) { remaining += extra; step(ex, "Ponctuels prévus (en plus)", r2(extra)); }
    if (schedule.some((s) => s.year === N && !isOneOff(s))) flag(ex, "recurring_ignored");
  }
  const oneOffs = r2(schedule.filter((s) => s.year === N && isOneOff(s)).reduce((a, s) => a + s.amount, 0));
  const rem = remaining == null ? null : r2(remaining);
  const land = rem == null ? null : r2((ytd ?? 0) + rem);
  if (incomplete) flag(ex, "incomplete");
  step(ex, `Atterrissage ${N}`, land);
  return { year: N, asOfMonth: M, method, ytd, remaining: rem, landing: land, oneOffs, incomplete, ...(fallback ? { fallback } : {}), explain: ex };
}
