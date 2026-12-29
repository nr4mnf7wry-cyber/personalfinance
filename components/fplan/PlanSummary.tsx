"use client";
// Synthèse du plan : UN chiffre (capacité d'épargne du Plan N+1, € et % des revenus nets, écart à l'atterrissage N),
// cascade N+1 (revenus → charges → projets → capacité → allocation), petite vue pluriannuelle avec les événements de vie,
// bandeau des objectifs (année d'atteinte attendue + statut).
import clsx from "clsx";
import dynamic from "next/dynamic";
import { Delta, Money } from "@/components/fplan/parts";
import type { WaterfallStep, YearPoint } from "@/components/fplan/PlanCharts";
import InfoTip from "@/components/ui/InfoTip";
import Statement, { type StatementStatus } from "@/components/ui/Statement";
import { formatPct } from "@/lib/format";
import type { PlanResult } from "@/lib/fplan/computePlan";
import { FLAG_LABEL } from "@/lib/fplan/explain";
import type { GoalOutcome } from "@/lib/fplan/goalOutcomes";
import type { LifeEvent } from "@/lib/fplan/types";
import { gridCols, groupValue } from "@/lib/plan/grid";

const Box = () => <div className="h-full w-full animate-pulse rounded-md bg-gray-100/70" aria-hidden="true" />;
const Waterfall = dynamic(() => import("@/components/fplan/PlanCharts").then((m) => m.Waterfall), { ssr: false, loading: Box });
const MultiYear = dynamic(() => import("@/components/fplan/PlanCharts").then((m) => m.MultiYear), { ssr: false, loading: Box });

export const GOAL_STATUS: Record<GoalOutcome["status"], { label: string; cls: string }> = {
  on_track: { label: "En bonne voie", cls: "bg-positive-soft text-positive" }, at_risk: { label: "À risque", cls: "bg-warning-soft text-warning" },
  not_feasible: { label: "Non réalisable", cls: "bg-negative-soft text-negative" }, unknown: { label: "Inconnu", cls: "bg-gray-100 text-gray-600" },
};

export function capacityKpi(result: PlanResult) {
  const N1 = result.years[0]; const cap = result.capacity.find((c) => c.year === N1) ?? null;
  const landingCol = gridCols(result).find((c) => c.key === "landing")!;
  const landing = groupValue(result, "capacity", landingCol);
  return { year: N1, value: cap?.capacity ?? null, pct: cap?.pctOfIncome ?? null, incomplete: !!cap?.incomplete || result.totals.landing.missing.length > 0, landing };
}

const MISSING = ["goal_target_missing", "goal_date_missing", "goal_current_missing"];
/** Ce qui manque pour évaluer un objectif « Inconnu » (cible, échéance, montant actuel). */
export const goalMissing = (g: GoalOutcome) => MISSING.filter((f) => g.explain.flags.includes(f)).map((f) => FLAG_LABEL[f]).join(" · ");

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
  const names = new Map(result.goalInputs.map((g) => [g.id, g.name]));
  return (
    <div className="space-y-6">
      <Statement label={`Capacité d'épargne · Plan ${N1}`} value={k.value} tone={k.value != null && k.value < 0 ? "negative" : undefined}
        tip="Revenus nets − charges fixes − charges variables − projets." status={status}
        explain={<span className="inline-flex flex-wrap items-baseline gap-x-4 gap-y-1">
          {k.pct != null && <span>{formatPct(k.pct, 1)} des revenus nets</span>}
          <span className="inline-flex items-baseline gap-1.5">vs atterrissage {result.baseYear} <Delta value={k.value} base={k.landing} />{k.incomplete && <span className="text-warning">· incomplet</span>}</span>
          {busy && <span className="text-caption" aria-live="polite">Calcul…</span>}
        </span>}
        aside={[{ label: "Revenus nets", value: t?.revenus ?? null }, { label: "Charges et projets", value: t && t.fixes != null && t.variables != null && t.projets != null ? t.fixes + t.variables + t.projets : null }]} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-label={`Cascade ${N1}`}>
          <h2 className="text-small font-semibold text-ink mb-2">{N1}<InfoTip text="De vos revenus nets à l'allocation de la capacité d'épargne (ordre des Paramètres)." /></h2>
          <div className="h-56"><Waterfall steps={steps} /></div>
        </section>
        <section aria-label="Années du plan">
          <h2 className="text-small font-semibold text-ink mb-2">{result.years[0]}–{result.years[result.years.length - 1]}</h2>
          <div className="h-56"><MultiYear data={years} events={marks} /></div>
        </section>
      </div>
      {result.goals.length > 0 && (
        <section aria-label="Objectifs" className="border-t border-line pt-4">
          <ul className="flex flex-wrap gap-x-8 gap-y-3">
            {result.goals.map((g) => (
              <li key={g.id} className="min-w-[10rem]">
                <p className="text-small text-ink truncate">{names.get(g.id) ?? g.id}</p>
                <p className="flex items-center gap-2 mt-0.5">
                  <span className="text-small tabular-nums text-ink">{g.completionYear ?? "—"}{g.completionBeyondHorizon && <span className="text-muted"> ›</span>}</span>
                  <span className={clsx("rounded px-1.5 py-0.5 text-caption font-medium", GOAL_STATUS[g.status].cls)}>{GOAL_STATUS[g.status].label}</span>
                  {g.probability != null && <span className="text-caption text-muted tabular-nums">{formatPct(g.probability * 100, 0)}</span>}
                </p>
                {g.gap != null && g.gap > 0 && <p className="text-caption text-muted">Écart <Money value={g.gap} /></p>}
                {g.status === "unknown" && <p className="text-caption text-muted">{goalMissing(g)}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
