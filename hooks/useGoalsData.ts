"use client";
// Objectifs + flux : une seule source pour Flux, Projets & objectifs et la Vue d'ensemble.
import { useCallback, useEffect, useMemo, useState } from "react";
import { getJson } from "@/lib/api";
import type { Entry } from "@/lib/finance/aggregate";
import { debtRemaining } from "@/lib/finance/metrics";
import { averageCapacity, computeMonthFlow, type MonthFlowRow } from "@/lib/flux/flow";
import { resolveGoal, type GoalRow, type Sources } from "@/lib/goals/current";
import { planGoal } from "@/lib/goals/plan";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

export function avgFixedCharges(entries: Entry[], year: number, month: number, n = 6, min = 3) {
  const vals: number[] = [];
  for (let k = 1; k <= 24 && vals.length < n; k++) {
    const i = year * 12 + (month - 1) - k; const y = Math.floor(i / 12), m = (i % 12) + 1;
    const f = entries.filter((e) => e.year === y && e.month === m && e.group === "fixes");
    if (f.length) vals.push(f.reduce((a, e) => a + e.amount, 0));
  }
  return vals.length >= min ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length * 100) / 100 : null;
}

export function useGoalsData() {
  return useGoalsDataFrom(useWealthSnapshot());
}
/** Variante qui réutilise un instantané déjà calculé par la page (évite de tout recalculer deux fois). */
export function useGoalsDataFrom(s: ReturnType<typeof useWealthSnapshot>) {
  const [goals, setGoals] = useState<GoalRow[] | null>(null);
  const [flows, setFlows] = useState<MonthFlowRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => Promise.all([getJson<GoalRow[]>("/api/goals"), getJson<MonthFlowRow[]>("/api/flow", [])])
    .then(([g, f]) => { setGoals(g); setFlows(f); setError(null); }).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { load(); }, [load]);

  const now = new Date(); const Y = now.getFullYear(), M = now.getMonth() + 1;
  const entries = s.entriesAll as Entry[];
  const sources: Sources = useMemo(() => {
    const items = (s.portfolio?.items ?? []) as { key: string; valueEur: number | null }[];
    const pensionIds = new Set((s.instruments as any[]).filter((i) => i.isPensionSavings).map((i) => i.id));
    const pensionItems = items.filter((i) => pensionIds.has(i.key));
    return {
      liquid: s.liquidBalance ?? null,
      investments: s.portfolio && s.portfolio.complete ? Math.round(s.portfolio.marketValue * 100) / 100 : null,
      pension: pensionItems.length && pensionItems.every((i) => i.valueEur != null) ? Math.round(pensionItems.reduce((a, i) => a + (i.valueEur ?? 0), 0) * 100) / 100 : pensionItems.length ? null : 0,
      avgFixed: avgFixedCharges(entries, Y, M),
      debts: (s.debts as any[]).map((d) => ({ id: d.id, amount: d.amount, label: d.label ?? d.name ?? "Dette", remaining: Math.round(debtRemaining([d]) * 100) / 100 })),
    };
  }, [s.portfolio, s.instruments, s.liquidBalance, s.debts, entries, Y, M]);
  const capacity = useMemo(() => averageCapacity(entries, Y, M), [entries, Y, M]);
  const active = useMemo(() => (goals ?? []).filter((g) => !g.archived && g.status !== "closed"), [goals]);
  const plans = useMemo(() => (goals ?? []).map((g) => { const r = resolveGoal(g, sources); return { goal: g, ...r, plan: planGoal(r.input, capacity.value) }; }), [goals, sources, capacity.value]);
  const flowOf = useCallback((year: number, month: number) => computeMonthFlow(entries, year, month,
    { row: flows.find((f) => f.year === year && f.month === month) ?? null, goals: active }), [entries, flows, active]);
  const loading = s.loading || goals == null; const err = error ?? s.error;
  return useMemo(() => ({ snapshot: s, loading, error: err, goals: goals ?? [], active, flows, plans, capacity, sources, flowOf, reload: load }),
    [s, loading, err, goals, active, flows, plans, capacity, sources, flowOf, load]);
}
export type GoalsData = ReturnType<typeof useGoalsData>;
