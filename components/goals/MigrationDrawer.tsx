"use client";
// Comparaison unique « Nouvelles dates prévues » : date de l'ancien calcul (versement prévu, intérêts composés) face à
// l'année d'atteinte du plan, par objectif. Montrée une fois quand un plan actif existe (préférence goalsPlanMigrationSeenAt).
// Aucune donnée supprimée : cible, date et montants mis de côté restent ceux de l'objectif.
import { useMemo } from "react";
import { fmtMonth, fmtYear } from "@/components/goals/GoalBits";
import Button from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import { migrationComparison, showMigration } from "@/lib/goals/legacy/migration";
import { portfolioAllocation } from "@/lib/hooks/useGoalProbability";
import type { GoalsData } from "@/lib/hooks/useGoalsData";
import type { PlanGoals } from "@/lib/hooks/usePlanGoals";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { blendedReturn } from "@/lib/plan/assumptions";

const CHANGE = { earlier: "plus tôt", later: "plus tard", same: "inchangée", unknown: "—" } as const;

export default function MigrationDrawer({ d, plan, goals }: { d: GoalsData; plan: PlanGoals; goals: GoalsData["plans"] }) {
  const { prefs, ready, update } = usePreferences();
  const open = ready && !!plan.result && showMigration(prefs.goalsPlanMigrationSeenAt, !!plan.active, goals.length);
  const rows = useMemo(() => {
    if (!open || !plan.result) return [];
    const alloc = portfolioAllocation(d);
    const ret = alloc ? blendedReturn(d.assumptions.assets, alloc) : null;
    return migrationComparison(goals.map((p) => ({ input: p.input, monthlyPlanned: p.goal.monthlyPlanned, expectedReturnPct: p.goal.expectedReturnPct })), plan.result.goals, ret, new Date());
  }, [open, plan.result, goals, d]);
  const close = () => update({ goalsPlanMigrationSeenAt: new Date().toISOString() });
  return (
    <Drawer open={open && rows.some((r) => r.oldDate != null)} title="Nouvelles dates prévues" onClose={close}>
      <div className="space-y-4">
        <p className="text-small text-muted">Vos objectifs sont désormais financés par le plan. Cibles, dates et montants mis de côté sont conservés.</p>
        <table className="w-full text-sm">
          <caption className="sr-only">Date prévue avant et selon le plan</caption>
          <thead><tr className="text-caption text-muted"><th scope="col" className="text-left font-normal py-1">Objectif</th><th scope="col" className="text-right font-normal">Avant</th><th scope="col" className="text-right font-normal">Selon le plan</th><th scope="col" className="text-right font-normal sr-only sm:not-sr-only">Écart</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id}><td className="py-2">{r.name}</td><td className="text-right tabular-nums text-muted">{fmtMonth(r.oldDate)}</td>
                <td className="text-right tabular-nums">{fmtYear(r.newYear, r.beyondHorizon)}</td>
                <td className={`text-right text-caption ${r.change === "later" ? "text-warning" : "text-muted"}`}>{CHANGE[r.change]}</td></tr>))}
          </tbody>
        </table>
        <Button variant="primary" onClick={close}>Compris</Button>
      </div>
    </Drawer>
  );
}
