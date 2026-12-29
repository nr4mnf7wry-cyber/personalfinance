// Plan pluriannuel — répartition mensuelle d'un montant annuel (pur, testé : tests/fplan/cells.test.ts).
//  Règles : even (12 parts égales) · seasonal (profil réel de l'année de référence) · months (parts égales sur les mois choisis)
//  · schedule (profil de l'échéancier de l'année : charges fixes). Calcul en centimes entiers : la somme des 12 mois est
//  EXACTEMENT le montant annuel ; le reste d'arrondi va au dernier mois concerné. Profil inutilisable → uniforme, signalé.
import { flag, newExplain, step } from "@/lib/fplan/explain";
import type { Explain, PhasingRule, ScheduleItem } from "@/lib/fplan/types";

export type Phasing = { months: number[]; explain: Explain };

function spread(cents: number, weights: number[]): number[] {
  const tot = weights.reduce((a, b) => a + b, 0);
  const lastIdx = weights.reduce((li, w, i) => (w !== 0 ? i : li), 11);
  const out = new Array(12).fill(0); let acc = 0;
  for (let i = 0; i < 12; i++) { if (i === lastIdx || weights[i] === 0) continue; out[i] = Math.round((cents * weights[i]) / tot); acc += out[i]; }
  out[lastIdx] = cents - acc;
  return out.map((c) => c / 100);
}

/** 12 objectifs mensuels dont la somme est exactement `annual` (au centime). annual null → null (jamais 0). */
export function phase(annual: number | null, rule: PhasingRule, lastYearMonths: (number | null)[] = [], schedule: ScheduleItem[] = [], year?: number): Phasing | null {
  if (annual == null) return null;
  const ex = newExplain(); const cents = Math.round(annual * 100);
  const even = () => new Array(12).fill(1);
  let w: number[] = even(); let label = "Répartition uniforme";
  if (rule.kind === "months") {
    const set = new Set(rule.months.filter((m) => m >= 1 && m <= 12));
    if (set.size) { w = w.map((_, i) => (set.has(i + 1) ? 1 : 0)); label = `Mois choisis (${set.size})`; } else flag(ex, "phasing_fallback_even");
  } else if (rule.kind === "seasonal") {
    const xs = Array.from({ length: 12 }, (_, i) => lastYearMonths[i] ?? null);
    const ok = xs.every((x) => x != null && x >= 0) && xs.reduce((a: number, b) => a + (b ?? 0), 0) > 0;
    if (ok) { w = xs as number[]; label = "Profil de l'an passé"; } else flag(ex, "phasing_fallback_even");
  } else if (rule.kind === "schedule") {
    const xs = new Array(12).fill(0);
    for (const s of schedule) if (year == null || s.year === year) xs[s.month - 1] += s.amount;
    if (xs.every((x) => x >= 0) && xs.reduce((a, b) => a + b, 0) > 0) { w = xs; label = "Selon l'échéancier"; } else flag(ex, "phasing_fallback_even");
  }
  const months = spread(cents, w);
  step(ex, label, annual);
  return { months, explain: ex };
}
