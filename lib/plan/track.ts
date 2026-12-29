// Plan › suivi de l'année en cours : plan enregistré (version active de l'année) face au réel saisi, mois par mois
// (pur, testé : tests/plan-track.test.ts). Aucun calcul financier nouveau : le plan vient de la version (montant annuel et
// 12 objectifs mensuels figés à l'enregistrement), le réel du calcul du plan suivant (réel YTD de l'année en cours).
//  • Plan à date = somme des objectifs mensuels jusqu'au dernier mois complet ; sans objectifs mensuels : montant annuel
//    × mois / 12, signalé (prorata).
//  • Écart = réel à date − plan à date (null si l'un est inconnu ; jamais 0 à la place).
//  • Une ligne du réel absente du plan (nouvelle catégorie) apparaît avec un plan inconnu ; une ligne du plan sans réel aussi.
import type { PlanResult } from "@/lib/fplan/computePlan";
import { isMemo } from "@/lib/fplan/reference";
import type { Group, LineKey } from "@/lib/fplan/types";
import type { SavedLine, VersionFull } from "@/lib/hooks/usePlanData";
import { r2 } from "@/lib/num";

export type TrackRow = {
  key: LineKey; group: Group; label: string; plan: number | null; planToDate: number | null; prorated: boolean;
  actualToDate: number | null; gap: number | null; later: Record<number, number | null>;
};
export type TrackTotals = { plan: number | null; planToDate: number | null; actualToDate: number | null; gap: number | null; later: Record<number, number | null> };
export type Track = { year: number; month: number; laterYears: number[]; rows: TrackRow[]; groups: Record<Group, TrackTotals>; capacity: TrackTotals };

const GROUPS: Group[] = ["revenus", "fixes", "variables", "projets"];
const sumKnown = (v: (number | null)[]) => (v.some((x) => x != null) ? r2(v.reduce<number>((s, x) => s + (x ?? 0), 0)) : null);
const minus = (a: number | null, b: number | null) => (a == null || b == null ? null : r2(a - b));

/** Lignes feuilles d'une version (regroupements et mémos exclus : jamais comptés deux fois). */
function leaves(lines: SavedLine[]): SavedLine[] {
  const parents = new Set(lines.map((l) => l.parent).filter(Boolean));
  return lines.filter((l) => !parents.has(l.key) && !isMemo(l) && !l.key.startsWith("var:pillar:"));
}

export function trackPlan(version: Pick<VersionFull, "baseYear" | "horizon" | "lines">, result: PlanResult | null, alias: Record<LineKey, LineKey> = {}): Track {
  const Y = version.baseYear;
  const M = result && result.baseYear === Y ? result.asOf.month : 0;
  const laterYears = Array.from({ length: Math.max(0, version.horizon - 1) }, (_, i) => Y + 1 + i);
  const rows = new Map<LineKey, TrackRow>();
  for (const l of leaves(version.lines)) {
    const key = alias[l.key] ?? l.key;
    const cell = l.cells.find((c) => c.year === Y);
    const plan = cell?.userValue ?? null;
    const months = cell?.months && cell.months.length === 12 && cell.months.every((m) => m != null) ? (cell.months as number[]) : null;
    const planToDate = plan == null ? null : M === 0 ? 0 : months ? r2(months.slice(0, M).reduce((s, m) => s + m, 0)) : r2((plan * M) / 12);
    const prev = rows.get(key);
    const later = Object.fromEntries(laterYears.map((y) => [y, l.cells.find((c) => c.year === y)?.userValue ?? null]));
    if (prev) { // deux lignes de l'ancienne version fusionnées par nom
      prev.plan = sumKnown([prev.plan, plan]); prev.planToDate = sumKnown([prev.planToDate, planToDate]); prev.prorated ||= !months;
      for (const y of laterYears) prev.later[y] = sumKnown([prev.later[y], later[y]]);
      continue;
    }
    rows.set(key, { key, group: l.group, label: l.label, plan, planToDate, prorated: plan != null && !months && M > 0, actualToDate: null, gap: null, later });
  }
  // Réel à date (réel YTD de l'année en cours, calcul du plan suivant)
  if (result && result.baseYear === Y) {
    for (const r of Object.values(result.lines)) {
      if (r.isAggregate || isMemo(r.line) || r.line.key.startsWith("man:")) continue;
      const row = rows.get(r.line.key);
      if (row) row.actualToDate = r.landing.ytd;
      else if (r.landing.ytd != null && Math.abs(r.landing.ytd) >= 0.005)
        rows.set(r.line.key, { key: r.line.key, group: r.line.group, label: r.line.label, plan: null, planToDate: null, prorated: false, actualToDate: r.landing.ytd, gap: null, later: Object.fromEntries(laterYears.map((y) => [y, null])) });
    }
  }
  for (const row of Array.from(rows.values())) row.gap = minus(row.actualToDate, row.planToDate);
  const list = GROUPS.flatMap((g) => Array.from(rows.values()).filter((r) => r.group === g));
  const total = (rs: TrackRow[]): TrackTotals => ({
    plan: sumKnown(rs.map((r) => r.plan)), planToDate: sumKnown(rs.map((r) => r.planToDate)), actualToDate: sumKnown(rs.map((r) => r.actualToDate)),
    gap: null, later: Object.fromEntries(laterYears.map((y) => [y, sumKnown(rs.map((r) => r.later[y]))])),
  });
  const groups = Object.fromEntries(GROUPS.map((g) => { const t = total(list.filter((r) => r.group === g)); t.gap = minus(t.actualToDate, t.planToDate); return [g, t]; })) as Record<Group, TrackTotals>;
  const cap = (pick: (t: TrackTotals) => number | null) => {
    const v = GROUPS.map((g) => pick(groups[g]));
    return v[0] == null ? null : r2((v[0] ?? 0) - (v[1] ?? 0) - (v[2] ?? 0) - (v[3] ?? 0));
  };
  const capacity: TrackTotals = { plan: cap((t) => t.plan), planToDate: cap((t) => t.planToDate), actualToDate: cap((t) => t.actualToDate), gap: null,
    later: Object.fromEntries(laterYears.map((y) => [y, cap((t) => t.later[y])])) };
  capacity.gap = minus(capacity.actualToDate, capacity.planToDate);
  return { year: Y, month: M, laterYears, rows: list, groups, capacity };
}
