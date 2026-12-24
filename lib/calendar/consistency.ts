// Invariant serveur : total mensuel d'une catégorie = part sans date + somme des sous-lignes datées.
/** Nouveau total d'une ligne mensuelle ; `undated` null (saisie mensuelle classique) = tout le montant existant reste « sans date ». */
export function monthTotal(existing: { amount: number; undated: number | null } | null, datedSum: number, hadDatedBefore: boolean) {
  const undated = existing ? (existing.undated ?? (hadDatedBefore ? 0 : existing.amount)) : 0;
  return { undated: Math.round(undated * 100) / 100, amount: Math.round((undated + datedSum) * 100) / 100 };
}
