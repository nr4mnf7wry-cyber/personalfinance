// Plan pluriannuel — résultat des objectifs à partir de l'allocation du plan (pur, testé : tests/fplan/allocation.test.ts).
//  Remplace le calcul à intérêts composés des objectifs : les versements VIENNENT du plan (allocate), la croissance des
//  objectifs d'investissement vient des Hypothèses partagées (rendement pondéré lib/plan/assumptions.blendedReturn).
//  Par objectif : financé par année, valeur en fin d'année, année d'atteinte (au-delà de l'horizon : au rythme de la dernière
//  année du plan, signalé), probabilité (Monte Carlo lib/finance/montecarlo, objectifs d'investissement seulement), statut :
//   on_track = cible atteinte à l'échéance (et probabilité ≥ 50 % si elle est calculée) ;
//   at_risk = écart couvrable en réorientant les investissements (seau résiduel) jusqu'à l'échéance ;
//   not_feasible = écart supérieur ; unknown = cible, échéance ou montant actuel inconnus.
//  Projet dépensé dans la 1re année du plan (aucune année pour épargner) : couvert si la capacité de cette année est ≥ 0.
//  Options si écart : +x €/mois dès la 1re année, reporter à l'année d'atteinte, réduire « Plaisir » de x %.
import { runMonteCarlo, type AssetKey, type Assumption } from "@/lib/finance/montecarlo";
import { lastFundYear, type AllocationResult, type AllocGoalInput } from "@/lib/fplan/allocate";
import { flag, newExplain, step } from "@/lib/fplan/explain";
import type { Explain, Pillar } from "@/lib/fplan/types";
import { valueAfter } from "@/lib/goals/plan";
import { r2 } from "@/lib/num";

export type GoalOption = { kind: "increase"; perMonth: number; year: number } | { kind: "delay"; year: number } | { kind: "cut_pillar"; pillar: Pillar; pct: number };
export type GoalOutcome = {
  id: string; fundedByYear: Record<number, number>; valueByYear: Record<number, number | null>; completionYear: number | null; completionBeyondHorizon: boolean;
  probability: number | null; status: "on_track" | "at_risk" | "not_feasible" | "unknown"; gap: number | null; options: GoalOption[]; explain: Explain;
};
export type OutcomeCtx = {
  assumptions: { assets: Record<AssetKey, Assumption>; inflationPct: number }; portfolio?: Record<AssetKey, number> | null;
  pillarTotals?: Record<number, Partial<Record<Pillar, number>>>; monteCarlo?: { runs: number; seed: number } | null;
  /** cache facultatif des probabilités (clé = entrées de la simulation) */
  mcCache?: Map<string, number | null>;
};
const MAX_EXTRA_YEARS = 50;
const monthlyRate = (pct: number | null | undefined) => (pct ? Math.pow(1 + pct / 100, 1 / 12) - 1 : 0);

function probability(g: AllocGoalInput, funded: Record<number, number>, first: number, last: number, ctx: OutcomeCtx, ex: Explain): number | null {
  if (g.type !== "wealth" || !ctx.monteCarlo || g.target == null || g.current == null) return null;
  if (!ctx.portfolio) { flag(ex, "portfolio_unknown"); return null; }
  const n = last - first + 1; if (n < 1) return null;
  const d = (t: number) => Math.pow(1 + ctx.assumptions.inflationPct / 100, t);
  // montants nominaux du plan → euros d'aujourd'hui (le moteur réapplique l'inflation)
  const events = Object.entries(funded).filter(([y]) => +y <= last).map(([y, a]) => ({ yearOffset: +y - first + 0.5, amount: a / d(+y - first + 0.5), label: `Plan ${y}` }));
  const input = { startValue: g.current, monthlySavings: 0, savingsGrowthPct: 0, years: n, allocation: ctx.portfolio, assumptions: ctx.assumptions.assets, inflationPct: ctx.assumptions.inflationPct,
    annualCostPct: 0, events, goals: [{ name: g.name, target: g.target / d(n), yearOffset: n }], runs: ctx.monteCarlo.runs, seed: ctx.monteCarlo.seed };
  const key = JSON.stringify(input);
  if (ctx.mcCache?.has(key)) return ctx.mcCache.get(key)!;
  let p: number | null = null;
  try { p = r2(runMonteCarlo(input).goals[0].probability); } catch { flag(ex, "monte_carlo_failed"); }
  ctx.mcCache?.set(key, p);
  if (ctx.mcCache && ctx.mcCache.size > 200) ctx.mcCache.delete(ctx.mcCache.keys().next().value as string);
  return p;
}

