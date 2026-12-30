// Projection « Selon le plan » (pur, testé : tests/plan-D.test.ts) : patrimoine net = patrimoine actuel (le chiffre de
// la Vue d'ensemble, daté de son dernier solde) + capacité d'épargne de chaque année du plan + effet marché des Hypothèses
// partagées (lib/finance/montecarlo : même moteur que la projection probabiliste et les objectifs d'investissement).
//  • Point de départ : fin du mois du dernier solde (`from` = mois suivant). Les mois du plan à partir de `from` sont ajoutés :
//    année entamée = capacité des mois restants (répartition mensuelle du plan), années suivantes = capacité annuelle,
//    versée en milieu de période. Montants du plan nominaux → euros d'aujourd'hui (le moteur réapplique l'inflation).
//  • Mois avant la 1re année du plan (ex. décembre quand le plan commence en janvier) : non planifiés, rien n'est ajouté (signalé).
//  • Capacité inconnue d'une année : projection arrêtée à l'année précédente (signalé), jamais 0 à la place.
//  • Actifs saisis à la main (maison, voiture…) : hors simulation, chacun suit son évolution annuelle (lib/finance/assets).
//  • Dettes : le moteur simule les ACTIFS (jamais sous 0) ; le capital restant dû à chaque date (tableau d'amortissement)
//    est retiré ensuite (netOfDebts). Le rendement ne s'applique donc jamais à une dette, et le capital remboursé
//    par les mensualités (déjà comptées dans les charges fixes) augmente bien le patrimoine net.
//  • Objectifs : jalons à leur année d'atteinte prévue par le plan (goalOutcomes.completionYear).
import type { AssetKey, Assumption, McInput, McOutput } from "@/lib/finance/montecarlo";
import { r2 } from "@/lib/num";

const KEYS: AssetKey[] = ["equity", "bond", "cash", "real_estate"];
export type PlanProjectionArgs = {
  /** actifs (patrimoine net + dettes restantes) au point de départ */ startValue: number; from: { year: number; month: number };
  capacity: { year: number; capacity: number | null }[];
  /** capacité mensuelle du plan par année (PlanResult.monthly[y].capacity) */ monthly?: Record<number, { capacity: number[] }>;
  allocation: Record<AssetKey, number>; assets: Record<AssetKey, Assumption>; inflationPct: number;
  goals: { id: string; name: string; target: number | null; completionYear: number | null }[];
  /** prolongement après la dernière année du plan : `years` années en tout, `perYear` épargné chaque année ajoutée (montant courant) */
  extend?: { years: number; perYear: number };
  runs: number; seed: number;
};
export type PlanProjection = { input: McInput; startYear: number; from: { year: number; month: number }; added: { year: number; amount: number }[]; milestones: { id: string; name: string; year: number; yearOffset: number }[]; flags: string[] };

/** Libellé du point k de la trajectoire (début du mois `from` de l'année + k) : « Auj. », « fin 2028 » ou « juil. 2028 ». */
export function pointLabel(from: { year: number; month: number }, k: number, monthShort: readonly string[]) {
  return k === 0 ? "Auj." : from.month === 1 ? `fin ${from.year + k - 1}` : `${monthShort[from.month - 1]} ${from.year + k}`;
}

