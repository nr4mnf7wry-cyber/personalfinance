"use client";
import Link from "next/link";
import { useMemo } from "react";
import { FeasBadge, Progress, TypeIcon, TYPE_LABEL, fmtMonth, STATUS_LABEL } from "@/components/goals/GoalBits";
import Amount from "@/components/ui/Amount";
import { buttonClass } from "@/components/ui/Button";
import InfoTip from "@/components/ui/InfoTip";
import { KpiRow } from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import Segmented from "@/components/ui/Segmented";
import { PageSkeleton, EmptyState, ErrorState } from "@/components/ui/States";
import { allocate } from "@/lib/goals/plan";
import { useGoalsData } from "@/lib/hooks/useGoalsData";
import { usePreferences } from "@/lib/hooks/usePreferences";

export default function GoalsList() {
  const d = useGoalsData();
  const { prefs, update } = usePreferences();
  const mode = prefs.goalAllocationMode ?? "priority";
  const live = d.plans.filter((p) => !p.goal.archived && p.goal.status !== "closed");
  const closed = d.plans.filter((p) => p.goal.archived || p.goal.status === "closed");
  const alloc = useMemo(() => allocate(live.map((p) => ({ id: p.goal.id, priority: p.goal.priority, required: p.plan.required, monthlyPlanned: p.goal.monthlyPlanned })), d.capacity.value, mode),
    [live, d.capacity.value, mode]);
  if (d.loading) return <PageSkeleton rows={4} />;
  if (d.error) return <ErrorState message={d.error} onRetry={d.reload} />;
  const planned = live.reduce((a, p) => a + (p.goal.monthlyPlanned ?? 0), 0);
  return (
    <div className="space-y-8">
      <PageHeader title="Projets & objectifs" subtitle="Ce que vous préparez, et à quel rythme">
        <Link href="/plan/objectifs/nouveau" className={buttonClass("primary")}>Nouvel objectif</Link>
      </PageHeader>
      {live.length === 0 ? (
        <EmptyState title="Aucun objectif pour l'instant" hint="Un mariage, un fonds d'urgence, une maison : donnez-lui une cible et une date, l'application calcule le rythme." action={<Link href="/plan/objectifs/nouveau" className={buttonClass("primary")}>Créer un objectif</Link>} />
      ) : (
        <>
          <KpiRow items={[
            { label: "Capacité mensuelle moyenne", value: d.capacity.value, note: d.capacity.value == null ? `${d.capacity.months} mois complets saisis (3 requis)` : `Moyenne de ${d.capacity.months} mois` },
            { label: "Versements prévus", value: planned },
            { label: mode === "priority" ? "Non affecté après cascade" : "Reste après versements", value: alloc.unused },
          ]} />
          {alloc.exceeds && <p role="alert" className="text-sm text-negative">Les versements prévus (<Amount value={alloc.total} digits={0} />/mois) dépassent votre capacité moyenne (<Amount value={d.capacity.value!} digits={0} />/mois).</p>}
          <section aria-label="Objectifs en cours">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <h2 className="text-h3">En cours <InfoTip text="Cascade : l'objectif le plus prioritaire reçoit d'abord son versement requis. Montants fixes : vos versements prévus tels quels." /></h2>
              <Segmented label="Répartition" value={mode} onChange={(v) => update({ goalAllocationMode: v })}
                items={[{ id: "priority", label: "Par priorité" }, { id: "fixed", label: "Montants fixes" }] as const} />
            </div>
            <ul className="card divide-y divide-line">
              {live.map((p) => {
                const a = alloc.lines.find((l) => l.id === p.goal.id);
                return (
                  <li key={p.goal.id}>
                    <Link href={`/plan/objectifs/${p.goal.id}`} className="block px-5 py-4 hover:bg-gray-50 focus-visible:bg-gray-50">
                      <div className="flex items-start gap-3">
                        <TypeIcon type={p.goal.type} />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-ink truncate">{p.goal.name}<span className="sr-only"> — {TYPE_LABEL[p.goal.type]}</span></span>
                            <FeasBadge f={p.plan.feasibility} />
                          </div>
                          <Progress pct={p.plan.pct} label={`Progression de ${p.goal.name}`} />
                          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-small text-muted tabular-nums">
                            <span>{p.input.current == null ? "—" : <Amount value={p.input.current} digits={0} />} / {p.input.target == null ? "—" : <Amount value={p.input.target} digits={0} />}{p.goal.period ? ` · ${p.goal.period}` : p.input.targetDate ? ` · ${fmtMonth(p.input.targetDate)}` : ""}</span>
                            <span>Requis {p.plan.required == null ? "—" : <Amount value={p.plan.required} digits={0} />} · prévu {p.goal.monthlyPlanned == null ? "—" : <Amount value={p.goal.monthlyPlanned} digits={0} />}{mode === "priority" && a && a.shortfall > 0 ? <> · manque <Amount value={a.shortfall} digits={0} /></> : null}</span>
                          </div>
                          {p.goal.type === "project" && <span className="text-caption text-muted">{STATUS_LABEL[p.goal.status]}</span>}
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
      {closed.length > 0 && (
        <details className="text-sm"><summary className="cursor-pointer text-muted">Clôturés et archivés ({closed.length})</summary>
          <ul className="mt-2 card divide-y divide-line">{closed.map((p) => <li key={p.goal.id}><Link href={`/plan/objectifs/${p.goal.id}`} className="block px-5 py-3 hover:bg-gray-50">{p.goal.name}</Link></li>)}</ul>
        </details>
      )}
    </div>
  );
}
