// Préremplissage d'un mois à partir des montants enregistrés (mois courant et précédent) : fonction pure.
import type { Category, ProjectLink } from "@/components/budget/input/shared";

/** Montants, tags et projets affichés pour le mois : valeurs propres du mois si déjà saisi, sinon report des dépenses fixes. */
export function prefillMonth(cats: Category[], currentData: any[], prevData: any[]) {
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
      map[c.id] = prev?.amount ?? c.defaultAmount ?? undefined;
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
