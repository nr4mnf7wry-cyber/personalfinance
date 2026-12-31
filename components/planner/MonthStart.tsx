"use client";
// Début de mois (Saisie et Ce mois) : revenus attendus − charges fixes − épargne visée = disponible ; un geste pour confirmer.
// Proposé : l'estimation du mois (lib/calendar/month.ts). Confirmé : replié sur une ligne, modifiable tout le mois.
import Link from "next/link";
import { useState } from "react";
import type { Intro } from "@/components/planner/StatementHeader";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { useToast } from "@/components/ui/Toast";
import type { CalendarMonth } from "@/lib/calendar/month";
import type { MonthData } from "@/lib/hooks/useCalendarMonth";

export default function MonthStart({ cal, flow, onConfirm }: { cal: CalendarMonth; flow: MonthData["flow"]; onConfirm: (p: Record<string, unknown>) => Promise<string | null> }) {
  const toast = useToast(); const t = cal.totals; const saved = flow?.expectedIncome ?? null;
  const [typed, setTyped] = useState<number | null | undefined>(undefined); // undefined = pas touché : suit l'estimation
  const income = typed === undefined ? saved ?? t.income : typed; const goal = t.savingsGoal;
  const avail = income != null ? income - t.fixed - (goal ?? 0) - t.plannedScheduled : null;
  return (
    <div data-edit aria-label="Revenus attendus et disponible" role="group" className="statement-intro">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44"><CurrencyInput quiet label="Revenus attendus" value={income} onChange={setTyped} hint={typed === undefined && saved == null && t.incomeSource === "estimé" ? "Estimés" : undefined} /></div>
        <div className="pb-1"><p className="text-caption text-muted">{t.savingsGoalSource === "plan" ? "Épargne visée · plan" : "Épargne visée"}</p><p className="tabular-nums font-medium">{goal == null ? <Link href="/plan/annuel" className="text-accent-strong">À fixer</Link> : <Amount value={goal} digits={0} />}</p></div>
        <div className="pb-1"><p className="text-caption text-muted">Disponible</p><p className="tabular-nums font-medium">{avail == null ? "—" : <Amount value={avail} digits={0} />}</p></div>
        <Button variant="primary" className="mb-1" disabled={income == null && saved == null} onClick={async () => { const e = await onConfirm({ expectedIncome: income, confirmStart: true }); if (e) toast(e, "error"); else setTyped(undefined); }}>{flow?.startConfirmedAt ? "Modifier" : "Confirmer"}</Button>
      </div>
    </div>
  );
}

/** Invitation de l'en-tête : ouverte dans Ce mois tant que le mois n'est pas confirmé, sinon une ligne à déplier. */
export function monthStart(c: { cal: CalendarMonth | null; data: MonthData | null; setFlow: (p: Record<string, unknown>) => Promise<string | null> }, o: { complete: boolean; open: boolean }): Intro | undefined {
  if (!c.cal || o.complete) return undefined;
  const confirmed = !!c.data?.flow?.startConfirmedAt;
  return { title: confirmed ? "Revenus attendus" : "Confirmer le mois", open: o.open && !confirmed, node: <MonthStart cal={c.cal} flow={c.data?.flow ?? null} onConfirm={c.setFlow} /> };
}
