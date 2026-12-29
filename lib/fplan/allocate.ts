// Plan pluriannuel — capacité d'épargne et allocation par année (pur, testé : tests/fplan/allocation.test.ts).
//  Capacité d'épargne = Revenus nets − Charges fixes − Charges variables − Projets ; % des revenus nets. Groupe inconnu → null.
//  Allocation d'une capacité positive, dans l'ordre des réglages (seaux à montant visé), puis « Investissements » = le reste :
//   • reserve     : jusqu'à la réserve cible = mois de réserve (réglages) × charges fixes mensuelles du plan de l'année,
//                   moins la réserve déjà constituée (suivie d'année en année ; une capacité négative la fait baisser).
//   • pension     : montant des réglages, sinon montant fiscalement optimal (Fiscalité) ; inconnu → rien, signalé.
//   • goals       : objectifs par priorité ; besoin de l'année = versement requis pour atteindre la cible à l'échéance
//                   (lib/goals/plan.requiredMonthly × 12 ; rendement des Hypothèses pour les objectifs d'investissement).
//                   Projet dont la dépense est une ligne du plan (année T) : financé jusqu'à T − 1.
//   • prepayment  : remboursement anticipé annuel des réglages (facultatif), plafonné au capital restant des dettes.
//   • investments : tout le reste (seau résiduel, quelle que soit sa place dans l'ordre).
//  Somme des seaux = capacité (au centime) quand elle est positive. Capacité négative : aucune allocation, avertissement.
import { flag, newExplain, step } from "@/lib/fplan/explain";
import type { AllocationBucket, Explain, PlanSettings } from "@/lib/fplan/types";
import { requiredMonthly, valueAfter, type GoalType } from "@/lib/goals/plan";
import { r2 } from "@/lib/num";

export type YearTotals = { year: number; revenus: number | null; fixes: number | null; variables: number | null; projets: number | null; missing?: string[] };
export type Capacity = { year: number; capacity: number | null; pctOfIncome: number | null; incomplete: boolean; explain: Explain };

export function savingsCapacity(yearTotals: YearTotals[]): Capacity[] {
  return yearTotals.map((t) => {
    const ex = newExplain();
    step(ex, "Revenus nets", t.revenus); step(ex, "− Charges fixes", t.fixes); step(ex, "− Charges variables", t.variables); step(ex, "− Projets", t.projets);
    const parts = [t.revenus, t.fixes, t.variables, t.projets];
    const capacity = parts.some((p) => p == null) ? null : r2(t.revenus! - t.fixes! - t.variables! - t.projets!);
    if (capacity == null) flag(ex, "no_data");
    const incomplete = !!t.missing?.length;
    if (incomplete) flag(ex, "incomplete");
    step(ex, `Capacité d'épargne ${t.year}`, capacity);
    return { year: t.year, capacity, pctOfIncome: capacity != null && t.revenus != null && t.revenus > 0 ? r2((capacity / t.revenus) * 100) : null, incomplete, explain: ex };
  });
}

export type AllocGoalInput = { id: string; name: string; priority: number; type: GoalType; target: number | null; current: number | null; targetYear: number | null;
  spendYear?: number | null; annualReturnPct?: number | null };
export type AllocationCtx = {
  fixedMonthly: number | null | Record<number, number | null>; reserveNow: number | null;
  pensionTaxEfficient: number | null | Record<number, number | null>; goals: AllocGoalInput[]; debts: { id: string; remaining: number | null }[];
};
export type YearAllocation = {
  year: number; capacity: number | null; reserve: number | null; pension: number | null; goals: { id: string; need: number | null; amount: number }[]; goalsTotal: number | null;
  prepayment: number | null; investments: number | null; reserveTarget: number | null; reserveLevel: number | null; flags: string[]; explain: Explain;
};
export type AllocationResult = { years: YearAllocation[]; fundedByGoal: Record<string, Record<number, number>> };

const perYear = (v: number | null | Record<number, number | null>, y: number) => (v == null || typeof v === "number" ? v : v[y] ?? null);
const monthlyRate = (pct: number | null | undefined) => (pct ? Math.pow(1 + pct / 100, 1 / 12) - 1 : 0);
/** Dernière année de financement d'un objectif (projet dépensé l'année T dans le plan : T − 1). */
export const lastFundYear = (g: AllocGoalInput) => (g.spendYear != null ? g.spendYear - 1 : g.targetYear);

