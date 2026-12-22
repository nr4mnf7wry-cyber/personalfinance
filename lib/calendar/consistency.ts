// Invariant serveur : total mensuel d'une catégorie = part sans date + somme des sous-lignes datées.
export const keyOf = (l: { group: string; category: string; subCategory?: string | null }) => `${l.group}|${l.category}|${l.subCategory ?? ""}`;
export function dayTotalsFor(days: { group: string; category: string; subCategory?: string | null; amount: number }[]) {
  const m = new Map<string, number>();
  for (const d of days) m.set(keyOf(d), Math.round(((m.get(keyOf(d)) ?? 0) + d.amount) * 100) / 100);
  return m;
}
/** Nouveau total d'une ligne mensuelle ; `undated` null (saisie mensuelle classique) = tout le montant existant reste « sans date ». */
export function monthTotal(existing: { amount: number; undated: number | null } | null, datedSum: number, hadDatedBefore: boolean) {
  const undated = existing ? (existing.undated ?? (hadDatedBefore ? 0 : existing.amount)) : 0;
  return { undated: Math.round(undated * 100) / 100, amount: Math.round((undated + datedSum) * 100) / 100 };
}
