"use client";
// Projection « Selon le plan » : actifs simulés − dettes restantes ; départ = patrimoine net actuel (chiffre de la Vue d'ensemble) + capacité d'épargne de chaque année du
// plan + effet marché des Hypothèses partagées (même moteur Monte Carlo, dans un Web Worker), objectifs en jalons à leur
// année d'atteinte prévue par le plan. Chiffres : lib/plan/planProjection (pur, testé) ; plan : usePlanGoals.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Legend, Line, ReferenceDot, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_MOTION, MoneyTooltip, MONEY_AXIS } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { debtRemaining } from "@/lib/finance/metrics";
import type { McOutput } from "@/lib/finance/montecarlo";
import { useAssumptionsFrom } from "@/lib/hooks/useAssumptions";
import { useMonteCarlo } from "@/lib/hooks/useMonteCarlo";
import { EMPTY_PLAN_GOALS, planGoalsLoader, type PlanGoals } from "@/lib/hooks/usePlanGoals";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { netOfDebts, netWorthAllocation, planProjectionInput, pointDate, pointLabel } from "@/lib/plan/planProjection";
import { GOLD, GRID, INK, SLATE, axisEuro } from "@/lib/theme";

const RUNS = 2000, SEED = 20261229;

export default function PlanProjection() {
  const s = useWealthSnapshot(); const A = useAssumptionsFrom(s); const run = useMonteCarlo(); const router = useRouter();
  const [plan, setPlan] = useState<PlanGoals>(EMPTY_PLAN_GOALS);
  const [out, setOut] = useState<McOutput | null>(null); const [err, setErr] = useState<string | null>(null);
  const proj = useMemo(() => {
    const r = plan.result; if (!r || s.loading) return null;
    // point de départ : fin du mois du dernier solde (patrimoine net de la Vue d'ensemble) ; sans solde : ce mois-ci
    const now = new Date(); const la = s.liquidAsOf as { year: number; month: number } | null;
    const from = la ? (la.month === 12 ? { year: la.year + 1, month: 1 } : { year: la.year, month: la.month + 1 }) : { year: now.getFullYear(), month: now.getMonth() + 1 };
    return planProjectionInput({ startValue: s.totalWealth + s.totalDebtRemaining, from, capacity: r.capacity, monthly: r.monthly, allocation: netWorthAllocation(s as any), assets: A.assets, inflationPct: A.inflationPct,
      goals: r.goals.map((g) => { const gi = r.goalInputs.find((x) => x.id === g.id); return { id: g.id, name: gi?.name ?? g.id, target: gi?.target ?? null, completionYear: g.completionYear }; }), runs: RUNS, seed: SEED });
  }, [plan.result, s, A.assets, A.inflationPct]);
  const key = proj ? JSON.stringify(proj.input) : null;
  useEffect(() => {
    if (!proj) { setOut(null); return; }
    let live = true; setErr(null);
    run(proj.input).then((o) => { if (live) setOut(o); }).catch((e) => { if (live) setErr((e as Error).message); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Objectifs atteints la même année : un seul jalon (noms réunis)
  const marks = useMemo(() => { const by = new Map<number, { id: string; names: string; year: number; yearOffset: number }>();
    for (const m of proj?.milestones ?? []) { const x = by.get(m.yearOffset); if (x) x.names += `, ${m.name}`; else by.set(m.yearOffset, { id: m.id, names: m.name, year: m.year, yearOffset: m.yearOffset }); }
    return Array.from(by.values()); }, [proj]);
  // Dettes restantes à chaque point : retirées des actifs simulés
  const debts = useMemo(() => (proj ? Array.from({ length: proj.input.years + 1 }, (_, k) => debtRemaining(s.debts as any[], pointDate(proj.from, k))) : []), [key, s.debts]); // eslint-disable-line react-hooks/exhaustive-deps
  const net = useMemo(() => (out && proj && out.years.length === debts.length ? netOfDebts(out, debts) : null), [out, proj, debts]);
  const series = useMemo(() => (out && net && proj ? out.years.map((k) => ({ label: pointLabel(proj.from, k, MONTH_SHORT),
    band: [Math.round(net.p10[k]), Math.round(net.p90[k])], P50: Math.round(net.p50[k]), "Sans volatilité": Math.round(net.deterministic[k]) })) : []), [out, net, proj]);

  // Le chargeur garde TOUJOURS la même place dans l'arbre : déplacé d'un rendu à l'autre, il serait démonté puis remonté,
  // relirait tout le plan et repasserait la page en chargement, sans fin.
  return <>{planGoalsLoader(0, setPlan)}{content()}</>;

  function content() {
  if (plan.error) return <ErrorState message="Plan indisponible" />;
  if (plan.loading || s.loading) return <PageSkeleton rows={3} />;
  if (!proj) return <p className="text-sm text-muted">Aucune année du plan à projeter. <Link href="/plan/annuel" className="underline">Préparer le plan</Link></p>;
  const n = proj.input.years; const added = proj.added.reduce((a, x) => a + x.amount, 0); const repaid = debts[0] - debts[n];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">Patrimoine net médian fin {proj.added[proj.added.length - 1].year} (euros courants)<InfoTip text="Patrimoine net actuel + capacité d'épargne de chaque année du plan + capital de dette remboursé + effet marché sur vos actifs (rendements, volatilité et inflation des Hypothèses, répartition actuelle du patrimoine)." /></p>
          <p className="text-3xl sm:text-kpi tabular-nums">{net ? <Amount value={net.p50[n]} digits={0} /> : "…"}</p>
          {net && <p className="text-xs text-muted tabular-nums">1 chance sur 10 sous <Amount value={net.p10[n]} digits={0} /> · 1 sur 10 au-dessus de <Amount value={net.p90[n]} digits={0} /></p>}
        </div>
        <dl className="text-small grid grid-cols-2 gap-x-6 gap-y-0.5 tabular-nums">
          <dt className="text-muted">Aujourd&apos;hui</dt><dd className="text-right"><Amount value={proj.input.startValue - debts[0]} digits={0} /></dd>
          <dt className="text-muted">Épargne du plan</dt><dd className="text-right"><Amount value={added} digits={0} /></dd>
          {repaid > 0 && <><dt className="text-muted">Dettes remboursées</dt><dd className="text-right"><Amount value={repaid} digits={0} /></dd></>}
          <dt className="text-muted">Effet marché</dt><dd className="text-right">{net ? <Amount value={net.p50[n] - (proj.input.startValue - debts[0]) - added - repaid} digits={0} /> : "—"}</dd>
        </dl>
      </div>
      {err && <ErrorState message={err} />}
      {net && (
        <LazyChart width="100%" height={300}>
          <ComposedChart data={series}>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: SLATE }} tickLine={false} minTickGap={24} />
            <YAxis className={MONEY_AXIS} tick={{ fontSize: 11, fill: SLATE }} tickFormatter={axisEuro} width={60} tickLine={false} axisLine={false} />
            <Tooltip content={<MoneyTooltip />} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Area dataKey="band" name="Fourchette P10–P90" stroke="none" fill={GOLD} fillOpacity={0.18} {...CHART_MOTION()} />
            <Line dataKey="P50" name="Médiane (P50)" stroke={INK} strokeWidth={2} dot={false} {...CHART_MOTION()} />
            <Line dataKey="Sans volatilité" stroke={SLATE} strokeDasharray="4 3" strokeWidth={1.25} dot={false} {...CHART_MOTION()} />
            {marks.map((m) => (
              <ReferenceDot key={m.yearOffset} x={pointLabel(proj.from, m.yearOffset, MONTH_SHORT)} y={Math.round(net.p50[m.yearOffset])} r={6} fill={GOLD} stroke="#fff" strokeWidth={2}
                style={{ cursor: "pointer" }} onClick={() => router.push(`/plan/annuel?objectif=${m.id}`)} label={{ value: `${m.names} · ${m.year}`, position: "top", fontSize: 10, fill: SLATE }} />))}
          </ComposedChart>
        </LazyChart>
      )}
      <p className="text-caption text-muted">
        {plan.active ? <>Plan actif · {plan.active.label}</> : <>Plan de référence (non enregistré)</>} · <Link href="/plan/annuel" className="underline">Plan annuel</Link>
        {proj.flags.includes("months_before_plan") && <> · mois avant {proj.added[0]?.year} non planifiés</>}
        {proj.flags.some((f) => f.startsWith("capacity_unknown")) && <> · capacité d&apos;épargne inconnue au-delà de {proj.added[proj.added.length - 1].year}</>}
      </p>
    </div>
  );
  }
}
