// Types et outils partagés par la saisie du mois (components/budget/InputClient.tsx).
import type { Group } from "@/lib/budget/categories";

export type Category = {
  id: string;
  group: Group;
  name: string;
  expiresAt: string | null;
  isInvestment: boolean;
  isAdjustment: boolean;
  parentGroup: string | null;
  order: number;
  defaultAmount: number | null;
  ownerId?: string | null; // compte à deux : à qui est ce revenu
};

/** Projet lié à une ligne (tag « Projet ») */
export type ProjectLink = { projectId: string; lineId: string | null };
export type GoalOption = { id: string; name: string; type: string; status: string; archived: boolean; lines: { id: string; name: string }[] };

// Épargne n'est plus affichée comme catégorie à saisir manuellement : elle est
// désormais calculée automatiquement (solde fin - solde début, voir plus haut sur la
// page). Le suivi des investissements se fait directement sur /investments.
export const DETAILED_GROUPS: Group[] = ["revenus", "fixes", "variables"];

// Entrée = passer au montant suivant (saisie rapide au clavier)
export function focusNext(e: React.KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const all = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-amount]"));
  const i = all.indexOf(e.currentTarget);
  (all[i + 1] ?? e.currentTarget).focus();
  all[i + 1]?.select();
}
