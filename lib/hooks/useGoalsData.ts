"use client";
// Objectifs + flux : une seule source pour Plan (Ce mois, Objectifs, Projection) et la Vue d'ensemble.
// Montant actuel : calculé à partir des sources liées (comptes, placements, épargne-pension, épargne totale), réparties
// par priorité ou parts fixes (lib/goals/sources.ts) ; sans source liée, calcul historique par type (lib/goals/current.ts).
// Capacité d'épargne : celle des Hypothèses (par défaut, épargne réelle moyenne des 6 derniers mois).
import { useCallback, useEffect, useMemo, useState } from "react";
import { getJson } from "@/lib/api";
import type { Entry } from "@/lib/finance/aggregate";
import { debtRemaining } from "@/lib/finance/metrics";
import { computeMonthFlow, type MonthFlowRow } from "@/lib/flux/flow";
import { resolveGoal, type GoalRow, type Sources } from "@/lib/goals/current";
import { planGoal } from "@/lib/goals/plan";
import { allocateGoals, type GoalSource, type SourceValue } from "@/lib/goals/sources";
import { useAssumptionsFrom } from "@/lib/hooks/useAssumptions";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { blendedReturn } from "@/lib/plan/assumptions";
import { latestSavingsStock } from "@/lib/savings/savings";

