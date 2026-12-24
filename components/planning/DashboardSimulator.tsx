"use client";


import { useEffect, useMemo, useState } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import Amount from "@/components/ui/Amount";
import { fieldBase } from "@/components/ui/Field";
import { PageSkeleton } from "@/components/ui/States";
import { num } from "@/lib/format";
import { portfolioAllocation } from "@/lib/hooks/useGoalProbability";
import { useGoalsDataFrom } from "@/lib/hooks/useGoalsData";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/planning";
import { blendedReturn } from "@/lib/plan/assumptions";
import { AXIS_TICK, GOLD, GRID, INK, NEGATIVE, POSITIVE, SLATE, TOOLTIP_STYLE, axisEuro } from "@/lib/theme";


// Projette le patrimoine mois par mois : chaque mois, le capital existant croît au
// taux de rendement annuel donné (composé), et l'épargne mensuelle s'ajoute en plus.
function projectWealth(start: number, monthlySavings: number, annualReturnPct: number, years: number) {
  const monthlyRate = Math.pow(1 + annualReturnPct / 100, 1 / 12) - 1;
  const points: { month: number; value: number }[] = [{ month: 0, value: start }];
  let value = start;
  for (let m = 1; m <= years * 12; m++) {
    value = value * (1 + monthlyRate) + monthlySavings;
    if (m % 3 === 0 || m === years * 12) points.push({ month: m, value });
  }
  return points;
}

