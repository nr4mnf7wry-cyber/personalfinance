"use client";
// Plan › Objectifs : liste (progression, actuel/cible, année prévue par le plan vs date cible, statut, probabilité) et
// versements du plan. Le plan pluriannuel est la seule entrée des objectifs : financement, année d'atteinte, probabilité,
// statut et options viennent de computePlan (usePlanGoals) ; le montant actuel vient des sources liées (useGoalsData).
// Détail, création et hypothèses s'ouvrent dans un tiroir (?objectif=, ?nouveau=1, ?hypotheses=1).
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FeasBadge, TypeIcon, TYPE_LABEL, fmtMonth, fmtYear } from "@/components/goals/GoalBits";
import GoalDetail from "@/components/goals/GoalDetail";
import GoalWizard from "@/components/goals/GoalWizard";
import MigrationDrawer from "@/components/goals/MigrationDrawer";
import AssumptionsPanel from "@/components/plan/AssumptionsPanel";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import PageHeader from "@/components/ui/PageHeader";
import Statement from "@/components/ui/Statement";
import { PageSkeleton, EmptyState, ErrorState } from "@/components/ui/States";
import type { GoalView } from "@/lib/goals/verdict";
import { useGoalsData, type GoalsData } from "@/lib/hooks/useGoalsData";
import { EMPTY_PLAN_GOALS, planGoalsLoader, useGoalViews, type PlanGoals } from "@/lib/hooks/usePlanGoals";

type Panel = { kind: "goal"; id: string } | { kind: "new" } | { kind: "assumptions" } | null;
function readPanel(): Panel {
  const q = new URLSearchParams(window.location.search);
  if (q.get("objectif")) return { kind: "goal", id: q.get("objectif")! };
  if (q.get("nouveau") === "1" || q.get("type")) return { kind: "new" };
  if (q.get("hypotheses") === "1") return { kind: "assumptions" };
  return null;
}

/** Données des objectifs + plan, rechargés ensemble après chaque modification d'un objectif. */
export function useGoalsWithPlan() {
  const base = useGoalsData();
  const [plan, setPlan] = useState<PlanGoals>(EMPTY_PLAN_GOALS);
  const [planKey, setPlanKey] = useState(0);
  const baseReload = base.reload;
  const reload = useCallback(async () => { await baseReload(); setPlanKey((k) => k + 1); }, [baseReload]);
  const d: GoalsData = useMemo(() => ({ ...base, reload }), [base, reload]);
  const views = useGoalViews(d.plans, plan);
  return { d, plan, views, loader: planGoalsLoader(planKey, setPlan) };
}

export default function GoalsList() {
  const { d, plan, views, loader } = useGoalsWithPlan();
  const [panel, setPanelState] = useState<Panel>(null);
  useEffect(() => { setPanelState(readPanel()); }, []);
  const setPanel = useCallback((p: Panel) => {
    setPanelState(p);
    const u = new URL(window.location.href); ["objectif", "nouveau", "hypotheses", "type", "nom", "categorie"].forEach((k) => u.searchParams.delete(k));
    if (p?.kind === "goal") u.searchParams.set("objectif", p.id); else if (p?.kind === "new") u.searchParams.set("nouveau", "1"); else if (p?.kind === "assumptions") u.searchParams.set("hypotheses", "1");
    window.history.replaceState(window.history.state, "", u.toString());
  }, []);

  const live = useMemo(() => d.plans.filter((p) => !p.goal.archived && p.goal.status !== "closed").sort((a, b) => a.goal.priority - b.goal.priority), [d.plans]);
  const closed = useMemo(() => d.plans.filter((p) => p.goal.archived || p.goal.status === "closed"), [d.plans]);

  if (d.loading) return <PageSkeleton rows={4} />;
  if (d.error) return <ErrorState message={d.error} onRetry={d.reload} />;
  const current = panel?.kind === "goal" ? d.plans.find((p) => p.goal.id === panel.id) : null;

  return (
    <div className="space-y-6">
      {loader}
      <PageHeader title="Objectifs" subtitle="Financés par le plan · montants actuels calculés à partir de vos comptes et placements">
        <Button onClick={() => setPanel({ kind: "assumptions" })}>Hypothèses</Button>
        <Button variant="primary" onClick={() => setPanel({ kind: "new" })}>Nouvel objectif</Button>
      </PageHeader>

      {live.length === 0 ? (
        <EmptyState title="Aucun objectif pour l'instant" hint="Un mariage, un fonds d'urgence, une maison : donnez-lui une cible et une date, et reliez le compte qui le finance."
          action={<Button variant="primary" onClick={() => setPanel({ kind: "new" })}>Créer un objectif</Button>} />
      ) : (
        <>
          <PlanFunding plan={plan} views={views} ids={live.map((p) => p.goal.id)} />
          <ul className="divide-y divide-line border-b border-line" aria-label="Objectifs en cours">
            {live.map((p) => <GoalRowItem key={p.goal.id} p={p} v={views.get(p.goal.id)!} loading={plan.loading} onOpen={() => setPanel({ kind: "goal", id: p.goal.id })} />)}
          </ul>
        </>
      )}
      {closed.length > 0 && (
        <details className="text-sm"><summary className="cursor-pointer text-muted">Clôturés et archivés ({closed.length})</summary>
          <ul className="mt-2 divide-y divide-line border-y border-line">{closed.map((p) => <li key={p.goal.id}><button type="button" className="w-full text-left px-5 py-3 hover:bg-gray-50" onClick={() => setPanel({ kind: "goal", id: p.goal.id })}>{p.goal.name}</button></li>)}</ul>
        </details>
      )}

      <Drawer open={panel?.kind === "goal"} title={current?.goal.name ?? "Objectif"} onClose={() => setPanel(null)}>
        {panel?.kind === "goal" && <GoalDetail id={panel.id} d={d} plan={plan} view={views.get(panel.id) ?? null} onClose={() => setPanel(null)} onAssumptions={() => setPanel({ kind: "assumptions" })} />}
      </Drawer>
      <Drawer open={panel?.kind === "new"} title="Nouvel objectif" onClose={() => setPanel(null)}>
        {panel?.kind === "new" && <GoalWizard d={d} onCreated={(id) => setPanel({ kind: "goal", id })} onCancel={() => setPanel(null)} />}
      </Drawer>
      <Drawer open={panel?.kind === "assumptions"} title="Hypothèses" onClose={() => setPanel(null)}>
        {panel?.kind === "assumptions" && <AssumptionsPanel a={d.assumptions} compact />}
      </Drawer>
      {panel == null && <MigrationDrawer d={d} plan={plan} goals={live} />}
    </div>
  );
}

