"use client";



// Historique des flux (revenus, dépenses, épargne) : courbe de cashflow et
// comparaison année par année. Déplacé de Patrimoine (qui ne montre plus que le stock)
// vers Budget → Analyse.
import { useMemo, useState } from "react";
import { ComposedChart, Bar, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend, ReferenceLine, ReferenceDot } from "recharts";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import Amount from "@/components/ui/Amount";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/budget/categories";
import { displayCategory } from "@/lib/budget/categoryNames";
import { MonthTotals, yearTotals } from "@/lib/finance/aggregate";
import { fillMonthGaps } from "@/lib/finance/series";
import { num } from "@/lib/format";
import { msg } from "@/lib/i18n/budget";
import { GOLD, INK, SLATE, VIZ, axisEuro, GRID, AXIS_TICK, AXIS_LINE, AXIS_TEXT, CURSOR_FILL } from "@/lib/theme";

const RANGES = [{ id: 12, label: msg("budget.flowsHistory.12_mois") }, { id: 24, label: msg("budget.flowsHistory.24_mois") }, { id: 0, label: msg("budget.flowsHistory.tout") }] as const;
const median = (xs: number[]) => { const v = [...xs].sort((x, y) => x - y); const m = Math.floor(v.length / 2); return v.length ? (v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) : 0; };

