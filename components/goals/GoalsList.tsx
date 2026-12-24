"use client";
// Plan › Objectifs : liste (progression, actuel/cible, date prévue vs cible, statut) + contrôle d'ensemble face à la
// capacité d'épargne des Hypothèses. Détail, création et hypothèses s'ouvrent dans un tiroir (?objectif=, ?nouveau=1, ?hypotheses=1).
import { useCallback, useEffect, useMemo, useState } from "react";
import { FeasBadge, TypeIcon, TYPE_LABEL, fmtMonth } from "@/components/goals/GoalBits";
import GoalDetail from "@/components/goals/GoalDetail";
import GoalWizard from "@/components/goals/GoalWizard";
import AssumptionsPanel from "@/components/plan/AssumptionsPanel";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import InfoTip from "@/components/ui/InfoTip";
import PageHeader from "@/components/ui/PageHeader";
import { PageSkeleton, EmptyState, ErrorState } from "@/components/ui/States";
import { feasibilityCheck } from "@/lib/goals/plan";
import { useGoalProbability } from "@/lib/hooks/useGoalProbability";
import { useGoalsData, type GoalsData } from "@/lib/hooks/useGoalsData";

type Panel = { kind: "goal"; id: string } | { kind: "new" } | { kind: "assumptions" } | null;
function readPanel(): Panel {
  const q = new URLSearchParams(window.location.search);
  if (q.get("objectif")) return { kind: "goal", id: q.get("objectif")! };
  if (q.get("nouveau") === "1" || q.get("type")) return { kind: "new" };
  if (q.get("hypotheses") === "1") return { kind: "assumptions" };
  return null;
}

export default function GoalsList() {
  const d = useGoalsData();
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
  const check = useMemo(() => feasibilityCheck(live.map((p) => ({ id: p.goal.id, name: p.goal.name, priority: p.goal.priority, input: p.input, plan: p.plan })), d.capacity.value), [live, d.capacity.value]);

  if (d.loading) return <PageSkeleton rows={4} />;
  if (d.error) return <ErrorState message={d.error} onRetry={d.reload} />;
  const current = panel?.kind === "goal" ? d.plans.find((p) => p.goal.id === panel.id) : null;

  return (
    <div className="space-y-6">
      <PageHeader title="Objectifs" subtitle="Montants actuels calculés à partir de vos comptes et placements">
        <Button onClick={() => setPanel({ kind: "assumptions" })}>Hypothèses</Button>
        <Button variant="primary" onClick={() => setPanel({ kind: "new" })}>Nouvel objectif</Button>
      </PageHeader>

      {live.length === 0 ? (
        <EmptyState title="Aucun objectif pour l'instant" hint="Un mariage, un fonds d'urgence, une maison : donnez-lui une cible et une date, et reliez le compte qui le finance."
          action={<Button variant="primary" onClick={() => setPanel({ kind: "new" })}>Créer un objectif</Button>} />
      ) : (
        <>
          <Feasibility check={check} d={d} onAssumptions={() => setPanel({ kind: "assumptions" })} />
          <ul className="card divide-y divide-line" aria-label="Objectifs en cours">
            {live.map((p) => <GoalRowItem key={p.goal.id} p={p} d={d} onOpen={() => setPanel({ kind: "goal", id: p.goal.id })} />)}
          </ul>
        </>
      )}
      {closed.length > 0 && (
        <details className="text-sm"><summary className="cursor-pointer text-muted">Clôturés et archivés ({closed.length})</summary>
          <ul className="mt-2 card divide-y divide-line">{closed.map((p) => <li key={p.goal.id}><button type="button" className="w-full text-left px-5 py-3 hover:bg-gray-50" onClick={() => setPanel({ kind: "goal", id: p.goal.id })}>{p.goal.name}</button></li>)}</ul>
        </details>
      )}

      <Drawer open={panel?.kind === "goal"} title={current?.goal.name ?? "Objectif"} onClose={() => setPanel(null)}>
        {panel?.kind === "goal" && <GoalDetail id={panel.id} d={d} onClose={() => setPanel(null)} onAssumptions={() => setPanel({ kind: "assumptions" })} />}
      </Drawer>
      <Drawer open={panel?.kind === "new"} title="Nouvel objectif" onClose={() => setPanel(null)}>
        {panel?.kind === "new" && <GoalWizard d={d} onCreated={(id) => setPanel({ kind: "goal", id })} onCancel={() => setPanel(null)} />}
      </Drawer>
      <Drawer open={panel?.kind === "assumptions"} title="Hypothèses" onClose={() => setPanel(null)}>
        {panel?.kind === "assumptions" && <AssumptionsPanel a={d.assumptions} compact />}
      </Drawer>
    </div>
  );
}