export function planProjectionInput(a: PlanProjectionArgs): PlanProjection | null {
  const flags: string[] = []; const y0 = a.from.year; const m0 = a.from.month; // t = 0 au début du mois `from`
  const caps = [...a.capacity].sort((x, y) => x.year - y.year).filter((c) => c.year >= y0);
  // années entamées avant `from` déjà dans le patrimoine actuel : jamais ajoutées deux fois
  if (!caps.length) return null;
  if (caps[0].year > y0) flags.push("months_before_plan");
  const d = (t: number) => Math.pow(1 + a.inflationPct / 100, t);
  const events: McInput["events"] = []; const added: PlanProjection["added"] = [];
  let lastYear = y0;
  for (const c of caps) {
    if (c.capacity == null) { flags.push(`capacity_unknown:${c.year}`); break; }
    let amount: number; let t: number;
    if (c.year === y0) {
      const ms = a.monthly?.[c.year]?.capacity;
      amount = ms && ms.length === 12 ? ms.slice(m0 - 1).reduce((s, v) => s + v, 0) : (c.capacity * (13 - m0)) / 12;
      t = (13 - m0) / 2 / 12;
    } else { amount = c.capacity; t = c.year - y0 + 0.5 - (m0 - 1) / 12; }
    amount = r2(amount); added.push({ year: c.year, amount }); lastYear = c.year;
    events.push({ yearOffset: t, amount: amount / d(t), label: `Plan ${c.year}` });
  }
  if (!added.length) return null;
  // Au-delà du plan : même calcul, avec l'épargne annuelle choisie (jamais ajoutée si une année du plan est inconnue)
  if (a.extend && !flags.some((f) => f.startsWith("capacity_unknown"))) for (let y = lastYear + 1; y < a.extend.years + added[0].year; y++) {
    const t = y - y0 + 0.5 - (m0 - 1) / 12; added.push({ year: y, amount: r2(a.extend.perYear) }); events.push({ yearOffset: t, amount: a.extend.perYear / d(t), label: String(y) }); lastYear = y;
  }
  // horizon : jusqu'à la fin de la dernière année ajoutée
  const years = Math.max(1, Math.round(lastYear - y0 + 1 - (m0 - 1) / 12));
  const alloc = Object.fromEntries(KEYS.map((k) => [k, a.allocation[k] ?? 0])) as Record<AssetKey, number>;
  const milestones = a.goals.filter((g) => g.completionYear != null && g.completionYear <= lastYear && g.completionYear >= y0)
    .map((g) => ({ id: g.id, name: g.name, year: g.completionYear!, yearOffset: Math.min(years, Math.max(0, Math.round(g.completionYear! - y0 + 1 - (m0 - 1) / 12))) }));
  const input: McInput = { startValue: a.startValue, monthlySavings: 0, savingsGrowthPct: 0, years, allocation: alloc, assumptions: a.assets, inflationPct: a.inflationPct,
    annualCostPct: 0, events, goals: a.goals.filter((g) => g.target != null && g.completionYear != null && milestones.some((m) => m.id === g.id))
      .map((g) => { const m = milestones.find((x) => x.id === g.id)!; return { name: g.name, target: g.target! / d(m.yearOffset), yearOffset: m.yearOffset }; }),
    runs: a.runs, seed: a.seed };
  return { input, startYear: y0, from: a.from, added, milestones, flags };
}

/** Dates des points de la trajectoire : fin du mois précédant `from`, puis chaque année. */
export const pointDate = (from: { year: number; month: number }, k: number) => new Date(from.year + k, from.month - 1, 0, 23, 59, 59);

/** Comptes et placements simulés + actifs saisis à la main (`assets[k]`, chacun selon son évolution) − dettes restantes
 *  (`debts[k]`) à chaque date → patrimoine net. */
export function netOfDebts(out: Pick<McOutput, "nominal" | "deterministic">, debts: number[], assets: number[] = []) {
  const sub = (v: number[]) => v.map((x, k) => r2(x + (assets[k] ?? 0) - (debts[k] ?? 0)));
  return { p10: sub(out.nominal.p10), p50: sub(out.nominal.p50), p90: sub(out.nominal.p90), deterministic: sub(out.deterministic.nominal) };
}

/** Répartition des comptes et placements par classe d'actifs (%) : liquidités, placements (classe de l'instrument).
 *  Les actifs saisis à la main ne sont pas simulés ici : ils suivent leur propre évolution (lib/finance/assets). */
export function netWorthAllocation(s: { liquidBalance: number | null; privateInvestedValue: number; portfolio: { items: { key: string; valueEur: number | null; costEur?: number | null }[] }; instruments: { id: string; assetClass?: string | null }[] }): Record<AssetKey, number> {
  const v: Record<AssetKey, number> = { equity: 0, bond: 0, cash: Math.max(s.liquidBalance ?? 0, 0), real_estate: Math.max(s.privateInvestedValue, 0) };
  for (const it of s.portfolio.items) {
    const val = it.valueEur ?? it.costEur ?? 0;
    const cls = s.instruments.find((i) => i.id === it.key)?.assetClass;
    if (cls === "bond") v.bond += val; else if (cls === "cash") v.cash += val; else if (cls === "real_estate") v.real_estate += val;
    else if (cls === "mixed") { v.equity += val / 2; v.bond += val / 2; } else v.equity += val;
  }
  const total = KEYS.reduce((acc, k) => acc + v[k], 0);
  const alloc = Object.fromEntries(KEYS.map((k) => [k, total > 0 ? Math.round((v[k] / total) * 100) : k === "cash" ? 100 : 0])) as Record<AssetKey, number>;
  const diff = 100 - KEYS.reduce((acc, k) => acc + alloc[k], 0);
  const big = KEYS.reduce((acc, k) => (alloc[k] > alloc[acc] ? k : acc), "cash" as AssetKey); alloc[big] += diff;
  return alloc;
}