export function allocate(capacities: { year: number; capacity: number | null }[], rules: PlanSettings["allocation"], ctx: AllocationCtx): AllocationResult {
  const fundedByGoal: Record<string, Record<number, number>> = {};
  const value = new Map(ctx.goals.map((g) => [g.id, g.current]));
  let reserveLevel = ctx.reserveNow;
  let debtLeft: number | null = ctx.debts.length ? ctx.debts.reduce((a, d) => (a == null || d.remaining == null ? null : a + d.remaining), 0 as number | null) : 0;
  const goals = [...ctx.goals].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const order = rules.order.filter((b, i, xs) => b !== "investments" && xs.indexOf(b) === i);
  const years: YearAllocation[] = [];
  for (const c of [...capacities].sort((a, b) => a.year - b.year)) {
    const Y = c.year; const ex = newExplain(); const flags = ex.flags;
    const fm = perYear(ctx.fixedMonthly, Y);
    const reserveTarget = rules.reserveMonths != null && fm != null ? r2(rules.reserveMonths * fm) : null;
    const out: YearAllocation = { year: Y, capacity: c.capacity, reserve: null, pension: null, goals: [], goalsTotal: null, prepayment: null, investments: null, reserveTarget, reserveLevel: null, flags, explain: ex };
    step(ex, `Capacité d'épargne ${Y}`, c.capacity);
    // valeur des objectifs en début d'année (croissance pendant l'année ci-dessous)
    const grow = (g: AllocGoalInput, added: number) => { const v = value.get(g.id); if (v != null) value.set(g.id, valueAfter(v, added / 12, 12, g.type === "wealth" ? monthlyRate(g.annualReturnPct) : 0)); };
    if (c.capacity == null) {
      flags.push("capacity_unknown");
      for (const g of goals) grow(g, 0);
      out.reserveLevel = reserveLevel; years.push(out); continue;
    }
    if (c.capacity < 0) {
      flags.push("negative_capacity");
      out.reserve = 0; out.pension = 0; out.goalsTotal = 0; out.prepayment = 0; out.investments = 0;
      out.goals = goals.map((g) => ({ id: g.id, need: null, amount: 0 }));
      for (const g of goals) grow(g, 0);
      if (reserveLevel != null) { reserveLevel = r2(reserveLevel + c.capacity); step(ex, "Réserve entamée", reserveLevel); }
      out.reserveLevel = reserveLevel; years.push(out); continue;
    }
    let left = c.capacity;
    const take = (want: number) => { const a = r2(Math.max(0, Math.min(want, left))); left = r2(left - a); return a; };
    for (const b of order as Exclude<AllocationBucket, "investments">[]) {
      if (b === "reserve") {
        if (reserveTarget == null || reserveLevel == null) { flags.push(reserveTarget == null ? "reserve_target_unknown" : "reserve_unknown"); out.reserve = 0; continue; }
        out.reserve = take(reserveTarget - reserveLevel); reserveLevel = r2(reserveLevel + out.reserve);
        step(ex, `Réserve (cible ${reserveTarget})`, out.reserve);
      } else if (b === "pension") {
        const want = rules.pensionAmount ?? perYear(ctx.pensionTaxEfficient, Y);
        if (want == null) { flags.push("pension_unknown"); out.pension = 0; continue; }
        out.pension = take(want); step(ex, "Épargne-pension", out.pension);
      } else if (b === "goals") {
        let tot = 0;
        for (const g of goals) {
          const last = lastFundYear(g); const v = value.get(g.id) ?? null;
          let need: number | null = null;
          if (g.target == null || g.targetYear == null || v == null) { flags.push(`goal_unknown:${g.id}`); }
          else if (last == null || Y > last) need = 0;
          else need = r2((requiredMonthly(g.target, v, (last - Y + 1) * 12, g.type === "wealth" ? monthlyRate(g.annualReturnPct) : 0) ?? 0) * 12);
          const amount = need == null ? 0 : take(need);
          out.goals.push({ id: g.id, need, amount }); tot += amount;
          if (amount) (fundedByGoal[g.id] ??= {})[Y] = amount;
        }
        out.goalsTotal = r2(tot); step(ex, "Objectifs (par priorité)", out.goalsTotal);
      } else if (b === "prepayment") {
        if (rules.prepayment == null) { out.prepayment = 0; continue; }
        if (debtLeft == null) { flags.push("debt_unknown"); out.prepayment = 0; continue; }
        out.prepayment = take(Math.min(rules.prepayment, debtLeft)); debtLeft = r2(debtLeft - out.prepayment);
        step(ex, "Remboursement anticipé", out.prepayment);
      }
    }
    for (const g of goals) grow(g, fundedByGoal[g.id]?.[Y] ?? 0);
    out.reserve ??= 0; out.pension ??= 0; out.goalsTotal ??= 0; out.prepayment ??= 0;
    if (!order.includes("goals")) out.goals = goals.map((g) => ({ id: g.id, need: null, amount: 0 }));
    out.investments = r2(left); step(ex, "Investissements (le reste)", out.investments);
    out.reserveLevel = reserveLevel;
    years.push(out);
  }
  return { years, fundedByGoal };
}
