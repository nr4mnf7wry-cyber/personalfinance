"use client";
// Barre de synthèse du mois (collée en haut) : une seule bande, séparateurs fins, pas de cartes.
// Mêmes chiffres dans Saisie et Plan > Ce mois (computeCalendarMonth).
import { memo } from "react";
import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import type { CalendarMonth } from "@/lib/calendar/month";
import { useTween } from "@/lib/hooks/useTween";

const PACE = { neutral: "bg-ink", amber: "bg-warning", red: "bg-negative" } as const;

function SummaryBar({ t }: { t: CalendarMonth["totals"] }) {
  const reste = useTween(t.reste);
  const budget = t.income != null ? t.income - t.fixed - (t.savingsGoal ?? 0) - t.plannedScheduled : null;
  const used = budget && budget > 0 ? Math.min(1, t.variables / budget) : null;
  const Cell = ({ label, value, sub, strong, tip }: { label: string; value: number | null; sub?: React.ReactNode; strong?: boolean; tip?: string }) => (
    <div className="min-w-0 px-4 py-2.5 bg-surface">
      <dt className="text-caption text-muted truncate">{label}{tip && <InfoTip text={tip} />}</dt>
      <dd className={`tabular-nums truncate ${strong ? "text-lg font-semibold text-ink" : "text-sm font-medium"} ${strong && value != null && value < 0 ? "text-negative" : ""}`}>
        {value == null ? "—" : <Amount value={value} digits={0} />}
        {sub && <span className="block text-caption font-normal text-muted truncate">{sub}</span>}
      </dd>
    </div>
  );
  return (
    <section aria-label="Synthèse du mois" aria-live="polite" className="planner-summary md:sticky md:top-[var(--header-h,56px)] z-20 -mx-4 sm:mx-0 bg-surface border-y sm:border border-line sm:rounded-lg">
      <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-line sm:rounded-t-lg overflow-hidden">
        <Cell label="Revenus" value={t.income} sub={t.incomeSource === "estimé" ? "estimés" : t.incomeSource === "confirmé" ? "attendus" : t.incomeSource === "reçu" ? "reçus" : undefined} />
        <Cell label="Charges fixes" value={t.fixed} sub={<>payées <Amount value={t.fixedPaid} digits={0} /></>} />
        <Cell label="Variables" value={t.variables} />
        <Cell label="Épargne prévue" value={t.savingsGoal} sub={t.savingsGoalSource === "estimé" ? "d'après vos objectifs" : undefined} />
        <Cell label="Reste à dépenser" strong value={reste.shown} tip="Revenus − charges fixes (payées et prévues) − épargne prévue − dépenses variables − dépenses planifiées non payées."
          sub={t.plannedScheduled > 0 ? <>après <Amount value={t.plannedScheduled} digits={0} /> planifiés</> : undefined} />
        <Cell label="Par jour" strong value={t.perDay} sub={t.daysLeft != null ? `${t.daysLeft} jour${t.daysLeft > 1 ? "s" : ""} restant${t.daysLeft > 1 ? "s" : ""}` : "mois passé"} />
      </dl>
      <div className="h-[3px] bg-line/70 overflow-hidden sm:rounded-b-lg" role="meter" aria-label="Rythme des dépenses variables par rapport au disponible" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used == null ? undefined : Math.round(used * 100)}>
        {used != null && <div className={`h-full w-full origin-left ${PACE[t.pace]} transition-transform duration-300`} style={{ transform: `scaleX(${used})` }} />}
      </div>
    </section>
  );
}
export default memo(SummaryBar);
