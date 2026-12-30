"use client";
// Vue d'ensemble : courbe du patrimoine net sur les 12 dernières fins de mois — MÊME définition que le chiffre
// principal (lib/finance/wealth.computeWealthEvolution → netWorthOfMonth). Mois sans solde = trou, jamais 0.
import Link from "next/link";
import { useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_MOTION, ChartFrame, MoneyTooltip, MONEY_AXIS } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import { commonMark, useCommonMark } from "@/components/couple/CommonMark";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { computeWealthEvolution } from "@/lib/finance/wealth";
import type { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { axisEuro } from "@/lib/theme";

const TICK = { fontSize: 11, fill: "rgb(var(--c-muted))" };

export default function WealthTrend({ s }: { s: ReturnType<typeof useWealthSnapshot> }) {
  const mark = useCommonMark("stock");
  const pts = useMemo(() => {
    if (s.loading) return [];
    return computeWealthEvolution(s.wealthData, "market", s.referenceDate as Date).slice(-12)
      .map((p) => ({ label: `${MONTH_SHORT[p.month - 1]} ${String(p.year).slice(2)}`, "Patrimoine net": p.total, status: p.status }));
  }, [s.loading, s.wealthData, s.referenceDate]);
  if (pts.filter((p) => p["Patrimoine net"] != null).length < 2) return null;
  return (
    <section aria-label="Évolution du patrimoine" className="mt-7">
      <ChartFrame title="Évolution, fin de mois" actions={<>{mark && <Link href="/dashboard/avant-apres" className="text-caption text-muted hover:text-ink hover:underline underline-offset-2">Avant / après</Link>}<Link href="/patrimoine" className="text-caption text-muted hover:text-ink hover:underline underline-offset-2">Détail</Link></>} question={`${pts[0].label} → ${pts[pts.length - 1].label}`}
        summary="Patrimoine net à chaque fin de mois, même définition que le chiffre ci-dessus. Un mois sans solde saisi est un trou, pas un zéro."
        table={{ columns: [{ label: "Mois" }, { label: "Patrimoine net", numeric: true }], rows: pts.map((p) => [p.label, p["Patrimoine net"]]) }}>
        <LazyChart width="100%" height={210}>
          <ComposedChart data={pts} margin={{ top: mark ? 18 : 10, right: 10, bottom: 0, left: 0 }}>
            <defs><linearGradient id="wt-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="rgb(var(--c-accent))" stopOpacity={0.38} /><stop offset="100%" stopColor="rgb(var(--c-accent))" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid stroke="rgb(var(--c-line))" strokeOpacity={0.6} vertical={false} />
            <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} minTickGap={16} />
            {commonMark(mark, pts.map((p) => p.label))}
            <YAxis className={MONEY_AXIS} tick={TICK} tickFormatter={axisEuro} width={56} tickLine={false} axisLine={false} domain={["auto", "auto"]} />
            <Tooltip cursor={{ stroke: "rgb(var(--c-accent))", strokeOpacity: 0.5 }} content={<MoneyTooltip statusKey="status" />} />
            <Area {...CHART_MOTION()} animationDuration={1100} type="linear" baseValue="dataMin" dataKey="Patrimoine net" stroke="rgb(var(--c-accent))" strokeWidth={2.25} fill="url(#wt-fill)" dot={false}
              activeDot={{ r: 4, fill: "rgb(var(--c-accent))", stroke: "rgb(var(--c-canvas))", strokeWidth: 2 }} connectNulls={false} />
          </ComposedChart>
        </LazyChart>
      </ChartFrame>
    </section>
  );
}
