// Objectifs — fonctions communes (pur, testé : tests/fluxGoals.test.ts). Le calcul du financement, de l'année d'atteinte,
// de la probabilité et du statut d'un objectif vient du plan pluriannuel (lib/fplan/allocate + goalOutcomes, rendement des
// Hypothèses partagées) : aucun calcul d'objectif propre ici. Ancien calcul à intérêts composés archivé : lib/goals/legacy/.
//  • valueAfter / requiredMonthly : valeur après n versements mensuels au taux i, et versement requis (moteur du plan).
import { r2 } from "@/lib/num";
// Toute donnée manquante (cible, actuel, date) rend la grandeur concernée inconnue : jamais de zéro par défaut.
export type GoalType = "project" | "reserve" | "wealth" | "debt";

/** Objectif tel que les modules le lisent : cible et montant actuel résolus (lib/goals/current), date cible. */
export type GoalInput = {
  id: string; name: string; type: GoalType; priority: number;
  target: number | null; current: number | null; targetDate: Date | null;
  contributions?: { year: number; month: number; amount: number }[];
};

export function valueAfter(current: number, monthly: number, n: number, i: number) {
  if (i === 0) return current + monthly * n;
  const g = Math.pow(1 + i, n); return current * g + monthly * (g - 1) / i;
}
export function requiredMonthly(target: number, current: number, n: number, i: number) {
  if (n <= 0) return null;
  if (i === 0) return Math.max(0, (target - current) / n);
  const g = Math.pow(1 + i, n); return Math.max(0, (target - current * g) * i / (g - 1));
}
/** Part de la cible déjà atteinte (0–1) ; inconnue si cible ou montant actuel inconnus. */
export function progressOf(target: number | null, current: number | null) {
  return target != null && current != null && target > 0 ? Math.min(1, Math.max(0, current / target)) : null;
}

/** Cible calculée d'une réserve = N mois de charges fixes moyennes. La cible d'une dette (montant emprunté) est
 *  résolue dans lib/goals/current.ts (resolveGoal). */
export function calculatedTarget(type: GoalType, opts: { reserveMonths?: number | null; avgFixed?: number | null }) {
  if (type === "reserve") return opts.reserveMonths != null && opts.avgFixed != null ? r2(opts.reserveMonths * opts.avgFixed) : null;
  return null;
}

/** Suivi d'un projet : mis de côté vs cible, dépensé vs budget par ligne. */
export function projectTracking(p: { target: number | null; contributions: { amount: number }[]; lines: { id: string; name: string; budget: number | null }[];
  spending: { amount: number; lineId?: string | null }[] }) {
  const setAside = r2(p.contributions.reduce((a, c) => a + c.amount, 0));
  const spent = r2(p.spending.reduce((a, s) => a + s.amount, 0));
  const lines = p.lines.map((l) => { const s = r2(p.spending.filter((x) => x.lineId === l.id).reduce((a, x) => a + x.amount, 0)); return { ...l, spent: s, left: l.budget != null ? r2(l.budget - s) : null }; });
  const unassigned = r2(p.spending.filter((x) => !x.lineId || !p.lines.some((l) => l.id === x.lineId)).reduce((a, x) => a + x.amount, 0));
  const budgetTotal = p.lines.some((l) => l.budget != null) ? r2(p.lines.reduce((a, l) => a + (l.budget ?? 0), 0)) : null;
  return { setAside, spent, available: r2(setAside - spent), remainingToSave: p.target != null ? r2(Math.max(0, p.target - setAside)) : null, lines, unassigned, budgetTotal,
    overBudget: budgetTotal != null && spent > budgetTotal };
}
