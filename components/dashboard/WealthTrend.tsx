"use client";
// Vue d'ensemble : courbe du patrimoine net sur les 12 dernières fins de mois — MÊME définition que le chiffre
// principal (lib/finance/wealth.computeWealthEvolution → netWorthOfMonth). Mois sans solde = trou, jamais 0.
import Link from "next/link";
import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { ChartFrame, MoneyTooltip, MONEY_AXIS } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { computeWealthEvolution } from "@/lib/finance/wealth";
import type { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { AXIS_LINE, AXIS_TICK, GRID, INK, axisEuro } from "@/lib/theme";

export default function WealthTrend({ s }: { s: ReturnType<typeof useWealthSnapshot> }) {
  const pts = useMemo(() => {
    if (s.loading) return [];
    return computeWealthEvolution({ balances: s.balancesCapped, transactions: s.transactions, instruments: s.instruments, histories: s.histories, rates: s.rates, privateInvestments: s.privateInvestments, debts: s.debts },
      s.valuationBasis, s.referenceDate as Date).slice(-12)
      .map((p) => ({ label: `${MONTH_SHORT[p.month - 1]} ${String(p.year).slice(2)}`, "Patrimoine net": p.total, status: p.status }));
  }, [s.loading, s.balancesCapped, s.transactions, s.instruments, s.histories, s.rates, s.privateInvestments, s.debts, s.valuationBasis, s.referenceDate]);
  if (pts.filter((p) => p["Patrimoine net"] != null).length < 2) return null;
  return (
    <section aria-label="Évolution du patrimoine" className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-small text-muted">Patrimoine net, fin de mois</h2>
        <Link href="/patrimoine" className="text-small text-accent-strong hover:underline">Détail</Link>
      </div>
      <ChartFrame title="Patrimoine net en fin de mois" question={`${pts[0].label} → ${pts[pts.length - 1].label}`}
        summary="Patrimoine net à chaque fin de mois, même définition que le chiffre ci-dessus. Un mois sans solde saisi est un trou, pas un zéro."
        table={{ columns: [{ label: "Mois" }, { label: "Patrimoine net", numeric: true }], rows: pts.map((p) => [p.label, p["Patrimoine net"]]) }}>
        <LazyChart width="100%" height={170}>
          <LineChart data={pts} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: AXIS_LINE }} minTickGap={16} />
            <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} tickLine={false} axisLine={false} domain={["auto", "auto"]} />
            <Tooltip content={<MoneyTooltip statusKey="status" />} />
            <Line isAnimationActive={false} type="linear" dataKey="Patrimoine net" stroke={INK} strokeWidth={2} dot={false} connectNulls={false} />
          </LineChart>
        </LazyChart>
      </ChartFrame>
    </section>
  );
}
