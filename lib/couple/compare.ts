// Avant / après la mise en commun (pur, testé : tests/couple-date.test.ts) : moyennes par mois des 12 mois précédents et des
// mois complets depuis. Un mois sans saisie ne compte pas dans la moyenne ; épargne : seulement les mois aux soldes connus.
import { prevYm, ymKey } from "@/lib/couple/period";

type Month = { year: number; month: number; revenus: number; fixes: number; variables: number; epargne: number | null };
export type Side = { first: string; last: string; months: number; revenus: number; fixes: number; variables: number; savings: number | null; savingsMonths: number; rate: number | null };
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function sideOf(months: Month[]): Side | null {
  const used = months.filter((m) => m.revenus !== 0 || m.fixes !== 0 || m.variables !== 0).sort((a, b) => a.year * 12 + a.month - b.year * 12 - b.month); if (!used.length) return null;
  const known = used.filter((m) => m.epargne != null), income = known.reduce((a, m) => a + m.revenus, 0);
  return { first: ymKey(used[0]), last: ymKey(used[used.length - 1]), months: used.length, revenus: avg(used.map((m) => m.revenus)), fixes: avg(used.map((m) => m.fixes)), variables: avg(used.map((m) => m.variables)),
    savings: known.length ? avg(known.map((m) => m.epargne!)) : null, savingsMonths: known.length, rate: known.length && income > 0 ? known.reduce((a, m) => a + m.epargne!, 0) / income : null };
}
/** `current` : mois en cours, pas encore complet. `complete` : à deux, un mois d'avant ne compte que si les deux l'ont saisi. */
export function beforeAfter(all: Month[], from: string, current: string, span = 12, complete: (ym: string) => boolean = () => true): { before: Side | null; after: Side | null; shown: Month[] } {
  let start = from; for (let i = 0; i < span; i++) start = prevYm(start);
  const inside = all.filter((m) => ymKey(m) >= start && ymKey(m) < current && (ymKey(m) >= from || complete(ymKey(m)))).sort((a, b) => a.year * 12 + a.month - b.year * 12 - b.month);
  const after = inside.filter((m) => ymKey(m) >= from).slice(-span);
  return { before: sideOf(inside.filter((m) => ymKey(m) < from)), after: sideOf(after), shown: inside };
}
