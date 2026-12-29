"use client";
// Allocation actuelle des placements (%) par classe d'actifs — entrée des objectifs d'investissement du plan (Monte Carlo
// dans lib/fplan/goalOutcomes) et du simulateur. La probabilité d'un objectif vient désormais du plan (usePlanGoals).
import type { GoalsData } from "@/lib/hooks/useGoalsData";

export function portfolioAllocation(d: Pick<GoalsData, "snapshot">) {
  const v = { equity: 0, bond: 0, cash: 0, real_estate: 0 };
  for (const it of (d.snapshot.portfolio?.items ?? []) as any[]) { const cls = (d.snapshot.instruments as any[]).find((i) => i.id === it.key)?.assetClass; const val = it.valueEur ?? it.costEur ?? 0;
    if (cls === "bond") v.bond += val; else if (cls === "cash") v.cash += val; else if (cls === "real_estate") v.real_estate += val; else if (cls === "mixed") { v.equity += val / 2; v.bond += val / 2; } else v.equity += val; }
  const t = v.equity + v.bond + v.cash + v.real_estate;
  if (t <= 0) return null;
  const a = { equity: Math.round(v.equity / t * 100), bond: Math.round(v.bond / t * 100), cash: Math.round(v.cash / t * 100), real_estate: 0 };
  a.real_estate = 100 - a.equity - a.bond - a.cash; return a;
}
