"use client";
// Projection « selon le plan » : patrimoine net actuel + épargne de chaque année du plan + évolution des actifs + dettes
// remboursées. Comptes et placements : simulation (Hypothèses partagées, dans un Web Worker) ; chaque actif saisi suit sa
// propre évolution ; dettes : tableau d'amortissement. Au-delà du plan (10 ou 20 ans) : même calcul avec l'épargne annuelle
// affichée et modifiable. Objectifs en jalons. Chiffres : lib/plan/planProjection (pur, testé) ; plan : usePlanGoals.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_MOTION, MoneyTooltip, MONEY_AXIS } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import Amount from "@/components/ui/Amount";
import CurrencyInput from "@/components/ui/CurrencyInput";
import Segmented from "@/components/ui/Segmented";
import Signed from "@/components/ui/Signed";
import Statement from "@/components/ui/Statement";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/ui/States";
import Movers from "@/components/wealth/Movers";
import type { Asset, Loan } from "@/components/wealth/types";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { assetValueAt, ownedAt } from "@/lib/finance/assets";
import { debtRemaining, startedBy } from "@/lib/finance/metrics";
import type { McOutput } from "@/lib/finance/montecarlo";
import { rateOf } from "@/lib/fx/rates";
import type { useAssumptionsFrom } from "@/lib/hooks/useAssumptions";
import { useMonteCarlo } from "@/lib/hooks/useMonteCarlo";
import { EMPTY_PLAN_GOALS, planGoalsLoader, type PlanGoals } from "@/lib/hooks/usePlanGoals";
import type { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { netOfDebts, netWorthAllocation, planProjectionInput, pointDate, pointLabel } from "@/lib/plan/planProjection";
import { axisEuro } from "@/lib/theme";

const RUNS = 2000, SEED = 20261229; const TICK = { fontSize: 11, fill: "rgb(var(--c-muted))" };
const SPANS = [{ id: "plan", label: "Plan" }, { id: "10", label: "10 ans" }, { id: "20", label: "20 ans" }] as const;
type Span = (typeof SPANS)[number]["id"];

export default function PlanProjection({ s, A }: { s: ReturnType<typeof useWealthSnapshot>; A: ReturnType<typeof useAssumptionsFrom> }) {
  const run = useMonteCarlo(); const router = useRouter();
  const [plan, setPlan] = useState<PlanGoals>(EMPTY_PLAN_GOALS); const [span, setSpan] = useState<Span>("plan"); const [perYear, setPerYear] = useState<number | null>(null);
  const [out, setOut] = useState<McOutput | null>(null); const [err, setErr] = useState<string | null>(null);
  // Dernière capacité connue du plan : épargne annuelle proposée au-delà, modifiable
  const lastCapacity = useMemo(() => { const c = [...(plan.result?.capacity ?? [])].sort((a, b) => a.year - b.year); return c.length && c.every((x) => x.capacity != null) ? { year: c[c.length - 1].year, amount: c[c.length - 1].capacity! } : null; }, [plan.result]);
  const after = perYear ?? lastCapacity?.amount ?? null;
  const proj = useMemo(() => {
    const r = plan.result; if (!r || s.loading) return null;
    // point de départ : fin du mois du dernier solde (patrimoine net de la Vue d'ensemble) ; sans solde : ce mois-ci
    const now = new Date(); const la = s.liquidAsOf as { year: number; month: number } | null;
    const from = la ? (la.month === 12 ? { year: la.year + 1, month: 1 } : { year: la.year, month: la.month + 1 }) : { year: now.getFullYear(), month: now.getMonth() + 1 };
    return planProjectionInput({ startValue: s.totalWealth + s.totalDebtRemaining - s.privateInvestedValue, from, capacity: r.capacity, monthly: r.monthly, allocation: netWorthAllocation({ ...(s as any), privateInvestedValue: 0 }), assets: A.assets, inflationPct: A.inflationPct,
      goals: r.goals.map((g) => { const gi = r.goalInputs.find((x) => x.id === g.id); return { id: g.id, name: gi?.name ?? g.id, target: gi?.target ?? null, completionYear: g.completionYear }; }),
      extend: span === "plan" || after == null ? undefined : { years: Number(span), perYear: after }, runs: RUNS, seed: SEED });
  }, [plan.result, s, A.assets, A.inflationPct, span, after]);
  const key = proj ? JSON.stringify(proj.input) : null;
  useEffect(() => {
    if (!proj) { setOut(null); return; }
    let live = true; setErr(null);
    run(proj.input).then((o) => { if (live) setOut(o); }).catch((e) => { if (live) setErr((e as Error).message); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Objectifs atteints la même année : un seul jalon (« Voyage +2 »)
  const marks = useMemo(() => { const by = new Map<number, { id: string; name: string; more: number; year: number; yearOffset: number }>();
    for (const m of proj?.milestones ?? []) { const x = by.get(m.yearOffset); if (x) x.more++; else by.set(m.yearOffset, { id: m.id, name: m.name, more: 0, year: m.year, yearOffset: m.yearOffset }); }
    return Array.from(by.values()); }, [proj]);
  // Actifs détenus et prêts en cours au point de départ : leur valeur à chaque date (le premier point est le patrimoine affiché)
  const rows = useMemo(() => {
    if (!proj) return null;
    const dates = Array.from({ length: proj.input.years + 1 }, (_, k) => pointDate(proj.from, k)); const at0 = s.wealthAsOf as Date;
    const when = (k: number) => (k === 0 ? at0 : dates[k]);
    const assets = (s.privateInvestments as Asset[]).filter((a) => ownedAt(a, at0) && rateOf(s.rates, a.currency) > 0).map((a) => ({ id: a.id, name: a.name, v: dates.map((_, k) => assetValueAt(a, when(k)) * rateOf(s.rates, a.currency)) }));
    const loans = (s.debts as Loan[]).filter((l) => startedBy(l, at0)).map((l) => ({ id: l.id, name: l.name, v: dates.map((_, k) => debtRemaining([l], when(k))) })).filter((l) => l.v[0] > 0.5);
    const sum = (xs: { v: number[] }[]) => dates.map((_, k) => xs.reduce((a, x) => a + x.v[k], 0));
    return { assets, loans, a: sum(assets), d: sum(loans) };
  }, [key, s.privateInvestments, s.debts, s.rates]); // eslint-disable-line react-hooks/exhaustive-deps
  const net = useMemo(() => (out && proj && rows && out.years.length === rows.d.length ? netOfDebts(out, rows.d, rows.a) : null), [out, proj, rows]);
  const series = useMemo(() => (out && net && proj ? net.p50.map((v, k) => ({ label: pointLabel(proj.from, k, MONTH_SHORT), band: [Math.round(net.p10[k]), Math.round(net.p90[k])], "Patrimoine net": Math.round(v) })) : []), [out, net, proj]);

  // Le chargeur garde TOUJOURS la même place dans l'arbre : déplacé d'un rendu à l'autre, il serait démonté puis remonté,
  // relirait tout le plan et repasserait la page en chargement, sans fin.
  return <>{planGoalsLoader(0, setPlan)}{content()}</>;

  function content() {
  if (plan.error) return <ErrorState message="Plan indisponible" />;
  if (plan.loading || s.loading) return <PageSkeleton rows={3} />;
  // Compte neuf : ni patrimoine ni épargne connus, rien à projeter (pas de courbe à 0 €)
  if (proj && s.nothingYet && proj.added.every((a) => !a.amount)) return <Statement label="Patrimoine net" value={null} unknown="À compléter" status={[{ text: "Plan annuel", href: "/plan/annuel" }, { text: "Comptes", href: "/input" }, { text: "Actifs et dettes", href: "/patrimoine" }]} />;
  if (!proj || !rows) return <EmptyState title="Plan à compléter" action={<Link href="/plan/annuel" className="underline">Plan annuel</Link>} />;
  const n = proj.input.years; const added = proj.added.reduce((a, x) => a + x.amount, 0); const start = s.totalWealth; const repaid = rows.d[0] - rows.d[n]; const end = proj.added[proj.added.length - 1].year;
  const financial0 = proj.input.startValue; const financialN = net ? net.p50[n] - rows.a[n] + rows.d[n] : null;
  return (
    <div className="space-y-9">
      <Statement label={`Patrimoine net fin ${end}`} value={net ? net.p50[n] : null} unknown="…"
        explain={net ? <><Signed value={net.p50[n] - start} /> · entre <Amount value={net.p10[n]} digits={0} /> et <Amount value={net.p90[n]} digits={0} /></> : <span>&nbsp;</span>}
        right={<Segmented label="Horizon" items={SPANS} value={span} onChange={setSpan} />}
        status={[...(proj.flags.some((f) => f.startsWith("capacity_unknown")) ? [{ text: "Plan à compléter", href: "/plan/annuel" }] : []), ...(s.liquidBalance == null ? [{ text: "Comptes à compléter", href: "/input" }] : [])]}>
        <div className="mt-6" style={{ minHeight: 280 }}>{net && (
          <LazyChart width="100%" height={280}>
            <ComposedChart data={series} margin={{ top: 22, right: 14, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="rgb(var(--c-line))" strokeOpacity={0.6} vertical={false} />
              <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis className={MONEY_AXIS} tick={TICK} tickFormatter={axisEuro} width={60} tickLine={false} axisLine={false} />
              <Tooltip cursor={{ stroke: "rgb(var(--c-accent))", strokeOpacity: 0.5 }} content={<MoneyTooltip />} />
              <Area type="linear" dataKey="band" name="Fourchette" stroke="none" fill="rgb(var(--c-accent))" fillOpacity={0.2} {...CHART_MOTION()} />
              <Line type="linear" dataKey="Patrimoine net" stroke="rgb(var(--c-accent))" strokeWidth={2.25} dot={false} {...CHART_MOTION()} animationDuration={1100} />
              {marks.map((m) => (
                <ReferenceDot key={m.yearOffset} x={pointLabel(proj.from, m.yearOffset, MONTH_SHORT)} y={Math.round(net.p50[m.yearOffset])} r={6} fill="rgb(var(--c-canvas))" stroke="rgb(var(--c-accent))" strokeWidth={2.5}
                  style={{ cursor: "pointer" }} onClick={() => router.push(`/plan/annuel?objectif=${m.id}`)} label={{ value: `${m.name}${m.more ? ` +${m.more}` : ""} · ${m.year}`, position: "top", fontSize: 11, fill: "rgb(var(--c-ink))" }} />))}
            </ComposedChart>
          </LazyChart>)}</div>
      </Statement>
      {err && <ErrorState message={err} />}
      <Movers label={`D'ici fin ${end}`} saved={added} repaid={repaid} revalued={net ? net.p50[n] - start - added - repaid : null} />
      {span !== "plan" && lastCapacity && after != null && <div className="w-56"><CurrencyInput label={`Épargne par an après ${lastCapacity.year}`} value={after} onChange={(v) => setPerYear(v)} allowNegative /></div>}
      <table className="w-full text-sm proj-table">
        <thead><tr className="text-caption text-muted"><th className="text-left font-normal">&nbsp;</th><th className="text-right font-normal">Aujourd&apos;hui</th><th className="text-right font-normal">Fin {end}</th></tr></thead>
        <tbody>
          <tr><th scope="row">Comptes et placements</th><td>{s.nothingYet ? "—" : <Amount value={financial0} digits={0} />}</td><td>{financialN == null ? "…" : <Amount value={financialN} digits={0} />}</td></tr>
          {rows.assets.map((a) => <tr key={a.id}><th scope="row"><Link href={`/patrimoine/actifs/${a.id}`} className="hover:underline underline-offset-2">{a.name}</Link></th><td><Amount value={a.v[0]} digits={0} /></td><td><Amount value={a.v[n]} digits={0} /></td></tr>)}
          {rows.loans.map((l) => <tr key={l.id}><th scope="row"><Link href={`/patrimoine/prets/${l.id}`} className="hover:underline underline-offset-2">{l.name}</Link></th><td>−<Amount value={l.v[0]} digits={0} /></td><td>{l.v[n] > 0.5 ? <>−<Amount value={l.v[n]} digits={0} /></> : <Amount value={0} digits={0} />}</td></tr>)}
        </tbody>
        <tfoot><tr><th scope="row">Patrimoine net</th><td>{s.nothingYet ? "—" : <Amount value={start} digits={0} />}</td><td>{net ? <Amount value={net.p50[n]} digits={0} /> : "…"}</td></tr></tfoot>
      </table>
    </div>
  );
  }
}
