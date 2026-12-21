// Séries mensuelles pour graphiques : les mois manquants deviennent des trous explicites
// (valeurs null), jamais des zéros et jamais « sautés » (ce qui comprimerait l'axe du temps).
export type YM = { year: number; month: number };

export function fillMonthGaps<T extends YM>(points: T[], empty: (y: number, m: number) => T): T[] {
  if (!points.length) return [];
  const sorted = [...points].sort((a, b) => a.year - b.year || a.month - b.month);
  const byKey = new Map(sorted.map((p) => [p.year * 12 + p.month - 1, p]));
  const first = sorted[0].year * 12 + sorted[0].month - 1;
  const last = sorted[sorted.length - 1].year * 12 + sorted[sorted.length - 1].month - 1;
  const out: T[] = [];
  for (let k = first; k <= last; k++) {
    const y = Math.floor(k / 12), m = (k % 12) + 1;
    out.push(byKey.get(k) ?? empty(y, m));
  }
  return out;
}
