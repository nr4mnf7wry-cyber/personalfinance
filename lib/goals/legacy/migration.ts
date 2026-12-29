// Comparaison unique « Nouvelles dates prévues » (pur, testé : tests/plan-D.test.ts) : date d'atteinte de l'ancien calcul
// à intérêts composés (versement mensuel prévu de l'objectif, rendement propre sinon celui des Hypothèses — règle de
// l'ancien écran) face à l'année d'atteinte du plan (goalOutcomes.completionYear). Aucune donnée supprimée : cible, date et
// montants mis de côté restent ceux de l'objectif. Montrée une fois (préférence goalsPlanMigrationSeenAt).
import type { GoalOutcome } from "@/lib/fplan/goalOutcomes";
import { planGoal } from "@/lib/goals/legacy/compound";
import type { GoalInput } from "@/lib/goals/plan";

export type MigrationRow = {
  id: string; name: string; oldDate: Date | null; oldYear: number | null; newYear: number | null; beyondHorizon: boolean;
  change: "earlier" | "later" | "same" | "unknown";
};
export type MigrationGoal = { input: GoalInput; monthlyPlanned: number | null; expectedReturnPct: number | null };

export function migrationComparison(goals: MigrationGoal[], outcomes: GoalOutcome[], portfolioReturn: number | null, today: Date): MigrationRow[] {
  return goals.map(({ input, monthlyPlanned, expectedReturnPct }) => {
    const old = planGoal({ ...input, monthlyPlanned, expectedReturnPct: input.type === "wealth" ? expectedReturnPct ?? portfolioReturn : null }, null, today);
    const o = outcomes.find((x) => x.id === input.id) ?? null;
    const oldYear = old.completion ? old.completion.getFullYear() : null; const newYear = o?.completionYear ?? null;
    const change = oldYear == null || newYear == null ? "unknown" : newYear < oldYear ? "earlier" : newYear > oldYear ? "later" : "same";
    return { id: input.id, name: input.name, oldDate: old.completion, oldYear, newYear, beyondHorizon: !!o?.completionBeyondHorizon, change };
  });
}

/** La comparaison s'affiche une seule fois : plan actif, au moins un objectif en cours, pas encore vue. */
export function showMigration(seenAt: string | null | undefined, hasActivePlan: boolean, goalCount: number) {
  return !seenAt && hasActivePlan && goalCount > 0;
}
