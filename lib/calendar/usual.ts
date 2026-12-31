// Montants habituels d'un mois (pur, testé : tests/usual.test.ts) : ce qui revient chaque mois et n'est pas encore saisi.
// Une estimation, toujours affichée comme telle (« estimés », « ≈ »), remplacée dès qu'un montant est saisi ou confirmé.
//  • Mois regardés : les 3 derniers mois terminés où le groupe (revenus, charges fixes) a des montants, 6 mois en arrière au plus
//    (à partir d'aujourd'hui pour un mois à venir).
//    Aucun mois terminé (compte neuf) : le mois en cours sert d'exemple pour le suivant.
//  • Une catégorie revient si elle est présente dans plus de la moitié de ces mois : une prime ou un 13e mois isolé n'en fait pas partie.
//  • Montant : la valeur du milieu parmi celles reçues ou payées (la plus basse des deux pour 2 mois) — un montant qui a vraiment
//    existé, jamais une moyenne gonflée par un mois exceptionnel.
//  • Rien d'exploitable → aucune ligne (inconnu), jamais 0.
import { monthIndex } from "@/lib/month";
import { r2 } from "@/lib/num";

export type UsualLine = { group: "revenus" | "fixes"; category: string; amount: number };
type Row = { year: number; month: number; group: string; category: string; amount: number };
export const USUAL_MONTHS = 3, USUAL_WINDOW = 6;

export function usualLines(entries: Row[], target: { year: number; month: number }, today: { year: number; month: number }, skip: (group: string, category: string) => boolean = () => false): UsualLine[] {
  // Mois lointain (ex. juin vu depuis décembre) : les derniers mois connus servent, pas les 6 qui le précèdent, encore vides
  const now = monthIndex(today.year, today.month), T = Math.min(monthIndex(target.year, target.month), now + 1); const out: UsualLine[] = [];
  for (const group of ["revenus", "fixes"] as const) {
    const byMonth = new Map<number, Map<string, number>>();
    for (const e of entries) {
      const i = monthIndex(e.year, e.month);
      if (e.group !== group || !(e.amount > 0) || i >= T || i < T - USUAL_WINDOW || i > now) continue;
      const m = byMonth.get(i) ?? new Map<string, number>(); m.set(e.category, (m.get(e.category) ?? 0) + e.amount); byMonth.set(i, m);
    }
    const all = Array.from(byMonth.keys()).sort((a, b) => b - a); const past = all.filter((i) => i < now);
    const months = (past.length ? past : all).slice(0, USUAL_MONTHS).map((i) => byMonth.get(i)!);
    for (const category of Array.from(new Set(months.flatMap((m) => Array.from(m.keys()))))) {
      const v = months.map((m) => m.get(category)).filter((x): x is number => x != null).sort((a, b) => a - b);
      if (v.length > months.length / 2 && !skip(group, category)) out.push({ group, category, amount: r2(v[Math.floor((v.length - 1) / 2)]) });
    }
  }
  return out;
}
