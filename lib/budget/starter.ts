// Compte neuf : noms proposés pour la première catégorie de chaque groupe. Rien n'est créé tant qu'on n'en choisit pas une.
import type { Group } from "@/lib/budget/categories";

const NAMES: Record<Exclude<Group, "epargne">, string[]> = {
  revenus: ["Salaire", "Prime", "Allocations familiales", "Loyers reçus"],
  fixes: ["Loyer", "Crédit hypothécaire", "Électricité et gaz", "Eau", "Internet", "Téléphone", "Assurances", "Abonnements"],
  variables: ["Courses", "Restaurants", "Transport", "Santé", "Shopping", "Loisirs", "Vacances", "Cadeaux"],
};
/** Propositions tant que le groupe a peu de catégories (2 revenus, 4 charges) : une liste déjà remplie n'en a plus besoin. */
export function starterNames(group: string, existing: string[]): string[] {
  const names = NAMES[group as keyof typeof NAMES]; if (!names || existing.length >= (group === "revenus" ? 2 : 4)) return [];
  const have = new Set(existing.map((n) => n.trim().toLowerCase())); return names.filter((n) => !have.has(n.toLowerCase()));
}