// Versements du plan la 1re année : allocation aux objectifs (par mois) face à la capacité d'épargne de l'année
function PlanFunding({ plan, views, ids }: { plan: PlanGoals; views: Map<string, GoalView>; ids: string[] }) {
  const y = plan.firstYear; const r = plan.result;
  const cap = r && y != null ? r.capacity.find((c) => c.year === y)?.capacity ?? null : null;
  const funded = y == null ? null : ids.reduce((a, id) => a + (views.get(id)?.fundedByYear[y] ?? 0), 0);
  const late = ids.filter((id) => ["at_risk", "not_feasible"].includes(views.get(id)?.status ?? "")).length;
  return (
    <Statement label={y == null ? "Versements du plan" : `Versements du plan · ${y}`} value={funded == null ? null : Math.round(funded / 12)}
      tip="Part de la capacité d'épargne du plan allouée à vos objectifs (ordre des réglages : réserve, épargne-pension, objectifs par priorité…), par mois."
      unknown={plan.loading ? "Calcul du plan…" : "Plan à préparer"}
      status={[...(!plan.active && !plan.loading ? [{ tone: "muted" as const, text: <>Plan de référence, non enregistré · <Link href="/plan/annuel">Préparer le plan</Link></> }] : []),
        ...(late ? [{ tone: "warning" as const, text: `${late} objectif${late > 1 ? "s" : ""} en retard sur le plan` }] : [])]}
      aside={[{ label: "Capacité d'épargne", value: cap == null ? null : Math.round(cap / 12), sub: y == null ? "plan" : `par mois · plan ${y}` }]} />
  );
}

function Ring({ pct, label }: { pct: number | null; label: string }) {
  const r = 16, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 40 40" className="h-10 w-10 shrink-0 -rotate-90" role="img" aria-label={`${label} : ${pct == null ? "inconnu" : `${Math.round(pct * 100)} %`}`}>
      <circle cx="20" cy="20" r={r} fill="none" stroke="rgb(var(--c-line))" strokeWidth="3.5" />
      {pct != null && <circle cx="20" cy="20" r={r} fill="none" stroke="rgb(var(--c-accent))" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, Math.max(0, pct)))} />}
    </svg>
  );
}

function GoalRowItem({ p, v, loading, onOpen }: { p: GoalsData["plans"][number]; v: GoalView; loading: boolean; onOpen: () => void }) {
  const deadline = p.input.targetDate?.getFullYear() ?? null;
  const late = v.completionYear != null && deadline != null && v.completionYear > deadline;
  return (
    <li>
      <button type="button" onClick={onOpen} className="w-full text-left px-2 -mx-2 py-4 rounded-md hover:bg-gray-50 focus-visible:bg-gray-50 flex items-center gap-4">
        <div className="relative"><Ring pct={v.pct} label={`Progression de ${p.goal.name}`} /><span className="absolute inset-0 flex items-center justify-center text-[10px] tabular-nums text-muted">{v.pct == null ? "—" : Math.round(v.pct * 100)}</span></div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-ink truncate flex items-center gap-2"><TypeIcon type={p.goal.type} className="h-4 w-4" />{p.goal.name}<span className="sr-only"> — {TYPE_LABEL[p.goal.type]}</span></span>
            <span className="flex items-center gap-2">{v.probability != null && <span className="text-caption text-muted tabular-nums" title="Probabilité d'atteinte (simulation du plan)">{Math.round(v.probability * 100)} %</span>}
              {loading && !v.inPlan ? <span className="text-caption text-muted">Calcul…</span> : <FeasBadge f={v.status} />}</span>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-small text-muted tabular-nums">
            <span>{p.input.current == null ? "—" : <Amount value={p.input.current} digits={0} />} / {p.input.target == null ? "—" : <Amount value={p.input.target} digits={0} />}</span>
            <span className={late ? "text-warning" : ""}>prévu {fmtYear(v.completionYear, v.beyondHorizon)} · cible {p.goal.period ?? fmtMonth(p.input.targetDate)}</span>
            <span>plan {v.perMonth == null ? "—" : <Amount value={v.perMonth} digits={0} />}/mois{v.firstYear != null ? ` en ${v.firstYear}` : ""}</span>
          </div>
          {p.reasons.length > 0 && <p className="text-caption text-muted truncate">{p.reasons[0]}</p>}
        </div>
      </button>
    </li>
  );
}
