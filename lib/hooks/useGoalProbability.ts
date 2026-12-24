"use client";
// Probabilité d'atteinte d'un objectif d'investissement (Monte Carlo, Web Worker), mémorisée par entrées :
// hypothèses du Plan (rendement, volatilité), allocation actuelle des placements, versement prévu, horizon.
import { useEffect, useState } from "react";
import type { McOutput } from "@/lib/finance/montecarlo";
import type { GoalsData } from "@/lib/hooks/useGoalsData";
import { useMonteCarlo } from "@/lib/hooks/useMonteCarlo";

const cache = new Map<string, McOutput>();
const RUNS = 2000;

export function portfolioAllocation(d: GoalsData) {
  const v = { equity: 0, bond: 0, cash: 0, real_estate: 0 };
  for (const it of (d.snapshot.portfolio?.items ?? []) as any[]) { const cls = (d.snapshot.instruments as any[]).find((i) => i.id === it.key)?.assetClass; const val = it.valueEur ?? it.costEur ?? 0;
    if (cls === "bond") v.bond += val; else if (cls === "cash") v.cash += val; else if (cls === "real_estate") v.real_estate += val; else if (cls === "mixed") { v.equity += val / 2; v.bond += val / 2; } else v.equity += val; }
  const t = v.equity + v.bond + v.cash + v.real_estate;
  if (t <= 0) return null;
  const a = { equity: Math.round(v.equity / t * 100), bond: Math.round(v.bond / t * 100), cash: Math.round(v.cash / t * 100), real_estate: 0 };
  a.real_estate = 100 - a.equity - a.bond - a.cash; return a;
}

export function useGoalProbability(p: any, d: GoalsData) {
  const run = useMonteCarlo();
  const years = p.plan.monthsLeft != null ? Math.max(1, Math.ceil(p.plan.monthsLeft / 12)) : null;
  const alloc = portfolioAllocation(d);
  const reason = p.goal.type !== "wealth" ? "Objectif hors placements" : years == null ? "Date cible requise" : p.input.target == null ? "Cible inconnue" : p.input.current == null ? "Montant actuel inconnu" : !alloc ? "Aucun placement valorisé (allocation inconnue)" : null;
  const input = reason ? null : { startValue: p.input.current, monthlySavings: p.goal.monthlyPlanned ?? 0, savingsGrowthPct: 0, years: years!, allocation: alloc!, assumptions: d.assumptions.assets,
    inflationPct: d.assumptions.inflationPct, annualCostPct: 0, events: [], goals: [{ name: p.goal.name, target: p.input.target, yearOffset: years! }], runs: RUNS, seed: 42 };
  const key = input ? JSON.stringify(input) : null;
  const [out, setOut] = useState<McOutput | null>(key ? cache.get(key) ?? null : null);
  useEffect(() => {
    if (!key || !input) { setOut(null); return; }
    const hit = cache.get(key); if (hit) { setOut(hit); return; }
    let live = true; run(input as any).then((o) => { cache.set(key, o); if (live) setOut(o); }).catch(() => {});
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { out, probability: out ? out.goals[0].probability : null, reason, runs: RUNS };
}
