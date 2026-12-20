"use client";

// Historique des flux (revenus, dépenses, épargne) : courbe de cashflow et
// comparaison année par année. Déplacé de Patrimoine (qui ne montre plus que le stock)
// vers Budget → Analyse.
import { useMemo } from "react";
import { ResponsiveContainer, LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend } from "recharts";
import { Money } from "@/components/BlurToggle";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/categories";
import { MonthTotals, yearTotals } from "@/lib/aggregate";
import { GOLD, INK, SLATE, TOOLTIP_STYLE, axisEuro } from "@/lib/theme";

export default function FlowsHistory({ monthTotals }: { monthTotals: MonthTotals[] }) {
  const cashflowSeries = useMemo(
    () => monthTotals.map((t) => ({
      label: `${MONTH_SHORT[t.month - 1]} ${t.year}`,
      Revenus: t.revenus,
      Dépenses: t.depenses,
      Net: t.net,
    })),
    [monthTotals]
  );
  // Comparaison année par année — un ruban proportionnel (dépenses vs épargne, sur le
  // revenu de l'année) plutôt qu'un histogramme générique à 3 barres, dans le même
  // esprit que la barre de répartition du revenu d'Explorer.
  const years = useMemo(() => Array.from(new Set(monthTotals.map((t) => t.year))).sort((a, b) => b - a), [monthTotals]);
  const annualComparison = useMemo(
    () => years.map((y, i) => {
      const t = yearTotals(monthTotals, y);
      // taux d'épargne : définition unique (mois avec soldes uniquement)
      const savingsRate = t.savingsRate;
      const monthsCount = monthTotals.filter((m) => m.year === y).length;
      const depensesPct = t.revenus > 0 ? Math.max(Math.min((t.depenses / t.revenus) * 100, 100), 0) : 0;
      // épargne RÉELLE (pas « 100 % − dépenses ») : l'écart éventuel reste visible en gris
      const epargnePct = savingsRate != null ? Math.max(Math.min(savingsRate, 100 - depensesPct), 0) : 0;
      const prevYear = years[i + 1];
      const prevSavingsRate = prevYear
        ? yearTotals(monthTotals, prevYear).savingsRate
        : null;
      return { ...t, year: y, savingsRate, monthsCount, depensesPct, epargnePct, savingsRateDelta: prevSavingsRate != null && savingsRate != null ? savingsRate - prevSavingsRate : null };
    }),
    [years, monthTotals]
  );

  if (monthTotals.length === 0) return null;
  return (
    <div className="space-y-8">
      <div className="card p-4">
        <p className="text-sm text-gray-500 mb-2">Évolution du cashflow (revenus, dépenses, net)</p>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={cashflowSeries}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
            <XAxis dataKey="label" tick={{ fontSize: 10 }} />
            <YAxis tick={{ fontSize: 10 }} tickFormatter={axisEuro} width={56} />
            <Tooltip formatter={(v: number) => `${v.toFixed(0)} €`} contentStyle={TOOLTIP_STYLE} />
            <Legend />
            <Line type="monotone" dataKey="Revenus" stroke={INK} strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="Dépenses" stroke={SLATE} strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="Net" stroke={GOLD} strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {years.length > 1 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Comparaisons entre années</h2>
          <div className="card divide-y divide-gray-50">
            {annualComparison.map((y) => (
              <div key={y.year} className="px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-2">
                  <span className="text-lg font-semibold text-ink tabular-nums">{y.year}</span>
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                    <span className="text-gray-500">Revenus <span className="font-medium text-ink"><Money value={y.revenus} /></span></span>
                    <span className="text-gray-500">Épargne <span className="font-medium" style={{ color: GOLD }}><Money value={y.epargne} /></span></span>
                    <span className={`font-medium ${(y.savingsRate ?? 0) >= 0 ? "text-ink" : "text-negative"}`}>
                      {y.savingsRate != null ? `${y.savingsRate.toFixed(1)}% épargné` : "Épargne inconnue"}
                      {y.savingsRateDelta != null && Math.abs(y.savingsRateDelta) > 0.1 && (
                        <span className={y.savingsRateDelta >= 0 ? "text-positive" : "text-negative"}>
                          {" "}{y.savingsRateDelta >= 0 ? "↑" : "↓"} {Math.abs(y.savingsRateDelta).toFixed(1)} pt
                        </span>
                      )}
                    </span>
                  </div>
                </div>
                {y.monthsWithSavings < y.monthsCount && (
                  <p className="text-xs text-gray-500 mb-1.5">
                    Épargne calculée sur {y.monthsWithSavings}/{y.monthsCount} mois — soldes manquants pour les autres.
                  </p>
                )}
                <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-gray-100">
                  <div style={{ width: `${y.depensesPct}%`, backgroundColor: SLATE }} title={`Dépenses : ${y.depenses.toFixed(0)} €`} />
                  <div style={{ width: `${y.epargnePct}%`, backgroundColor: GOLD }} title={`Épargne : ${y.epargne.toFixed(0)} €`} />
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-400">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: SLATE }} /> Dépenses</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: GOLD }} /> Épargne</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm inline-block bg-gray-100 border border-gray-200" /> Non expliqué</span>
            <span>— proportion du revenu de l'année</span>
          </div>
        </section>
      )}

    </div>
  );
}