const endOfMonth = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
const todayIso = () => new Date().toISOString().slice(0, 10);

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
  const [goals, setGoals] = useState<(GoalRow & { sources?: GoalSource[] | null })[] | null>(null);
  const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);
  const assumptions = useAssumptionsFrom(s);
  const [flows, setFlows] = useState<MonthFlowRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => Promise.all([getJson<GoalRow[]>("/api/goals"), getJson<MonthFlowRow[]>("/api/flow", []), getJson<{ id: string; name: string }[]>("/api/accounts", [])])
    .then(([g, f, a]) => { setGoals(g); setFlows(f); setAccounts(a); setError(null); }).catch((e) => setError((e as Error).message)), []);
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
  // Valeur de chaque source possible (avec sa date de valeur) — jamais de valeur de remplacement
  const sourceValues = useMemo(() => {
    const m = new Map<string, SourceValue>();
    const asOfLiquid = s.liquidAsOf ? endOfMonth(s.liquidAsOf.year, s.liquidAsOf.month) : null;
    m.set("account:", { key: "account:", label: "Tous les comptes (liquidités)", value: s.liquidBalance ?? null, asOf: asOfLiquid, reason: "Aucun solde de fin de mois saisi" });
    for (const a of accounts) {
      const row = [...(s.balancesCapped as any[])].filter((b) => b.accountBalances && b.accountBalances[a.id] != null).sort((x, y) => y.year * 12 + y.month - (x.year * 12 + x.month))[0];
      m.set(`account:${a.id}`, { key: `account:${a.id}`, label: a.name, value: row ? row.accountBalances[a.id] : null, asOf: row ? endOfMonth(row.year, row.month) : null, reason: `Solde de « ${a.name} » jamais confirmé (Saisie › Soldes)` });
    }
    for (const it of (s.portfolio?.items ?? []) as any[]) {
      const name = (s.instruments as any[]).find((i) => i.id === it.key)?.name ?? it.key;
      m.set(`position:${it.key}`, { key: `position:${it.key}`, label: name, value: it.valueEur ?? null, asOf: todayIso(), reason: `Cours manquant : ${name}` });
    }
    m.set("pension:", { key: "pension:", label: "Épargne-pension", value: sources.pension, asOf: todayIso(), reason: "Valeur de l'épargne-pension indisponible" });
    // Épargne totale : MÊME définition que la Vue d'ensemble (lib/savings.latestSavingsStock) — liquidités + placements
    // + épargne-pension à la fin du mois du dernier solde, sans non coté (audit L7)
    const st = latestSavingsStock(s.balancesCapped as any[], { tx: s.transactions as any[], instruments: s.instruments as any[], histories: s.histories, rates: s.rates });
    m.set("savings:", { key: "savings:", label: "Épargne totale (liquidités + placements + épargne-pension)", value: st?.total ?? null,
      asOf: st ? endOfMonth(st.year, st.month) : null, reason: !st ? "Aucun solde de fin de mois saisi" : `Valeur des placements incomplète (cours ou taux manquant : ${st.missing.join(", ")})` });
    return m;
  }, [s.balancesCapped, s.liquidAsOf, s.liquidBalance, s.portfolio, s.instruments, s.transactions, s.histories, s.rates, accounts, sources.pension]);

  const capacity = useMemo(() => ({ value: assumptions.savingsCapacity, months: assumptions.autoCapacity.months, source: assumptions.capacitySource }), [assumptions.savingsCapacity, assumptions.autoCapacity.months, assumptions.capacitySource]);
  const active = useMemo(() => (goals ?? []).filter((g) => !g.archived && g.status !== "closed"), [goals]);
  const allocation = useMemo(() => allocateGoals((goals ?? []).filter((g) => !g.archived && g.status !== "closed" && Array.isArray(g.sources) && g.sources.length)
    .map((g) => ({ id: g.id, name: g.name, priority: g.priority, target: g.targetMode === "fixed" ? g.targetAmount : null, createdAt: g.createdAt, sources: g.sources as GoalSource[], contributions: g.contributions })),
    sourceValues, assumptions.allocationMode), [goals, sourceValues, assumptions.allocationMode]);
  const portfolioReturn = useMemo(() => {
    const v = { equity: 0, bond: 0, cash: 0, real_estate: 0 } as Record<string, number>;
    for (const it of (s.portfolio?.items ?? []) as any[]) { const cls = (s.instruments as any[]).find((i) => i.id === it.key)?.assetClass; const val = it.valueEur ?? it.costEur ?? 0;
      if (cls === "bond") v.bond += val; else if (cls === "cash") v.cash += val; else if (cls === "real_estate") v.real_estate += val; else if (cls === "mixed") { v.equity += val / 2; v.bond += val / 2; } else v.equity += val; }
    return blendedReturn(assumptions.assets, v as any);
  }, [s.portfolio, s.instruments, assumptions.assets]);
  const plans = useMemo(() => (goals ?? []).map((g) => {
    const r = resolveGoal(g, sources);
    const al = allocation.get(g.id);
    const linked = Array.isArray(g.sources) && g.sources.length > 0;
    const input = { ...r.input, ...(linked && al ? { current: al.current } : {}),
      expectedReturnPct: g.type === "wealth" ? (g.expectedReturnPct ?? portfolioReturn) : null };
    const currentSource = linked ? al?.parts.map((p) => p.label).join(" + ") ?? "Sources" : g.currentMode === "manual" ? "Montant saisi à la main (ancien) — reliez une source" : r.currentSource;
    const reasons = linked ? [...(al?.reasons ?? [])] : r.reasons;
    const returnSource = g.type !== "wealth" ? null : g.expectedReturnPct != null ? "propre à l'objectif" : "Hypothèses (allocation actuelle)";
    return { goal: g, input, currentSource, targetSource: r.targetSource, reasons, allocation: linked ? al ?? null : null, returnSource, plan: planGoal(input, capacity.value) };
  }), [goals, sources, allocation, capacity.value, portfolioReturn]);
  const flowOf = useCallback((year: number, month: number) => computeMonthFlow(entries, year, month,
    { row: flows.find((f) => f.year === year && f.month === month) ?? null, goals: active }), [entries, flows, active]);
  const loading = s.loading || goals == null; const err = error ?? s.error;
  return useMemo(() => ({ snapshot: s, loading, error: err, goals: goals ?? [], active, flows, plans, capacity, sources, sourceValues, accounts, assumptions, flowOf, reload: load }),
    [s, loading, err, goals, active, flows, plans, capacity, sources, sourceValues, accounts, assumptions, flowOf, load]);
}
export type GoalsData = ReturnType<typeof useGoalsData>;
