"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { evaluateInsights, applyStates, InsightStateRow, Insight } from "@/lib/insightsEngine";
import { buildMonthlyReview, isMonthComplete, MonthlyReviewContent } from "@/lib/monthlyReview";
import { computeBudgetRows, budgetTotals } from "@/lib/budget";
import { allocate, driftFromTarget } from "@/lib/allocation";
import { portfolioAt, pensionContributionsByYear } from "@/lib/valuation";
import { debtRemaining, holdings, investedCapital, privateValue } from "@/lib/metrics";
import { pensionSavingsStatus, deadline } from "@/lib/tax";
import { rateOf } from "@/lib/rates";
import { concentrationPct } from "@/lib/employerEquity";
import type { Preferences } from "@/lib/usePreferences";

const CLASS_LABEL: Record<string, string> = { equity: "Actions", bond: "Obligations", mixed: "Mixte", real_estate: "Immobilier", cash: "Liquidités", other: "Autre" };

/** Construit l'entrée de la revue d'un mois à partir des données partagées. */
export function reviewInputFor(s: any, prefs: Preferences, goals: { name: string; targetAmount: number }[], year: number, month: number, now: Date) {
  const end = new Date(year, month, 0), start = new Date(year, month - 1, 0);
  const bal = (y: number, m: number) => s.balancesCapped.find((b: any) => b.year === y && b.month === m)?.endBalance ?? null;
  const py = month === 1 ? year - 1 : year, pm = month === 1 ? 12 : month - 1;
  const lStart = bal(py, pm) ?? s.balancesCapped.find((b: any) => b.year === year && b.month === month)?.startBalance ?? null;
  const lEnd = bal(year, month);
  const pS = portfolioAt(s.transactions, s.instruments, s.histories, s.rates, start), pE = portfolioAt(s.transactions, s.instruments, s.histories, s.rates, end);
  const dS = debtRemaining(s.debts, start), dE = debtRemaining(s.debts, end);
  const t = s.monthTotals.find((m: any) => m.year === year && m.month === month);
  const ok = lStart != null && lEnd != null && pS.complete && pE.complete;
  const cats = s.categories.filter((c: any) => c.group === "fixes" || c.group === "variables");
  const sumFor = (name: string, group: string, y: number, m: number) => s.entries.filter((e: any) => e.year === y && e.month === m && e.category === name && e.group === group).reduce((a: number, e: any) => a + e.amount, 0);
  const prev3 = [1, 2, 3].map((k) => { const d = new Date(year, month - 1 - k, 1); return [d.getFullYear(), d.getMonth() + 1]; });
  const rows = computeBudgetRows(s.entries, s.categories, year, month);
  const pensionIds = new Set<string>(s.instruments.filter((i: any) => i.isPensionSavings).map((i: any) => i.id));
  const ps = pensionIds.size ? pensionSavingsStatus(s.taxParams, year, pensionContributionsByYear(s.transactions, pensionIds)[year] ?? 0, prefs.pensionRegime?.[String(year)] ?? "30") : null;
  return {
    year, month, now, monthTotals: s.monthTotals,
    budget: (() => { const b = budgetTotals(rows); return b.totalBudget > 0 ? { totalBudget: b.totalBudget, actualBudgeted: b.actualBudgeted } : null; })(),
    categoryActuals: cats.map((c: any) => {
      const prevVals = prev3.map(([y, m]) => sumFor(c.name, c.group, y, m)).filter((v) => v > 0);
      return { name: c.name, actual: sumFor(c.name, c.group, year, month), avgPrev: prevVals.length ? prevVals.reduce((a, b) => a + b, 0) / prevVals.length : null };
    }),
    netWorth: ok ? { start: lStart! + pS.marketValue - dS, end: lEnd! + pE.marketValue - dE, liquidDelta: lEnd! - lStart!, investDelta: pE.marketValue - pS.marketValue, netInvested: t?.netInvested ?? 0, debtDelta: dE - dS }
      : { start: null, end: null, liquidDelta: null, investDelta: null, netInvested: t?.netInvested ?? 0, debtDelta: null },
    dividendsNet: s.dividends.filter((d: any) => { const x = new Date(d.date); return x.getFullYear() === year && x.getMonth() + 1 === month; }).reduce((a: number, d: any) => a + d.net * rateOf(s.rates, d.currency), 0),
    // Même définition que le tableau de bord (s.grossAssets) : liquidités + coté (base choisie,
    // positions sans prix au coût) + non coté (dernière valorisation connue)
    goals: goals.map((g) => ({ name: g.name, target: g.targetAmount, current: (lEnd ?? 0)
      + (s.valuationBasis === "market" ? pE.marketValue + pE.costOfUnvalued : investedCapital(holdings(s.transactions, end), s.rates).total)
      + privateValue(s.privateInvestments, s.rates) })),
    pension: ps && ps.ok ? { year, remaining: ps.remaining, ceiling: ps.ceiling } : null,
  };
}