export default function FlowsHistory({ monthTotals, entries = [] }: { monthTotals: MonthTotals[]; entries?: { year: number; month: number; group: string; category: string; amount: number }[] }) {
  const [range, setRange] = useState<number>(12);
  const [clip, setClip] = useState(true);
  const now = new Date();
  // Mois sans aucune saisie : trou explicite (null), jamais 0. Mois en cours : marqué incomplet.
  const all = useMemo(
    () => fillMonthGaps(monthTotals as any[], (y, m) => ({ year: y, month: m, missing: true } as any)).map((t: any) => ({
      year: t.year as number, month: t.month as number,
      label: `${MONTH_SHORT[t.month - 1]} ${String(t.year).slice(2)}`,
      Revenus: t.missing ? null : t.revenus as number,
      Dépenses: t.missing ? null : t.depenses as number,
      // mois en cours : pas de solde net tracé (revenus souvent pas encore reçus)
      Net: t.missing || (t.year === now.getFullYear() && t.month === now.getMonth() + 1) ? null : t.net as number,
      status: t.missing ? "Mois non saisi" : t.year === now.getFullYear() && t.month === now.getMonth() + 1 ? "Mois en cours, incomplet" : undefined,
    })),
    [monthTotals] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const cashflowSeries = range ? all.slice(-range) : all;
  // Valeurs extrêmes : plus de 2,5 × la médiane des revenus ou des dépenses → annotées, axe limité par défaut
  const outliers = useMemo(() => {
    const out: { label: string; key: "Revenus" | "Dépenses"; value: number; cause: string }[] = [];
    for (const key of ["Revenus", "Dépenses"] as const) {
      const vals = cashflowSeries.map((c) => c[key]).filter((v): v is number => v != null && v > 0);
      const med = median(vals);
      for (const c of cashflowSeries) {
        const v = c[key];
        if (v == null || med <= 0 || v <= med * 2.5) continue;
        const groups = key === "Revenus" ? ["revenus"] : ["fixes", "variables"];
        const top = entries.filter((e) => e.year === c.year && e.month === c.month && groups.includes(e.group)).sort((x, y) => y.amount - x.amount)[0];
        out.push({ label: c.label, key, value: v, cause: top ? `${displayCategory(top.category)} ${c.label}` : c.label });
      }
    }
    return out;
  }, [cashflowSeries, entries]);
  const normalMax = useMemo(() => {
    const vals = cashflowSeries.flatMap((c) => [c.Revenus, c.Dépenses]).filter((v): v is number => v != null && !outliers.some((o) => o.value === v));
    return vals.length ? Math.max(...vals) * 1.15 : 0;
  }, [cashflowSeries, outliers]);
  const clipped = clip && outliers.length > 0 && normalMax > 0;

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
        <ChartFrame title={msg("budget.flowsHistory.revenus_depenses_et_solde")} question={`${range ? `${range} derniers mois` : "Tout l'historique"} · barres : revenus et dépenses ; ligne : solde net`}
          actions={<div className="flex items-center gap-1" role="group" aria-label={msg("budget.flowsHistory.periode")}>
            {RANGES.map((r) => <button key={r.id} type="button" aria-pressed={range === r.id} onClick={() => setRange(r.id)}
              className={`text-caption px-2 py-1 rounded ${range === r.id ? "bg-ink text-surface" : "text-muted hover:text-ink"}`}>{r.label}</button>)}
          </div>}
          summary={`${cashflowSeries.filter((c) => c.Revenus != null).length} mois saisis sur ${cashflowSeries.length} ; solde net négatif ${cashflowSeries.filter((c) => (c.Net ?? 0) < 0).length} mois. Mois non saisis : trous.${outliers.length ? ` Valeur exceptionnelle : ${outliers.map((o) => o.cause).join(", ")}.` : ""}`}
          table={{ columns: [{ label: msg("budget.patrimoineEnsemble.mois") }, { label: msg("budget.taxSheet.revenus"), numeric: true }, { label: msg("budget.dashboardAnalyse.depenses"), numeric: true }, { label: msg("budget.dashboardAnalyse.solde_net"), numeric: true }],
            rows: cashflowSeries.map((c) => [c.label + (c.status ? ` (${c.status.toLowerCase()})` : ""), c.Revenus, c.Dépenses, c.Net]) }}>
        <LazyChart width="100%" height={260}>
          <ComposedChart data={cashflowSeries} barGap={1}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={8} />
            <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} domain={clipped ? [(dataMin: number) => Math.min(dataMin, 0), normalMax] : ["auto", "auto"]} allowDataOverflow={clipped} />
            <Tooltip content={<MoneyTooltip statusKey="status" />} cursor={{ fill: CURSOR_FILL }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <ReferenceLine y={0} stroke={AXIS_LINE} />
            <Bar isAnimationActive={false} dataKey="Revenus" fill={VIZ[0]} radius={[2, 2, 0, 0]} />
            <Bar isAnimationActive={false} dataKey="Dépenses" fill={VIZ[1]} radius={[2, 2, 0, 0]} />
            <Line isAnimationActive={false} type="linear" dataKey="Net" name="Solde net" stroke={VIZ[2]} strokeWidth={2} dot={{ r: 2 }} />
            {outliers.map((o) => (
              <ReferenceDot key={o.label + o.key} x={o.label} y={clipped ? normalMax : o.value} r={0}
                label={{ value: `${clipped ? "↑ " : ""}${o.cause}`, position: "top", fontSize: 11, fill: AXIS_TEXT }} />
            ))}
          </ComposedChart>
        </LazyChart>
        {outliers.length > 0 && (
          <label className="mt-2 flex items-center gap-2 text-caption text-muted">
            <input type="checkbox" checked={clip} onChange={(e) => setClip(e.target.checked)} />
            {msg("budget.flowsHistory.limiter_l_axe_valeur")}
          </label>
        )}
        </ChartFrame>
      </div>

      {years.length > 1 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{msg("budget.flowsHistory.comparaisons_entre_annees")}</h2>
          <div className="card divide-y divide-gray-50">
            {annualComparison.map((y) => (
              <div key={y.year} className="px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-2">
                  <span className="text-lg font-semibold text-ink tabular-nums">{y.year}</span>
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                    <span className="text-gray-500">{msg("budget.flowsHistory.revenus")}<span className="font-medium text-ink"><Amount value={y.revenus} /></span></span>
                    <span className="text-gray-500">{msg("budget.flowsHistory.epargne")}<span className="font-medium" style={{ color: GOLD }}><Amount value={y.epargne} /></span></span>
                    <span className={`font-medium ${(y.savingsRate ?? 0) >= 0 ? "text-ink" : "text-negative"}`}>
                      {y.savingsRate != null ? `${num(y.savingsRate, 1)} % épargné` : "Épargne inconnue"}
                      {y.savingsRateDelta != null && Math.abs(y.savingsRateDelta) > 0.1 && (
                        <span className={y.savingsRateDelta >= 0 ? "text-positive" : "text-negative"}>
                          {" "}{y.savingsRateDelta >= 0 ? "↑" : "↓"} {num(Math.abs(y.savingsRateDelta), 1)} pt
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
                  <div style={{ width: `${y.depensesPct}%`, backgroundColor: SLATE }} title={`Dépenses : ${num(y.depenses, 0)} €`} />
                  <div style={{ width: `${y.epargnePct}%`, backgroundColor: GOLD }} title={`Épargne : ${num(y.epargne, 0)} €`} />
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-400">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: SLATE }} />{msg("budget.flowsHistory.depenses")}</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: GOLD }} />{msg("budget.flowsHistory.epargne_2")}</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm inline-block bg-gray-100 border border-gray-200" />{msg("budget.flowsHistory.non_explique")}</span>
            <span>{msg("budget.flowsHistory.proportion_du_revenu_de")}</span>
          </div>
        </section>
      )}

    </div>
  );
}
