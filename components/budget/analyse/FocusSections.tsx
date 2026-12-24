"use client";
// Sections « Focus » (catégorie, tag, regroupement) : indicateurs, tendance et répartition par catégorie.
import { Tooltip, CartesianGrid, LineChart, Line, XAxis, YAxis } from "recharts";
import { MoneyTooltip, MONEY_AXIS } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import Amount from "@/components/ui/Amount";
import { KpiRow } from "@/components/ui/Kpi";
import { MONTH_LABELS } from "@/lib/budget/categories";
import { displayCategory } from "@/lib/budget/categoryNames";
import { msg } from "@/lib/i18n/budget";
import { GOLD, axisEuro, GRID, AXIS_TICK } from "@/lib/theme";
import type { ReactNode } from "react";

type Trend = { label: string; montant: number }[];
type Breakdown = { category: string; amount: number }[];

/** Carte « évolution dans le temps » (montant mensuel en ligne) */
function TrendCard({ title, data }: { title: ReactNode; data: Trend }) {
  return (
    <div className="card p-4 overflow-hidden">
      <p className="text-sm text-gray-500 mb-2">{title}</p>
      <LazyChart width="100%" height={220}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
          <XAxis dataKey="label" tick={AXIS_TICK} />
          <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
          <Tooltip content={<MoneyTooltip />} />
          <Line isAnimationActive={false} type="linear" dataKey="montant" stroke={GOLD} strokeWidth={2} dot={false} />
        </LineChart>
      </LazyChart>
    </div>
  );
}

/** Carte « répartition par catégorie » */
function BreakdownCard({ rows, empty }: { rows: Breakdown; empty: string }) {
  return (
    <div className="card p-4 overflow-hidden">
      <p className="text-sm text-gray-500 mb-2">{msg("budget.dashboardAnalyse.repartition_par_categorie")}</p>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.category} className="flex justify-between text-sm border-b border-gray-100 pb-2">
            <span>{r.category}</span>
            <Amount value={r.amount} />
          </li>
        ))}
        {rows.length === 0 && <li className="text-gray-400 text-sm">{empty}</li>}
      </ul>
    </div>
  );
}

const periodLabel = (isWholeYear: boolean, selYear: number, selMonth: number | "all") =>
  isWholeYear ? `Total ${selYear}` : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`;

export function CategoryFocus({ selCategory, isWholeYear, selYear, selMonth, categoryThisPeriod, categoryLastPeriod, categoryTrend }: {
  selCategory: string; isWholeYear: boolean; selYear: number; selMonth: number | "all"; categoryThisPeriod: number; categoryLastPeriod: number; categoryTrend: Trend;
}) {
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Focus — {displayCategory(selCategory)}</h2>
      <KpiRow items={[
        { label: isWholeYear ? `${selYear}` : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`, value: categoryThisPeriod },
        { label: isWholeYear ? `${selYear - 1}` : "Même mois, année précédente", value: categoryLastPeriod },
      ]} />
      <TrendCard title={<>Évolution de {displayCategory(selCategory)} dans le temps</>} data={categoryTrend} />
    </section>
  );
}

export function TagFocus({ selTag, isWholeYear, selYear, selMonth, tagThisPeriod, tagTrend, tagBreakdown }: {
  selTag: string; isWholeYear: boolean; selYear: number; selMonth: number | "all"; tagThisPeriod: number; tagTrend: Trend; tagBreakdown: Breakdown;
}) {
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Focus — #{selTag}</h2>
      <KpiRow items={[{ label: periodLabel(isWholeYear, selYear, selMonth), value: tagThisPeriod }]} />
      <div className="grid md:grid-cols-2 gap-6">
        <TrendCard title={<>Évolution de "#{selTag}" dans le temps</>} data={tagTrend} />
        <BreakdownCard rows={tagBreakdown} empty={msg("budget.dashboardAnalyse.aucune_depense_avec_ce")} />
      </div>
    </section>
  );
}

export function ParentGroupFocus({ selParentGroup, categoriesInParentGroup, isWholeYear, selYear, selMonth, parentGroupThisPeriod, parentGroupTrend, parentGroupBreakdown }: {
  selParentGroup: string; categoriesInParentGroup: string[]; isWholeYear: boolean; selYear: number; selMonth: number | "all";
  parentGroupThisPeriod: number; parentGroupTrend: Trend; parentGroupBreakdown: Breakdown;
}) {
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Focus — {selParentGroup} ({categoriesInParentGroup.join(", ")})</h2>
      <KpiRow items={[{ label: periodLabel(isWholeYear, selYear, selMonth), value: parentGroupThisPeriod }]} />
      <div className="grid md:grid-cols-2 gap-6">
        <TrendCard title={<>Évolution de "{selParentGroup}" dans le temps</>} data={parentGroupTrend} />
        <BreakdownCard rows={parentGroupBreakdown} empty={msg("budget.dashboardAnalyse.aucune_depense_dans_ce")} />
      </div>
    </section>
  );
}