export default function DashboardSimulator() {
  const snap = useWealthSnapshot(); const { loading, grossAssets, avgMonthlySavings, liquidBalance } = snap;
  // Valeurs de départ tirées des Hypothèses du Plan (capacité d'épargne, rendement pondéré par votre allocation actuelle)
  const gd = useGoalsDataFrom(snap); const A = gd.assumptions;
  const alloc = portfolioAllocation(gd); const blended = alloc ? blendedReturn(A.assets, alloc) : null;

  const [startWealth, setStartWealth] = useState<number | "">("");
  const [monthlySavings, setMonthlySavings] = useState<number | "">("");
  const [years, setYears] = useState(10);
  const [returnRate, setReturnRate] = useState(5);
  const [initialized, setInitialized] = useState(false);

  // Préremplit avec les vraies données une fois chargées, sans écraser une saisie manuelle ensuite
  useEffect(() => {
    if (!loading && !gd.loading && !initialized) {
      setStartWealth(Math.round(grossAssets));
      // Épargne inconnue (aucun mois avec soldes) : champ laissé vide, jamais un 0 présenté comme vos données
      const cap = A.savingsCapacity ?? avgMonthlySavings;
      setMonthlySavings(cap == null ? "" : Math.round(cap));
      if (blended != null) setReturnRate(blended);
      setInitialized(true);
    }
  }, [loading, gd.loading, initialized, grossAssets, avgMonthlySavings, A.savingsCapacity, blended]);

  const scenarios = useMemo(() => {
    const start = Number(startWealth) || 0;
    const savings = Number(monthlySavings) || 0;
    return {
      prudent: projectWealth(start, savings, Math.max(returnRate - 3, 0), years),
      realiste: projectWealth(start, savings, returnRate, years),
      optimiste: projectWealth(start, savings, returnRate + 3, years),
    };
  }, [startWealth, monthlySavings, returnRate, years]);

  const chartData = scenarios.realiste.map((p, i) => ({
    label: p.month === 0 ? "Aujourd'hui" : `${num((p.month / 12), p.month % 12 === 0 ? 0 : 1)} ans`,
    Prudent: scenarios.prudent[i]?.value,
    Réaliste: scenarios.realiste[i]?.value,
    Optimiste: scenarios.optimiste[i]?.value,
  }));

  const finalRealiste = scenarios.realiste[scenarios.realiste.length - 1]?.value ?? 0;
  const finalPrudent = scenarios.prudent[scenarios.prudent.length - 1]?.value ?? 0;
  const finalOptimiste = scenarios.optimiste[scenarios.optimiste.length - 1]?.value ?? 0;

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-8">
      

      <div className="card p-5 grid grid-cols-1 min-[400px]:grid-cols-2 md:grid-cols-4 gap-4">
        <div>
          <label className="text-xs text-gray-500 block mb-1">{msg("planning.dashboardSimulator.actifs_de_depart_liquidites")}</label>
          <input
            type="number" step="100"
            value={startWealth}
            onChange={(e) => setStartWealth(e.target.value === "" ? "" : Number(e.target.value))}
            className={`${fieldBase} px-3 py-2 w-full tabular-nums`}
          />
          {liquidBalance == null && <p className="text-caption text-muted mt-1">Solde non saisi : liquidités non comptées</p>}
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-1">{msg("planning.dashboardSimulator.epargne_mensuelle")}</label>
          <input
            type="number" step="10"
            value={monthlySavings}
            onChange={(e) => setMonthlySavings(e.target.value === "" ? "" : Number(e.target.value))}
            className={`${fieldBase} px-3 py-2 w-full tabular-nums`}
          />
          {monthlySavings === "" && A.savingsCapacity == null && avgMonthlySavings == null && <p className="text-caption text-muted mt-1">Aucun mois avec soldes : saisissez un montant</p>}
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-1">{msg("planning.dashboardSimulator.rendement_annuel_vise")}</label>
          <input
            type="number" step="0.5"
            value={returnRate}
            onChange={(e) => setReturnRate(Number(e.target.value))}
            className={`${fieldBase} px-3 py-2 w-full tabular-nums`}
          />
        </div>
        <div>
          <label className="text-xs text-gray-500 block mb-1">{msg("planning.dashboardSimulator.horizon")}</label>
          <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden text-sm w-full">
            {[5, 10, 20, 30].map((y) => (
              <button
                key={y}
                onClick={() => setYears(y)}
                className={`flex-1 min-w-0 px-1 py-2 whitespace-nowrap ${years === y ? "bg-ink text-surface" : "bg-surface text-gray-600 hover:bg-gray-50"}`}
              >
                {y} ans
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-5">
          <p className="text-sm text-gray-500">Scénario prudent ({Math.max(returnRate - 3, 0)} %/an)</p>
          <p className="text-xl font-semibold text-gray-600 tabular-nums"><Amount value={finalPrudent} /></p>
        </div>
        <div className="card p-5 border-accent/40">
          <p className="text-sm text-gray-500">Scénario réaliste ({returnRate}%/an)</p>
          <p className="text-xl font-semibold text-ink"><Amount value={finalRealiste} /></p>
        </div>
        <div className="card p-5">
          <p className="text-sm text-gray-500">Scénario optimiste ({returnRate + 3}%/an)</p>
          <p className="text-xl font-semibold text-gray-600"><Amount value={finalOptimiste} /></p>
        </div>
      </div>

      <div className="card p-4">
        <p className="text-sm text-gray-500 mb-2">Trajectoire projetée sur {years} ans</p>
        <LazyChart width="100%" height={320}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
            <XAxis dataKey="label" tick={AXIS_TICK} interval={Math.max(Math.floor(chartData.length / 8), 0)} />
            <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
            <Tooltip content={<MoneyTooltip />} />
            <Legend />
            <Line isAnimationActive={false} type="linear" dataKey="Prudent" stroke={SLATE} strokeWidth={1.5} dot={false} strokeDasharray="4 4" />
            <Line isAnimationActive={false} type="linear" dataKey="Réaliste" stroke={INK} strokeWidth={2.5} dot={false} />
            <Line isAnimationActive={false} type="linear" dataKey="Optimiste" stroke={GOLD} strokeWidth={1.5} dot={false} strokeDasharray="4 4" />
          </LineChart>
        </LazyChart>
      </div>
    </div>
  );
}
