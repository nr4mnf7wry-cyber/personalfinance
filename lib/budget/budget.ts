// Détection des charges récurrentes (et médiane utilisée par cette détection).
// Fonctions pures (aucun accès réseau/DB) pour pouvoir les vérifier facilement.
import { Entry } from "@/lib/finance/aggregate";

const idx = (y: number, m: number) => y * 12 + (m - 1);

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export type RecurringItem = {
  name: string;
  group: string;
  presence: boolean[];        // 12 mois de la fenêtre, du plus ancien au plus récent
  lastIndex: { year: number; month: number };   // dernier mois avec ce montant
  previousAmount: number | null;                // montant du mois précédant le dernier (null si absent)
  nextExpected: { year: number; month: number }; // mois suivant le dernier vu (rythme mensuel)
  typical: number;     // médiane
  lastAmount: number;
  monthsSeen: number;
  span: number;        // mois couverts par la fenêtre analysée
  variation: number;   // écart-type / moyenne
  changePct: number;   // dernier montant vs médiane, en %
  annual: number;      // médiane × 12
};

// Détecte les dépenses qui reviennent chaque mois à un montant stable.
// NB : l'app n'a pas de transactions bancaires, la détection se fait donc sur les
// lignes mensuelles de la saisie (catégorie × mois).
export function detectRecurring(entries: Entry[], asOfYear: number, asOfMonth: number, windowMonths = 12): RecurringItem[] {
  const end = idx(asOfYear, asOfMonth);
  const start = end - windowMonths + 1;
  const byCat = new Map<string, Map<number, number>>();
  for (const e of entries) {
    if (e.group !== "fixes" && e.group !== "variables") continue;
    const i = idx(e.year, e.month);
    if (i < start || i > end || e.amount <= 0) continue;
    const key = `${e.group}::${e.category}`;
    const m = byCat.get(key) ?? new Map<number, number>();
    m.set(i, (m.get(i) ?? 0) + e.amount);
    byCat.set(key, m);
  }
  const out: RecurringItem[] = [];
  byCat.forEach((months, key) => {
    const idxs = Array.from(months.keys()).sort((a, b) => a - b);
    if (idxs.length < 3) return;
    const first = idxs[0], last = idxs[idxs.length - 1];
    if (end - last > 2) return; // plus de trace récente -> plus récurrente
    const span = end - first + 1;
    if (idxs.length / span < 0.7) return; // trop de trous
    const vals = idxs.map((i) => months.get(i)!);
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length);
    const variation = mean > 0 ? sd / mean : 0;
    const isFixed = key.startsWith("fixes::");
    // fixes : 3 mois et ≤ 15 % d'écart ; variables : bien plus strict (6 mois, ≤ 8 %),
    // sinon des courses ou sorties "à peu près stables" seraient prises pour des abonnements
    if (!isFixed && idxs.length < 6) return;
    if (variation > (isFixed ? 0.15 : 0.08)) return;
    const med = median(vals);
    const lastAmount = months.get(last)!;
    const [group, name] = key.split("::");
    const ym = (i: number) => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });
    out.push({
      name, group,
      presence: Array.from({ length: windowMonths }, (_, k) => months.has(start + k)),
      lastIndex: ym(last), previousAmount: months.get(last - 1) ?? null, nextExpected: ym(last + 1),
      typical: med, lastAmount, monthsSeen: idxs.length, span, variation,
      changePct: med > 0 ? ((lastAmount - med) / med) * 100 : 0,
      annual: med * 12,
    });
  });
  return out.sort((a, b) => b.annual - a.annual);
}
