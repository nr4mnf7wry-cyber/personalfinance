"use client";
// Vue mensuelle de l'analyse : chiffres du mois, dépenses par poste, comparaison avec le même mois de l'année précédente.
import { Tooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";
import { CURRENT_MONTH, CURRENT_YEAR, type MonthTotalsList } from "@/components/budget/analyse/shared";
import { PeriodLine, SpendingBars } from "@/components/budget/AnalyseParts";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import Amount from "@/components/ui/Amount";
import { KpiRow } from "@/components/ui/Kpi";
import { MONTH_LABELS } from "@/lib/budget/categories";
import { displayCategory } from "@/lib/budget/categoryNames";
import type { spendingBreakdown, yoyByCategory } from "@/lib/finance/aggregate";
import { msg } from "@/lib/i18n/budget";
import { CURSOR_FILL, VIZ, axisEuro, GRID, AXIS_TICK } from "@/lib/theme";

export default function MonthView({ selYear, selMonth, current, showCurrentMonth, breakdown, yoyData, yoyTop }: {
  selYear: number; selMonth: number | "all"; current: MonthTotalsList[number] | undefined; showCurrentMonth: () => void;
  breakdown: ReturnType<typeof spendingBreakdown>; yoyData: ReturnType<typeof yoyByCategory>; yoyTop: (ReturnType<typeof yoyByCategory>[number] & { label: string })[];
}) {
  return (
    <>
      <section aria-label={msg("budget.dashboardAnalyse.le_mois_en_chiffres")}>
        <PeriodLine label={`${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`} showingCurrent={selYear === CURRENT_YEAR && selMonth === CURRENT_MONTH} onShowCurrent={showCurrentMonth} />
        <KpiRow items={[
          { label: msg("budget.taxSheet.revenus"), value: current ? current.revenus : null, note: current ? undefined : "mois non saisi" },
          { label: msg("budget.dashboardAnalyse.depenses"), value: current ? current.depenses : null },
          { label: msg("budget.dashboardAnalyse.solde_net"), value: current ? current.net : null, tone: current && current.net < 0 ? "negative" : undefined },
          { label: msg("budget.analyseParts.taux_d_epargne"), value: current?.savingsRate ?? null, isPct: true, note: current && current.savingsRate == null ? (current.revenus <= 0 ? "aucun revenu saisi" : "soldes manquants") : undefined },
        ]} />
        {current && (current.employerEquity > 0 || current.employerEquityIncomplete) && (
          <p className="text-small text-muted mt-3">
            Actions reçues de l'employeur ce mois : <Amount value={current.employerEquity} />{current.employerEquityIncomplete && " au moins (valeur à l'acquisition manquante)"} — affichées à part, hors épargne.
          </p>
        )}
      </section>

      <SpendingBars rows={breakdown} />

      <section className="space-y-3">
        <h2 className="text-h2 text-ink">Comparaison avec {MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} {selYear - 1}</h2>
        <div className="card p-4 overflow-hidden">
          {yoyData.length > 0 ? (
            <ChartFrame title={msg("budget.dashboardAnalyse.depenses_par_categorie_d")} question={`Les 8 postes principaux, ${MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} ${selYear - 1} et ${selYear}`}
              summary={`${yoyData.filter((r) => r.current > r.previous).length} poste(s) en hausse, ${yoyData.filter((r) => r.current < r.previous).length} en baisse.`}
              table={{ columns: [{ label: msg("budget.budgetClient.categorie") }, { label: `${selYear - 1}`, numeric: true }, { label: `${selYear}`, numeric: true }], rows: yoyData.map((r) => [displayCategory(r.category), r.previous, r.current]) }}>
              <LazyChart width="100%" height={Math.max(240, yoyTop.length * 40)}>
                <BarChart data={yoyTop} layout="vertical" margin={{ left: 10 }} barGap={2}>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} horizontal={false} />
                  <XAxis className={MONEY_AXIS} type="number" tick={AXIS_TICK} tickFormatter={axisEuro} />
                  <YAxis type="category" dataKey="label" tick={AXIS_TICK} width={130} />
                  <Tooltip content={<MoneyTooltip />} cursor={{ fill: CURSOR_FILL }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar isAnimationActive={false} dataKey="previous" name={`${selYear - 1}`} fill={VIZ[3]} radius={[0, 3, 3, 0]} />
                  <Bar isAnimationActive={false} dataKey="current" name={`${selYear}`} fill={VIZ[1]} radius={[0, 3, 3, 0]} />
                </BarChart>
              </LazyChart>
            </ChartFrame>
          ) : <p className="text-sm text-muted py-6 text-center">Pas de dépenses à comparer pour {MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} {selYear - 1}.</p>}
        </div>
      </section>
    </>
  );
}
