// Invariant serveur : total mensuel d'une catégorie = part sans date + somme des sous-lignes datées.
/** Nouveau total d'une ligne mensuelle ; `undated` null (saisie mensuelle classique) = tout le montant existant reste « sans date ». */
export function monthTotal(existing: { amount: number; undated: number | null } | null, datedSum: number, hadDatedBefore: boolean) {
  const undated = existing ? (existing.undated ?? (hadDatedBefore ? 0 : existing.amount)) : 0;
  return { undated: Math.round(undated * 100) / 100, amount: Math.round((undated + datedSum) * 100) / 100 };
}
/** Part sans date qui reste quand un montant de la même catégorie, déjà compris dedans, reçoit une date. */
export const absorbed = (undated: number, paid: number) => Math.max(0, Math.round((undated - paid) * 100) / 100);

type Line = { year: number; month: number; group: string; category: string; undated?: number | null };
type Day = { year: number; month: number; group: string; category: string; amount: number; fixedCostId?: string | null };
export type Double = { year: number; month: number; category: string; amount: number };
/** Charges fixes comptées deux fois : le même montant est dans la part sans date et dans les paiements datés de la catégorie. */
export function doubledFixedCosts(lines: Line[], days: Day[]): Double[] {
  const key = (r: { year: number; month: number; category: string }) => `${r.year}|${r.month}|${r.category}`; const paid = new Map<string, number>();
  for (const d of days) if (d.group === "fixes" && d.fixedCostId) paid.set(key(d), (paid.get(key(d)) ?? 0) + d.amount);
  return lines.filter((l) => l.group === "fixes" && (l.undated ?? 0) > 0.004 && Math.abs((paid.get(key(l)) ?? NaN) - l.undated!) < 0.005)
    .map((l) => ({ year: l.year, month: l.month, category: l.category, amount: Math.round(l.undated! * 100) / 100 })).sort((a, b) => b.year * 12 + b.month - a.year * 12 - a.month || a.category.localeCompare(b.category, "fr"));
}
