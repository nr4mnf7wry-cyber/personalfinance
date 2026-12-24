"use client";
// Barre des totaux du mois (collée en haut) : identique dans Saisie et Flux.
import { memo } from "react";
import Amount from "@/components/ui/Amount";
import InfoTip from "@/components/ui/InfoTip";
import type { CalendarMonth } from "@/lib/calendar/month";
import { useTween } from "@/lib/hooks/useTween";

const PACE = { neutral: "bg-accent", amber: "bg-warning", red: "bg-negative" } as const;

function TotalsBar({ t }: { t: CalendarMonth["totals"] }) {
  const reste = useTween(t.reste);
  const budget = t.income != null ? t.income - t.fixed - (t.savingsGoal ?? 0) : null;
  const used = budget && budget > 0 ? Math.min(1, t.variables / budget) : null;
  const Cell = ({ label, value, sub, tip }: { label: string; value: number | null; sub?: React.ReactNode; tip?: string }) => (
    <div className="min-w-0"><dt className="text-caption text-muted truncate">{label}{tip && <InfoTip text={tip} />}</dt>
      <dd className="tabular-nums text-sm font-medium">{value == null ? "—" : <Amount value={value} digits={0} />}{sub && <span className="block text-caption font-normal text-muted truncate">{sub}</span>}</dd></div>
  );
  return (
    <section aria-label="Totaux du mois" className="sticky top-[var(--header-h,56px)] z-20 -mx-4 sm:mx-0 px-4 sm:px-5 py-3 bg-surface border-b border-line sm:border sm:rounded-xl">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-caption text-muted">Reste à dépenser<InfoTip text="Revenus − charges fixes (payées et prévues) − objectif d'épargne − dépenses variables." /></p>
          <p className={`text-2xl font-semibold tabular-nums leading-tight ${t.reste != null && t.reste < 0 ? "text-negative" : "text-ink"}`} aria-live="polite">
            {reste.shown == null ? "—" : <Amount value={reste.shown} digits={0} />}</p>
        </div>
        <div className="text-right">
          <p className="text-caption text-muted">Par jour restant</p>
          <p className="text-lg font-semibold tabular-nums">{t.perDay == null ? "—" : <Amount value={t.perDay} digits={0} />}</p>
          {t.daysLeft != null && <p className="text-caption text-muted">{t.daysLeft} j</p>}
        </div>
      </div>
      <div className="mt-2 h-1.5 rounded bg-line overflow-hidden" role="meter" aria-label="Dépenses variables par rapport au disponible" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used == null ? undefined : Math.round(used * 100)}>
        {used != null && <div className={`h-full w-full origin-left ${PACE[t.pace]} transition-[transform,background-color] duration-300`} style={{ transform: `scaleX(${Math.min(1, used)})` }} />}
      </div>
      <dl className="mt-3 grid grid-cols-2 min-[480px]:grid-cols-4 gap-x-4 gap-y-2">
        <Cell label="Revenus" value={t.income} sub={t.incomeSource === "estimé" ? "estimés" : t.incomeSource === "confirmé" ? "attendus" : t.incomeSource === "reçu" ? "reçus" : undefined} />
        <Cell label="Charges fixes" value={t.fixed} sub={<>payées <Amount value={t.fixedPaid} digits={0} /> · prévues <Amount value={t.fixedScheduled} digits={0} /></>} />
        <Cell label="Dépenses variables" value={t.variables} />
        <Cell label="Objectif d'épargne" value={t.savingsGoal} sub={t.savingsGoalSource === "estimé" ? "estimé (objectifs)" : undefined} />
      </dl>
    </section>
  );
}
export default memo(TotalsBar);
