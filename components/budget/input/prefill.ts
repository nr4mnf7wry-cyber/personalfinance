// Préremplissage d'un mois à partir des montants enregistrés (mois courant et précédent) : fonction pure.
import type { Category, ProjectLink } from "@/components/budget/input/shared";
import { occurrencesIn, type FixedCost } from "@/lib/calendar/fixedCosts";

/** Charges planifiées d'une catégorie : montant dû le mois précédent et ce mois-ci (null = rien de planifié dans la catégorie). */
export type DueOf = (category: string) => { prev: number; now: number } | null;
export function dueOfMonth(fixedCosts: FixedCost[], prev: { year: number; month: number }, now: { year: number; month: number }): DueOf {
  const planned = new Set(fixedCosts.filter((f) => f.confirmed && !f.archived).map((f) => f.category)); const sum = (c: string, m: typeof now) => occurrencesIn(fixedCosts, m.year, m.month).filter((o) => o.category === c).reduce((a, o) => a + o.amount, 0);
  return (c) => (planned.has(c) ? { prev: sum(c, prev), now: sum(c, now) } : null);
}
/** Une charge planifiée change d'un mois à l'autre (annuelle, trimestrielle, terminée) : seul le reste de la catégorie se reporte.
 *  Un reste de moins de 15 % du dû est l'écart entre prévu et payé (même tolérance que la détection des récurrences), pas une autre charge. */
export function carriedFixed(prev: number | undefined, due: { prev: number; now: number } | null): number | undefined {
  if (!due) return prev;
  if (prev == null) return due.now || undefined;
  if (Math.abs(due.prev - due.now) < 0.005) return prev;
  const rest = Math.max(0, prev - due.prev); return Math.round((due.now + (rest < 0.15 * due.prev ? 0 : rest)) * 100) / 100 || undefined;
}

/** Montants, tags et projets affichés pour le mois : valeurs propres du mois si déjà saisi, sinon report des dépenses fixes. */
export function prefillMonth(cats: Category[], currentData: any[], prevData: any[], dueOf: DueOf = () => null) {
  const map: Record<string, number | undefined> = {};
  const tagMap: Record<string, string[]> = {};
  const projMap: Record<string, ProjectLink | null> = {};
  for (const c of cats) {
    const own = currentData.find((e) => e.category === c.name && e.group === c.group && !e.subCategory);
    if (own) {
      // le mois sélectionné a déjà été saisi -> on affiche SES propres valeurs
      map[c.id] = own.amount;
      tagMap[c.id] = own.tags ?? [];
      projMap[c.id] = own.projectId ? { projectId: own.projectId, lineId: own.projectLineId ?? null } : null;
    } else if (c.group === "fixes") {
      // nouveau mois : seules les dépenses fixes se pré-remplissent (elles ne changent pas).
      // S'il n'y a encore aucun historique (ex: dette tout juste créée), on part du
      // montant par défaut connu (ex: la mensualité) plutôt que de 0.
      const prev = prevData.find((e) => e.category === c.name && e.group === c.group && !e.subCategory);
      map[c.id] = carriedFixed(prev?.amount, dueOf(c.name)) ?? c.defaultAmount ?? undefined;
      tagMap[c.id] = []; // les tags ne se reportent jamais d'un mois à l'autre
    } else {
      // revenus / variables : vierges sur un nouveau mois (pas « 0 € » : rien de saisi)
      map[c.id] = undefined;
      tagMap[c.id] = [];
    }
  }
  return { map, tagMap, projMap };
}

/** Revenus du mois précédent, pour le contrôle mensuel */
export const revenusOf = (prevData: any[]) => prevData.filter((e: any) => e.group === "revenus").reduce((s: number, e: any) => s + e.amount, 0);
