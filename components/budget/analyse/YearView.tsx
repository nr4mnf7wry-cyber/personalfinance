"use client";
// Vue annuelle de l'analyse : chiffres de l'année, taux d'épargne mensuel et épargne cumulée.
import { Tooltip, Legend, XAxis, YAxis, CartesianGrid, LineChart, Line } from "recharts";
import { PeriodLine } from "@/components/budget/AnalyseParts";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import { KpiRow } from "@/components/ui/Kpi";
import type { yearTotals } from "@/lib/finance/aggregate";
import { num } from "@/lib/format";
import { msg } from "@/lib/i18n/budget";
import { VIZ, axisEuro, GRID, AXIS_TICK } from "@/lib/theme";

export default function YearView({ selYear, yearSummary, savingsRateSeries, ytdCombined }: {
  selYear: number; yearSummary: ReturnType<typeof yearTotals>;
  savingsRateSeries: { label: string; rate: number | null; ma3: number | null }[]; ytdCombined: Record<string, string | number | null>[];
}) {
  return (
    <>
      <section aria-label={msg("budget.dashboardAnalyse.l_annee_en_chiffres")}>
        <PeriodLine label={`Année ${selYear}`} />
        <KpiRow items={[
          { label: msg("budget.dashboardAnalyse.epargne_de_l_annee"), value: yearSummary.epargne, note: yearSummary.missingMonths.length ? `sur ${yearSummary.monthsWithSavings} mois avec soldes` : undefined },
          { label: msg("budget.dashboardAnalyse.taux_d_epargne_moyen"), value: yearSummary.savingsRate, isPct: true },
          { label: msg("budget.dashboardAnalyse.revenus_de_l_annee"), value: yearSummary.revenus },
          { label: msg("budget.dashboardAnalyse.depenses_de_l_annee"), value: yearSummary.depenses },
        ]} />
      </section>

      <section className="space-y-3">
        <h2 className="text-h2 text-ink">Évolution mensuelle — {selYear}</h2>
        <div className="card p-4 overflow-hidden">
          <ChartFrame title={msg("budget.analyseParts.taux_d_epargne")} question={msg("budget.dashboardAnalyse.mois_par_mois_et")} summary={msg("budget.dashboardAnalyse.les_mois_sans_soldes")}
            table={{ columns: [{ label: msg("budget.patrimoineEnsemble.mois") }, { label: msg("budget.debtsClient.taux"), numeric: true, pct: true }, { label: msg("budget.dashboardAnalyse.moyenne_3_mois"), numeric: true, pct: true }], rows: savingsRateSeries.map((r) => [r.label, r.rate, r.ma3]) }}>
            <LazyChart width="100%" height={240}>
              <LineChart data={savingsRateSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} />
                <YAxis tick={AXIS_TICK} tickFormatter={(v: number) => `${num(v, 0)} %`} width={48} />
                <Tooltip content={<MoneyTooltip pctKeys={["rate", "ma3"]} />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line isAnimationActive={false} type="linear" dataKey="rate" stroke={VIZ[3]} dot={{ r: 2 }} name="Taux mensuel" />
                <Line isAnimationActive={false} type="linear" dataKey="ma3" stroke={VIZ[1]} strokeWidth={2} dot={false} name="Moyenne mobile 3 mois" />
              </LineChart>
            </LazyChart>
          </ChartFrame>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-h2 text-ink">Épargne cumulée — {selYear} et {selYear - 1}</h2>
        <div className="card p-4 overflow-hidden">
          <ChartFrame title={msg("budget.dashboardAnalyse.epargne_cumulee_depuis_janvier")} question={`${selYear} (trait plein) et ${selYear - 1} (pointillés)`} summary={msg("budget.dashboardAnalyse.un_mois_sans_soldes")}
            table={{ columns: [{ label: msg("budget.patrimoineEnsemble.mois") }, { label: `${selYear}`, numeric: true }, { label: `${selYear - 1}`, numeric: true }], rows: ytdCombined.map((r: any) => [r.label, r[`${selYear}`], r[`${selYear - 1}`]]) }}>
            <LazyChart width="100%" height={260}>
              <LineChart data={ytdCombined}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} />
                <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
                <Tooltip content={<MoneyTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line isAnimationActive={false} type="linear" dataKey={`${selYear}`} stroke={VIZ[0]} strokeWidth={2} dot={false} />
                <Line isAnimationActive={false} type="linear" dataKey={`${selYear - 1}`} stroke={VIZ[3]} strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
              </LineChart>
            </LazyChart>
          </ChartFrame>
        </div>
      </section>
    </>
  );
}
