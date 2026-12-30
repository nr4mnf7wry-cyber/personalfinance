"use client";
// Actifs et dettes dans le temps : l'écart rempli entre les deux courbes est le patrimoine net.
import { Area, CartesianGrid, ComposedChart, Line, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_MOTION, ChartFrame, MoneyTooltip, MONEY_AXIS } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import { commonMark } from "@/components/couple/CommonMark";
import { axisEuro } from "@/lib/theme";

const TICK = { fontSize: 11, fill: "rgb(var(--c-muted))" };
/** Point entouré de mois sans solde : aucune ligne ne le relie, il est donc dessiné. */
const alone = (data: Record<string, unknown>[], key: string, fill: string) => function Dot({ cx, cy, index = 0 }: { cx?: number; cy?: number; index?: number }) {
  const has = (i: number) => data[i]?.[key] != null;
  return has(index) && !has(index - 1) && !has(index + 1) && cx != null && cy != null ? <circle key={index} cx={cx} cy={cy} r={3.5} fill={fill} /> : <g key={index} />;
};
export type GapPoint = { label: string; assets: number | null; debts: number | null; status?: string };

export default function AssetsDebtsChart({ points, height = 240, names = ["Actifs", "Dettes"], title, actions, mark }: { /** compte à deux : libellé du point où placer le repère de la mise en commun */ mark?: string | null; points: GapPoint[]; height?: number; names?: [string, string]; title: string; actions?: React.ReactNode }) {
  const hasDebt = points.some((p) => (p.debts ?? 0) > 0.5);
  const data = points.map((p) => ({ label: p.label, [names[0]]: p.assets, [names[1]]: p.debts, gap: p.assets == null || p.debts == null ? null : [Math.min(p.debts, p.assets), Math.max(p.debts, p.assets)], status: p.status }));
  return (
    <ChartFrame title={title} actions={actions} summary={`${title}, de ${points[0]?.label} à ${points[points.length - 1]?.label}`}
      table={{ columns: [{ label: "Mois" }, { label: names[0], numeric: true }, { label: names[1], numeric: true }], rows: points.map((p) => [p.label, p.assets, p.debts]) }}>
      <LazyChart width="100%" height={height}>
        <ComposedChart data={data} margin={{ top: mark ? 18 : 10, right: 10, bottom: 0, left: 0 }}>
          <defs><linearGradient id="gap-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="rgb(var(--c-accent))" stopOpacity={0.42} /><stop offset="100%" stopColor="rgb(var(--c-accent))" stopOpacity={0.05} /></linearGradient></defs>
          <CartesianGrid stroke="rgb(var(--c-line))" strokeOpacity={0.6} vertical={false} />
          <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} minTickGap={24} />
          {commonMark(mark, points.map((p) => p.label))}
          <YAxis className={MONEY_AXIS} tick={TICK} tickFormatter={axisEuro} width={56} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ stroke: "rgb(var(--c-accent))", strokeOpacity: 0.5 }} content={<MoneyTooltip statusKey="status" hideKeys={hasDebt ? ["gap"] : ["gap", names[1]]} />} />
          <Area {...CHART_MOTION()} type="linear" dataKey="gap" stroke="none" fill="url(#gap-fill)" connectNulls={false} legendType="none" activeDot={false} />
          <Line {...CHART_MOTION()} animationDuration={1100} type="linear" dataKey={names[0]} stroke="rgb(var(--c-accent))" strokeWidth={2.25} dot={alone(data, names[0], "rgb(var(--c-accent))")} connectNulls={false} />
          {hasDebt && <Line {...CHART_MOTION()} animationDuration={1100} type="linear" dataKey={names[1]} stroke="rgb(143 163 192)" strokeWidth={2} dot={alone(data, names[1], "rgb(143 163 192)")} connectNulls={false} />}
        </ComposedChart>
      </LazyChart>
    </ChartFrame>
  );
}
