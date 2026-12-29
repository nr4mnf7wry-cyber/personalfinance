"use client";
// Graphiques du plan (chargés à la demande, Recharts) : cascade de l'année N+1 et vue pluriannuelle
// (revenus, charges, capacité d'épargne ; événements de vie en repères).
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { MONEY_AXIS, MoneyTooltip } from "@/components/charts/kit";
import { AXIS_LINE, AXIS_TICK, axisEuro, GRID, INK, NEGATIVE, SLATE, VIZ } from "@/lib/theme";

export type WaterfallStep = { name: string; value: number | null; kind: "in" | "out" | "total" | "alloc" };
/** Cascade : barres flottantes (base invisible + montant). Montant inconnu → barre absente (jamais 0). */
export function Waterfall({ steps }: { steps: WaterfallStep[] }) {
  let run = 0;
  const data = steps.map((s) => {
    const v = s.value;
    if (v == null) return { name: s.name, base: 0, size: null as number | null, kind: s.kind, real: null as number | null };
    if (s.kind === "in") { run = v; return { name: s.name, base: 0, size: v, kind: s.kind, real: v }; }
    if (s.kind === "out") { run -= v; return { name: s.name, base: Math.max(run, 0), size: Math.abs(v), kind: s.kind, real: -v }; }
    if (s.kind === "total") { run = v; return { name: s.name, base: Math.min(0, v), size: Math.abs(v), kind: s.kind, real: v }; }
    const base = run - v; run = base; return { name: s.name, base: Math.max(base, 0), size: v, kind: s.kind, real: v };
  });
  const color = (k: WaterfallStep["kind"], real: number | null) => (k === "in" ? VIZ[0] : k === "out" ? VIZ[3] : k === "total" ? (real != null && real < 0 ? NEGATIVE : INK) : VIZ[2]);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="name" tick={AXIS_TICK} axisLine={{ stroke: AXIS_LINE }} tickLine={false} interval={0} />
        <YAxis className={MONEY_AXIS} tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={axisEuro} width={56} />
        <Tooltip cursor={{ fill: "rgba(0,0,0,0.03)" }} content={<MoneyTooltip hideKeys={["base"]} />} />
        <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} />
        <Bar dataKey="size" name="Montant" stackId="w" isAnimationActive={false} radius={[2, 2, 0, 0]}>
          {data.map((d, i) => <Cell key={i} fill={color(d.kind, d.real)} />)}
        </Bar>
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export type YearPoint = { year: number; revenus: number | null; charges: number | null; capacite: number | null };
export function MultiYear({ data, events }: { data: YearPoint[]; events: { year: number; label: string }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="year" tick={AXIS_TICK} axisLine={{ stroke: AXIS_LINE }} tickLine={false} />
        <YAxis className={MONEY_AXIS} tick={AXIS_TICK} axisLine={false} tickLine={false} tickFormatter={axisEuro} width={56} />
        <Tooltip content={<MoneyTooltip />} />
        <Bar dataKey="revenus" name="Revenus" fill={VIZ[0]} isAnimationActive={false} barSize={14} />
        <Bar dataKey="charges" name="Charges" fill={VIZ[3]} isAnimationActive={false} barSize={14} />
        <Line dataKey="capacite" name="Capacité d'épargne" stroke={INK} strokeWidth={2} dot={{ r: 2.5 }} connectNulls={false} isAnimationActive={false} />
        {events.map((e, i) => <ReferenceLine key={i} x={e.year} stroke={SLATE} strokeDasharray="3 3" label={{ value: e.label, position: "top", fontSize: 10, fill: INK }} />)}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
export default Waterfall;