function Feasibility({ check, d, onAssumptions }: { check: ReturnType<typeof feasibilityCheck>; d: GoalsData; onAssumptions: () => void }) {
  const src = d.capacity.source === "saisie" ? "choisie dans les Hypothèses" : d.capacity.source === "moyenne" ? `épargne réelle moyenne, ${d.capacity.months} mois` : null;
  return (
    <section aria-label="Faisabilité de l'ensemble" className="card p-5 space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-line rounded-lg overflow-hidden">
        <div className="bg-surface p-3"><p className="text-caption text-muted">Capacité d'épargne<InfoTip text="Hypothèses du Plan. Par défaut : épargne réelle moyenne des 6 derniers mois complets." /></p>
          <p className="text-lg font-semibold tabular-nums">{check.capacity == null ? "—" : <Amount value={check.capacity} digits={0} />}<span className="text-small font-normal text-muted">/mois</span></p>
          <p className="text-caption text-muted">{src ?? <button type="button" className="underline" onClick={onAssumptions}>à indiquer</button>}</p></div>
        <div className="bg-surface p-3"><p className="text-caption text-muted">Versements requis (tous objectifs)</p>
          <p className="text-lg font-semibold tabular-nums"><Amount value={check.required} digits={0} /><span className="text-small font-normal text-muted">/mois</span></p>
          {check.unknown.length > 0 && <p className="text-caption text-muted">sans {check.unknown.join(", ")} (date ou montant manquant)</p>}</div>
        <div className="bg-surface p-3"><p className="text-caption text-muted">Bilan</p>
          <p className={`text-lg font-semibold tabular-nums ${check.ok === false ? "text-negative" : ""}`}>{check.gap == null ? "—" : check.ok ? <>Marge <Amount value={-check.gap} digits={0} /></> : <>Manque <Amount value={check.gap} digits={0} /></>}</p>
          <p className="text-caption text-muted">{check.ok == null ? "capacité inconnue" : check.ok ? "tous les objectifs sont finançables" : "par mois"}</p></div>
      </div>
      {check.options.length > 0 && <ul className="text-sm space-y-0.5">{check.options.map((o, i) => <li key={i}>{o.label}</li>)}</ul>}
    </section>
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

function GoalRowItem({ p, d, onOpen }: { p: GoalsData["plans"][number]; d: GoalsData; onOpen: () => void }) {
  const pr = useGoalProbability(p, d);
  const late = p.plan.completion && p.input.targetDate && p.plan.completion > p.input.targetDate;
  return (
    <li>
      <button type="button" onClick={onOpen} className="w-full text-left px-5 py-4 hover:bg-gray-50 focus-visible:bg-gray-50 flex items-center gap-4">
        <div className="relative"><Ring pct={p.plan.pct} label={`Progression de ${p.goal.name}`} /><span className="absolute inset-0 flex items-center justify-center text-[10px] tabular-nums text-muted">{p.plan.pct == null ? "—" : Math.round(p.plan.pct * 100)}</span></div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-ink truncate flex items-center gap-2"><TypeIcon type={p.goal.type} className="h-4 w-4" />{p.goal.name}<span className="sr-only"> — {TYPE_LABEL[p.goal.type]}</span></span>
            <span className="flex items-center gap-2">{pr.probability != null && <span className="text-caption text-muted tabular-nums" title="Probabilité d'atteinte (simulation)">{Math.round(pr.probability * 100)} %</span>}<FeasBadge f={p.plan.feasibility} /></span>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-small text-muted tabular-nums">
            <span>{p.input.current == null ? "—" : <Amount value={p.input.current} digits={0} />} / {p.input.target == null ? "—" : <Amount value={p.input.target} digits={0} />}</span>
            <span className={late ? "text-warning" : ""}>prévu {fmtMonth(p.plan.completion)} · cible {p.goal.period ?? fmtMonth(p.input.targetDate)}</span>
            <span>requis {p.plan.required == null ? "—" : <Amount value={p.plan.required} digits={0} />}/mois</span>
          </div>
          {p.reasons.length > 0 && <p className="text-caption text-muted truncate">{p.reasons[0]}</p>}
        </div>
      </button>
    </li>
  );
}
