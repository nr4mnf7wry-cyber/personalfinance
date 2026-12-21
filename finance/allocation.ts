// Répartition du portefeuille et écarts à la cible. Suggestion neutre, jamais un conseil.
export type AllocItem = { key: string; valueEur: number; bucket: string };

export function allocate(items: AllocItem[]) {
  const total = items.reduce((s, i) => s + i.valueEur, 0);
  const map = new Map<string, number>();
  for (const i of items) map.set(i.bucket, (map.get(i.bucket) ?? 0) + i.valueEur);
  return Array.from(map.entries())
    .map(([bucket, value]) => ({ bucket, value, pct: total > 0 ? (value / total) * 100 : 0 }))
    .sort((a, b) => b.value - a.value);
}

/** Écart à la cible (en points de %) et montant qui ramènerait chaque poche à sa cible. */
export function driftFromTarget(actual: { bucket: string; value: number; pct: number }[], targets: Record<string, number>) {
  const total = actual.reduce((s, a) => s + a.value, 0);
  const buckets = new Set([...actual.map((a) => a.bucket), ...Object.keys(targets)]);
  return Array.from(buckets).map((b) => {
    const a = actual.find((x) => x.bucket === b);
    const target = targets[b] ?? 0;
    const pct = a?.pct ?? 0;
    return { bucket: b, pct, target, drift: pct - target, rebalance: (target / 100) * total - (a?.value ?? 0) };
  }).sort((x, y) => Math.abs(y.drift) - Math.abs(x.drift));
}

export function concentrations(items: { key: string; valueEur: number }[], thresholdPct: number) {
  const total = items.reduce((s, i) => s + i.valueEur, 0);
  return items.map((i) => ({ key: i.key, pct: total > 0 ? (i.valueEur / total) * 100 : 0 })).filter((i) => i.pct > thresholdPct).sort((a, b) => b.pct - a.pct);
}
