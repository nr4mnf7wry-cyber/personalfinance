// Compte à deux : depuis quel mois l'historique est celui des deux. Avant, un mois ne contient que les dépenses d'une
// personne : additionner n'a pas de sens pour une moyenne ou une comparaison d'une année à l'autre (plan).
import { ymKey } from "@/lib/couple/period";

export type EntryLike = { year: number; month: number; group: string; category: string; amount: number; pastShare?: unknown };
/** Premier mois (AAAA-MM) où chacun a au moins une saisie ; null si l'historique est complet dès le départ ou si le compte n'est pas à deux. */
export function bothSince(entries: EntryLike[], categories: { group: string; name: string; ownerId?: string | null }[], members: string[], from: string | null): string | null {
  if (!from || members.length < 2) return null;
  const owner = new Map(categories.filter((c) => c.group === "revenus").map((c) => [c.name, c.ownerId ?? null]));
  const first = new Map<string, string>(); let start = from;
  for (const e of entries) {
    const ym = ymKey(e); if (ym >= from || !e.amount) continue; if (ym < start) start = ym;
    const share = e.pastShare as Record<string, number> | null | undefined; const o = owner.get(e.category);
    const who = e.group === "revenus" ? (o ? [o] : members) : share ? members.filter((m) => (share[m] ?? 0) > 0) : members;
    for (const m of who) if (ym < (first.get(m) ?? from)) first.set(m, ym);
  }
  const since = members.map((m) => first.get(m) ?? from).reduce((a, b) => (a > b ? a : b));
  return since > start ? since : null;
}
