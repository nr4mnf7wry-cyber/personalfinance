"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { errorOf, getJson, sendJson } from "@/lib/api";
import { allocate, driftFromTarget } from "@/lib/finance/allocation";
import { evaluateInsights, applyStates, InsightStateRow, Insight } from "@/lib/finance/insightsEngine";
import { pensionContributionsByYear } from "@/lib/finance/valuation";
import { softLimitStatus } from "@/lib/flux/flow";
import type { GoalView } from "@/lib/goals/verdict";
import type { GoalsData } from "@/lib/hooks/useGoalsData";
import type { Preferences } from "@/lib/hooks/usePreferences";
import { pensionSavingsStatus, deadline } from "@/lib/tax/params";

const CLASS_LABEL: Record<string, string> = { equity: "Actions", bond: "Obligations", mixed: "Mixte", real_estate: "Immobilier", cash: "Liquidités", other: "Autre" };

// Alertes : le moteur de signaux tourne en arrière-plan ; seules 1 à 2 alertes importantes sont montrées,
// là où elles s'appliquent (plus de page Signaux ni de revue mensuelle).
// Objectifs : statut et versements du PLAN (views, usePlanGoals) ; sans plan calculé, aucune alerte d'objectif en retard.
export function useAlerts(s: any, prefs: Preferences, prefsReady: boolean, gd?: GoalsData, max = 2, views?: Map<string, GoalView>) {
  const [states, setStates] = useState<InsightStateRow[]>([]);
  const plans = gd?.plans;
  const now = useMemo(() => new Date(), []);
  useEffect(() => {
    getJson("/api/insights/state", []).then(setStates).catch(() => {});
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
      budgetRows: softLimitStatus(s.entries, s.categories, y, m).map((r) => ({ name: r.name, budget: r.limit, actual: r.spent })),
      goals: (gd?.plans ?? []).filter((p) => !p.goal.archived && p.goal.status !== "closed").map((p) => {
        const v = views?.get(p.goal.id); const inc = v?.options.find((o) => o.kind === "increase");
        return { id: p.goal.id, name: p.goal.name, type: p.goal.type, feasibility: v?.status ?? "unknown", current: p.input.current,
          required: v?.perMonth != null && inc && inc.kind === "increase" ? Math.round((v.perMonth + inc.perMonth) * 100) / 100 : v?.perMonth ?? null, planned: v?.perMonth ?? null };
      }),
      avgFixed: gd?.sources.avgFixed ?? null,
      closedMonths: closed,
      holdings: s.portfolio.items.map((i: any) => ({ name: s.instruments.find((x: any) => x.id === i.key)?.name ?? i.key, status: i.status, priceDate: i.price?.date ?? null })),
      drift: Object.keys(targets).length ? driftFromTarget(classRows, targets) : [],
      pension: ps && ps.ok ? { remaining: ps.remaining, deadline: deadline(s.taxParams, "pension.deadline_mmdd", y) } : null,
      simulatedGoals: (prefs.lastSimulation?.goals ?? []).map((g) => ({ ...g, at: prefs.lastSimulation!.at })),
      employer: s.employer.instrumentIds.size || (prefs.employerPlans ?? []).length ? {
        events: s.employer.timeline,
        concentrationPct: s.employerShareOfNetWorth, // même calcul que le panneau Répartition (valeur de marché, même date)
        windows: (prefs.employerPlans ?? []).filter((p) => p.nextWindow).map((p) => ({ plan: p.name, date: p.nextWindow! })),
        missingValue: s.employer.missingAcquisitionValue,
      } : undefined,
    }, prefs.insightRules as any);
    return list;
  }, [s, prefs, prefsReady, now, plans, views, gd?.sources.avgFixed]); // eslint-disable-line react-hooks/exhaustive-deps
  const insights = useMemo(() => applyStates(all, states, now), [all, states, now]);
  const toast = useToast();
  const act = useCallback(async (i: Insight, action: "dismiss" | "snooze") => {
    let before: InsightStateRow[] = [];
    setStates((x) => { before = x; return [...x.filter((r) => !(r.ruleKey === i.ruleKey && r.subjectKey === i.subjectKey)), { ruleKey: i.ruleKey, subjectKey: i.subjectKey, status: action === "dismiss" ? "dismissed" : "snoozed", snoozedUntil: action === "snooze" ? new Date(Date.now() + 7 * 86_400_000).toISOString() : null }]; });
    const r = await sendJson("/api/insights/state", "POST", { ruleKey: i.ruleKey, subjectKey: i.subjectKey, action, days: 7 }).catch(() => null);
    if (r?.ok) return;
    // échec : l'alerte réapparaît tout de suite (et non à la prochaine visite), avec un message
    setStates(before);
    toast(await errorOf(r, "Alerte non mise à jour."), "error");
  }, [toast]);

  // Les plus importantes d'abord (« action » avant « attention »), au plus `max`
  const top = useMemo(() => [...insights].sort((a, b) => (a.severity === "action" ? 0 : 1) - (b.severity === "action" ? 0 : 1)).slice(0, max), [insights, max]);
  return { alerts: top, act, ready: !s.loading && prefsReady };
}