export function useInsightsAndReview(s: any, prefs: Preferences, prefsReady: boolean) {
  const [states, setStates] = useState<InsightStateRow[]>([]);
  const [goals, setGoals] = useState<{ name: string; targetAmount: number }[]>([]);
  const [lastReview, setLastReview] = useState<{ year: number; month: number } | null>(null);
  const now = useMemo(() => new Date(), []);
  useEffect(() => {
    fetch("/api/insights/state").then((r) => (r.ok ? r.json() : [])).then(setStates).catch(() => {});
    fetch("/api/goals").then((r) => (r.ok ? r.json() : [])).then(setGoals).catch(() => {});
  }, []);

  const all: Insight[] = useMemo(() => {
    if (s.loading || !prefsReady) return [];
    const y = now.getFullYear(), m = now.getMonth() + 1;
    const closed = s.monthTotals.filter((t: any) => t.year < y || (t.year === y && t.month < m))
      .map((t: any) => ({ year: t.year, month: t.month, savingsRate: t.savingsRate, hasEntries: t.revenus > 0 || t.depenses > 0, hasBalances: t.hasBalances }));
    const valued = s.portfolio.items.filter((i: any) => i.valueEur != null);
    const classRows = allocate(valued.map((v: any) => { const c = s.instruments.find((i: any) => i.id === v.key)?.assetClass; return { key: v.key, valueEur: v.valueEur, bucket: c ? CLASS_LABEL[c] ?? c : "Non renseigné" }; }));
    const targets = prefs.targetAllocation ?? {};
    const pensionIds = new Set<string>(s.instruments.filter((i: any) => i.isPensionSavings).map((i: any) => i.id));
    const ps = pensionIds.size ? pensionSavingsStatus(s.taxParams, y, pensionContributionsByYear(s.transactions, pensionIds)[y] ?? 0, prefs.pensionRegime?.[String(y)] ?? "30") : null;
    const list = evaluateInsights({
      now,
      budgetRows: computeBudgetRows(s.entries, s.categories, y, m).map((r) => ({ name: r.name, budget: r.budget, actual: r.actual })),
      closedMonths: closed,
      holdings: s.portfolio.items.map((i: any) => ({ name: s.instruments.find((x: any) => x.id === i.key)?.name ?? i.key, status: i.status, priceDate: i.price?.date ?? null })),
      drift: Object.keys(targets).length ? driftFromTarget(classRows, targets) : [],
      pension: ps && ps.ok ? { remaining: ps.remaining, deadline: deadline(s.taxParams, "pension.deadline_mmdd", y) } : null,
      simulatedGoals: (prefs.lastSimulation?.goals ?? []).map((g) => ({ ...g, at: prefs.lastSimulation!.at })),
      employer: s.employer.instrumentIds.size || (prefs.employerPlans ?? []).length ? {
        events: s.employer.timeline,
        concentrationPct: concentrationPct(s.employer.vestedValue, s.totalWealth),
        windows: (prefs.employerPlans ?? []).filter((p) => p.nextWindow).map((p) => ({ plan: p.name, date: p.nextWindow! })),
        missingValue: s.employer.missingAcquisitionValue,
      } : undefined,
    }, prefs.insightRules as any);
    return list;
  }, [s, prefs, prefsReady, now]);
  const insights = useMemo(() => applyStates(all, states, now), [all, states, now]);
  // Signaux masqués (ignorés ou reportés), avec leur état — pour pouvoir les réactiver
  const hidden = useMemo(() => {
    const shown = new Set(insights.map((i) => `${i.ruleKey}:${i.subjectKey}`));
    return all.filter((i) => !shown.has(`${i.ruleKey}:${i.subjectKey}`))
      .map((i) => ({ ...i, state: states.find((r) => r.ruleKey === i.ruleKey && r.subjectKey === i.subjectKey) ?? null }));
  }, [all, insights, states]);

  const act = useCallback(async (i: Insight, action: "dismiss" | "snooze") => {
    setStates((x) => [...x.filter((r) => !(r.ruleKey === i.ruleKey && r.subjectKey === i.subjectKey)), { ruleKey: i.ruleKey, subjectKey: i.subjectKey, status: action === "dismiss" ? "dismissed" : "snoozed", snoozedUntil: action === "snooze" ? new Date(Date.now() + 7 * 86_400_000).toISOString() : null }]);
    await fetch("/api/insights/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ruleKey: i.ruleKey, subjectKey: i.subjectKey, action, days: 7 }) }).catch(() => {});
  }, []);

  const reset = useCallback(async (i: Insight) => {
    setStates((x) => x.filter((r) => !(r.ruleKey === i.ruleKey && r.subjectKey === i.subjectKey)));
    await fetch("/api/insights/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ruleKey: i.ruleKey, subjectKey: i.subjectKey, action: "reset" }) }).catch(() => {});
  }, []);

  // Revue du dernier mois clos : générée et archivée automatiquement une fois le mois complet
  useEffect(() => {
    if (s.loading || !prefsReady || !s.pricesReady) return;
    const d = new Date(now.getFullYear(), now.getMonth() - 1, 1), y = d.getFullYear(), m = d.getMonth() + 1;
    const t = s.monthTotals.find((x: any) => x.year === y && x.month === m);
    if (!isMonthComplete(t, y, m, now)) return;
    const content: MonthlyReviewContent = buildMonthlyReview(reviewInputFor(s, prefs, goals, y, m, now));
    fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ year: y, month: m, content }) })
      .then((r) => (r.ok ? setLastReview({ year: y, month: m }) : null)).catch(() => {});
  }, [s.loading, s.pricesReady, prefsReady, goals]); // eslint-disable-line react-hooks/exhaustive-deps

  return { insights, hidden, ready: !s.loading && prefsReady, act, reset, lastReview };
}