export function goalOutcomes(goals: AllocGoalInput[], alloc: AllocationResult, ctx: OutcomeCtx): GoalOutcome[] {
  const years = alloc.years.map((y) => y.year); const first = years[0]; const lastPlan = years[years.length - 1];
  return goals.map((g) => {
    const ex = newExplain(); const funded = alloc.fundedByGoal[g.id] ?? {};
    const i = g.type === "wealth" ? monthlyRate(g.annualReturnPct) : 0;
    if (g.type === "wealth" && g.annualReturnPct == null) flag(ex, "return_unknown");
    const base: GoalOutcome = { id: g.id, fundedByYear: funded, valueByYear: {}, completionYear: null, completionBeyondHorizon: false, probability: null, status: "unknown", gap: null, options: [], explain: ex };
    if (g.target == null || g.targetYear == null || g.current == null || first == null) {
      flag(ex, "goal_unknown");
      if (g.target == null) flag(ex, "goal_target_missing"); if (g.targetYear == null) flag(ex, "goal_date_missing"); if (g.current == null) flag(ex, "goal_current_missing");
      return base;
    }
    const last = lastFundYear(g)!;
    step(ex, "Montant actuel", g.current); step(ex, "Cible", g.target);
    // Projet dépensé la 1re année : couvert par la capacité de l'année
    if (last < first) {
      const cap = alloc.years.find((y) => y.year === g.spendYear)?.capacity ?? null;
      base.gap = cap == null ? null : r2(Math.max(0, -cap));
      base.status = cap == null ? "unknown" : cap >= 0 ? "on_track" : "at_risk";
      base.completionYear = cap != null && cap >= 0 ? g.spendYear ?? null : null;
      step(ex, `Capacité d'épargne ${g.spendYear}`, cap);
      return base;
    }
    // valeur en fin d'année (versements mensuels de l'année)
    let v = g.current; let lastFunding = 0;
    for (const y of years) {
      const a = funded[y] ?? 0; if (y <= last) lastFunding = a;
      v = valueAfter(v, a / 12, 12, i); base.valueByYear[y] = r2(v);
      if (base.completionYear == null && v >= g.target - 0.5) base.completionYear = y;
    }
    if (g.current >= g.target - 0.5) base.completionYear = first;
    // au-delà de l'horizon : rythme de la dernière année financée
    let vt = v; let y = lastPlan;
    while ((base.completionYear == null || y < last) && y < lastPlan + MAX_EXTRA_YEARS && (lastFunding > 0 || i > 0)) {
      y++; vt = valueAfter(vt, lastFunding / 12, 12, i);
      if (base.completionYear == null && vt >= g.target - 0.5) { base.completionYear = y; base.completionBeyondHorizon = true; }
      if (y === last) v = vt;
    }
    const atTarget = last <= lastPlan ? base.valueByYear[last] ?? g.current : v;
    base.gap = r2(Math.max(0, g.target - (atTarget ?? 0)));
    step(ex, `Valeur prévue fin ${last}`, r2(atTarget ?? 0)); step(ex, "Écart", base.gap);
    base.probability = probability(g, funded, first, Math.min(last, lastPlan), ctx, ex);
    const slack = r2(alloc.years.filter((x) => x.year <= last).reduce((s, x) => s + (x.investments ?? 0), 0));
    base.status = base.gap <= 0.5 ? (base.probability != null && base.probability < 0.5 ? "at_risk" : "on_track") : base.gap <= slack ? "at_risk" : "not_feasible";
    if (base.gap > 0.5) {
      const n = (last - first + 1) * 12;
      const perMonth = Math.ceil(i === 0 ? base.gap / n : (base.gap * i) / (Math.pow(1 + i, n) - 1));
      base.options.push({ kind: "increase", perMonth, year: first });
      if (base.completionYear != null && base.completionYear > last) base.options.push({ kind: "delay", year: base.completionYear });
      const plaisir = years.filter((x) => x <= last).reduce((s, x) => s + (ctx.pillarTotals?.[x]?.plaisir ?? 0), 0);
      if (plaisir > 0) { const pct = Math.ceil((base.gap / plaisir) * 1000) / 10; if (pct <= 100) base.options.push({ kind: "cut_pillar", pillar: "plaisir", pct }); }
    }
    return base;
  });
}
