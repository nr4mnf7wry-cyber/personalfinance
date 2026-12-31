"use client";
// Synthèse du plan : UN chiffre (capacité d'épargne du Plan N+1, € et % des revenus nets, écart à l'atterrissage N),
// cascade N+1 (revenus → charges → projets → capacité → allocation), petite vue pluriannuelle avec les événements de vie.
import dynamic from "next/dynamic";
import { Delta } from "@/components/fplan/parts";
import type { WaterfallStep, YearPoint } from "@/components/fplan/PlanCharts";
import Statement, { type StatementStatus } from "@/components/ui/Statement";
import { formatPct } from "@/lib/format";
import type { PlanResult } from "@/lib/fplan/computePlan";
import type { LifeEvent } from "@/lib/fplan/types";
import { gridCols, groupValue } from "@/lib/plan/grid";

const Box = () => <div className="h-full w-full animate-pulse rounded-md bg-gray-100/70" aria-hidden="true" />;
const Waterfall = dynamic(() => import("@/components/fplan/PlanCharts").then((m) => m.Waterfall), { ssr: false, loading: Box });
const MultiYear = dynamic(() => import("@/components/fplan/PlanCharts").then((m) => m.MultiYear), { ssr: false, loading: Box });

export function capacityKpi(result: PlanResult) {
  const N1 = result.years[0]; const cap = result.capacity.find((c) => c.year === N1) ?? null;
  const landingCol = gridCols(result).find((c) => c.key === "landing")!;
  const landing = groupValue(result, "capacity", landingCol);
  return { year: N1, value: cap?.capacity ?? null, pct: cap?.pctOfIncome ?? null, incomplete: !!cap?.incomplete || result.totals.landing.missing.length > 0, landing };
}

export default function PlanSummary({ result, events, status, busy }: { result: PlanResult; events: LifeEvent[]; status: StatementStatus[]; busy: boolean }) {
  const k = capacityKpi(result); const N1 = k.year;
  const t = result.totals.plan[N1]; const a = result.allocation.years.find((y) => y.year === N1);
  const steps: WaterfallStep[] = [
    { name: "Revenus", value: t?.revenus ?? null, kind: "in" }, { name: "Fixes", value: t?.fixes ?? null, kind: "out" },
    { name: "Variables", value: t?.variables ?? null, kind: "out" }, { name: "Projets", value: t?.projets ?? null, kind: "out" },
    { name: "Capacité", value: k.value, kind: "total" },
    ...(a && k.value != null && k.value > 0 ? ([["Réserve", a.reserve], ["Pension", a.pension], ["Objectifs", a.goalsTotal], ["Rembours.", a.prepayment], ["Placements", a.investments]] as const)
      .filter(([, v]) => (v ?? 0) > 0).map(([name, v]) => ({ name, value: v, kind: "alloc" as const })) : []),
  ];
  const years: YearPoint[] = result.years.map((y) => {
    const p = result.totals.plan[y]; const c = result.capacity.find((x) => x.year === y);
    const ch = p.fixes == null || p.variables == null || p.projets == null ? null : p.fixes + p.variables + p.projets;
    return { year: y, revenus: p.revenus, charges: ch, capacite: c?.capacity ?? null };
  });
  const marks = events.map((e) => ({ year: Number(e.date.slice(0, 4)), label: e.label })).filter((e) => result.years.includes(e.year));
  // Rien à dessiner tant qu'aucun montant n'est connu (compte neuf) : pas d'axes vides
  const drawn = years.some((y) => (y.revenus ?? 0) !== 0 || (y.charges ?? 0) !== 0);
  return (
    <div className="space-y-6">
      <Statement unknown="Revenus à compléter" label={`Capacité d'épargne · Plan ${N1}`} value={k.value} tone={k.value != null && k.value < 0 ? "negative" : undefined} status={status}
        explain={<span className="inline-flex flex-wrap items-baseline gap-x-4 gap-y-1">
          {k.pct != null && <span>{formatPct(k.pct, 1)} des revenus</span>}
          {k.value != null && k.landing != null && <span className="inline-flex items-baseline gap-1.5"><Delta value={k.value} base={k.landing} /> face à {result.baseYear}{k.incomplete && <span className="text-warning">· incomplet</span>}</span>}
          {busy && <span className="text-caption" aria-live="polite">Calcul…</span>}
        </span>}
        aside={[{ label: "Revenus nets", value: t?.revenus ?? null }, { label: "Charges et projets", value: t && drawn && t.fixes != null && t.variables != null && t.projets != null ? t.fixes + t.variables + t.projets : null }]} />
      {drawn && <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-label={`Cascade ${N1}`}>
          <h2 className="text-small font-semibold text-ink mb-2">{N1}</h2>
          <div className="h-56"><Waterfall steps={steps} /></div>
        </section>
        <section aria-label="Années du plan">
          <h2 className="text-small font-semibold text-ink mb-2">{result.years[0]}–{result.years[result.years.length - 1]}</h2>
          <div className="h-56"><MultiYear data={years} events={marks} /></div>
        </section>
      </div>}
    </div>
  );
}
