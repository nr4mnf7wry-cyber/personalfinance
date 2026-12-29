// Capacité d'épargne, allocation (réserve → pension → objectifs → investissements → remboursement anticipé), objectifs.
import { describe, expect, it } from "vitest";
import { allocate, savingsCapacity, type AllocGoalInput } from "@/lib/fplan/allocate";
import { goalOutcomes } from "@/lib/fplan/goalOutcomes";
import { DEFAULT_ASSUMPTIONS } from "@/lib/finance/montecarlo";

const rules = { reserveMonths: 3, order: ["reserve", "pension", "goals", "investments", "prepayment"] as ("reserve" | "pension" | "goals" | "investments" | "prepayment")[], pensionAmount: null, prepayment: 1000 };
const caps = (xs: (number | null)[], from = 2027) => xs.map((capacity, i) => ({ year: from + i, capacity }));
const goal = (o: Partial<AllocGoalInput> & { id: string }): AllocGoalInput => ({ name: o.id, priority: 3, type: "project", target: 6000, current: 0, targetYear: 2029, ...o });
const sumYear = (y: { reserve: number | null; pension: number | null; goalsTotal: number | null; investments: number | null; prepayment: number | null }) =>
  Math.round(((y.reserve ?? 0) + (y.pension ?? 0) + (y.goalsTotal ?? 0) + (y.investments ?? 0) + (y.prepayment ?? 0)) * 100) / 100;

describe("savingsCapacity", () => {
  it("revenus − fixes − variables − projets, % des revenus ; groupe inconnu → null", () => {
    const [a, b] = savingsCapacity([{ year: 2027, revenus: 50000, fixes: 18000, variables: 15000, projets: 2000 }, { year: 2028, revenus: 50000, fixes: null, variables: 1, projets: 0 }]);
    expect(a.capacity).toBe(15000); expect(a.pctOfIncome).toBe(30);
    expect(a.explain.steps.map((s) => s.value)).toEqual([50000, 18000, 15000, 2000, 15000]);
    expect(b.capacity).toBeNull(); expect(b.pctOfIncome).toBeNull();
  });
});

describe("allocate — ordre et rapprochement", () => {
  const ctx = { fixedMonthly: 1500, reserveNow: 2000, pensionTaxEfficient: 1020, debts: [{ id: "car", remaining: 1500 }],
    goals: [goal({ id: "b", priority: 2 }), goal({ id: "a", priority: 1, target: 3000, targetYear: 2027 })] };
  const r = allocate(caps([15000, 10000, 4000]), rules, ctx);
  it("somme des allocations = capacité positive (chaque année)", () => { for (const y of r.years) expect(sumYear(y)).toBe(y.capacity); });
  it("réserve d'abord (3 × 1 500 − 2 000), puis pension (Fiscalité), objectifs par priorité, remboursement, investissements = reste", () => {
    const y = r.years[0];
    expect(y.reserve).toBe(2500); expect(y.reserveTarget).toBe(4500); expect(y.reserveLevel).toBe(4500);
    expect(y.pension).toBe(1020);
    expect(y.goals).toEqual([{ id: "a", need: 3000, amount: 3000 }, { id: "b", need: 2000, amount: 2000 }]);
    expect(y.prepayment).toBe(1000);
    expect(y.investments).toBe(15000 - 2500 - 1020 - 5000 - 1000);
    expect(r.years[1].reserve).toBe(0);
    expect(r.years[1].prepayment).toBe(500); // plafonné au capital restant
    expect(r.years[2].prepayment).toBe(0);
  });
  it("capacité insuffisante : la priorité la plus haute est servie, les suivantes reçoivent le reste", () => {
    const t = allocate(caps([4000]), rules, ctx).years[0];
    expect(t.reserve).toBe(2500); expect(t.pension).toBe(1020);
    expect(t.goals).toEqual([{ id: "a", need: 3000, amount: 480 }, { id: "b", need: 2000, amount: 0 }]);
    expect(t.investments).toBe(0); expect(sumYear(t)).toBe(4000);
  });
  it("capacité négative : aucune allocation, avertissement, réserve entamée", () => {
    const t = allocate(caps([-1200]), rules, ctx).years[0];
    expect([t.reserve, t.pension, t.goalsTotal, t.investments, t.prepayment]).toEqual([0, 0, 0, 0, 0]);
    expect(t.flags).toContain("negative_capacity"); expect(t.reserveLevel).toBe(800);
  });
  it("capacité inconnue : allocation inconnue (null), jamais 0", () => {
    const t = allocate(caps([null]), rules, ctx).years[0];
    expect(t.investments).toBeNull(); expect(t.flags).toContain("capacity_unknown");
  });
  it("hypothèses manquantes signalées (réserve, pension)", () => {
    const t = allocate(caps([5000]), { ...rules, reserveMonths: null }, { ...ctx, pensionTaxEfficient: null }).years[0];
    expect(t.flags).toEqual(expect.arrayContaining(["reserve_target_unknown", "pension_unknown"]));
    expect(sumYear(t)).toBe(5000);
  });
  it("financement par objectif = allocation par année", () => {
    expect(r.fundedByGoal.a).toEqual({ 2027: 3000 });
    expect(r.fundedByGoal.b).toEqual({ 2027: 2000, 2028: 2000, 2029: 2000 });
  });
});

describe("goalOutcomes — cohérents avec l'allocation", () => {
  const assumptions = { assets: DEFAULT_ASSUMPTIONS, inflationPct: 2 };
  const pillarTotals = { 2027: { plaisir: 4000 }, 2028: { plaisir: 4000 }, 2029: { plaisir: 4000 } };
  it("objectif financé à temps → on_track, année d'atteinte = échéance", () => {
    const goals = [goal({ id: "b" })];
    const a = allocate(caps([10000, 10000, 10000]), { ...rules, order: ["goals"] }, { fixedMonthly: 1000, reserveNow: 0, pensionTaxEfficient: null, debts: [], goals });
    const [o] = goalOutcomes(goals, a, { assumptions });
    expect(o.status).toBe("on_track"); expect(o.completionYear).toBe(2029); expect(o.gap).toBe(0);
    expect(o.fundedByYear).toEqual(a.fundedByGoal.b);
    expect(o.valueByYear).toEqual({ 2027: 2000, 2028: 4000, 2029: 6000 });
  });
  it("sous-financé mais couvrable par les investissements → at_risk + options chiffrées", () => {
    const goals = [goal({ id: "b", priority: 2 })];
    // la pension passe avant et ne laisse que 1 500 €/an à l'objectif : écart 1 500 €, investissements nuls…
    const a = allocate(caps([2500, 2500, 2500]), { ...rules, order: ["goals"], prepayment: null }, { fixedMonthly: 1000, reserveNow: 0, pensionTaxEfficient: null, debts: [], goals });
    expect(a.years.every((y) => y.investments === 500)).toBe(true);
    const fake = { ...a, fundedByGoal: { b: { 2027: 1500, 2028: 1500, 2029: 1500 } } };
    const [o] = goalOutcomes(goals, fake, { assumptions, pillarTotals });
    expect(o.gap).toBe(1500); expect(o.status).toBe("at_risk");
    expect(o.options).toEqual([{ kind: "increase", perMonth: 42, year: 2027 }, { kind: "delay", year: 2030 }, { kind: "cut_pillar", pillar: "plaisir", pct: 12.5 }]);
    expect(o.completionYear).toBe(2030); expect(o.completionBeyondHorizon).toBe(true);
  });
  it("écart supérieur aux investissements disponibles → not_feasible", () => {
    const goals = [goal({ id: "b", target: 60000 })];
    const a = allocate(caps([3000, 3000, 3000]), { ...rules, order: ["goals"] }, { fixedMonthly: 1000, reserveNow: 0, pensionTaxEfficient: null, debts: [], goals });
    const [o] = goalOutcomes(goals, a, { assumptions });
    expect(o.status).toBe("not_feasible"); expect(o.gap).toBe(51000);
  });
  it("données manquantes → unknown (jamais « atteint »)", () => {
    const goals = [goal({ id: "x", target: null })];
    const a = allocate(caps([3000]), rules, { fixedMonthly: 1000, reserveNow: 0, pensionTaxEfficient: null, debts: [], goals });
    expect(goalOutcomes(goals, a, { assumptions })[0].status).toBe("unknown");
  });
  it("objectif d'investissement : croissance des Hypothèses et probabilité Monte Carlo", () => {
    const goals = [goal({ id: "w", type: "wealth", target: 40000, current: 10000, targetYear: 2031, annualReturnPct: 5 })];
    const a = allocate(caps([6000, 6000, 6000, 6000, 6000]), { ...rules, order: ["goals"] }, { fixedMonthly: 1000, reserveNow: 0, pensionTaxEfficient: null, debts: [], goals });
    const need = a.years[0].goals[0].need!;
    expect(need).toBeLessThan((40000 - 10000) / 5); // le rendement réduit le versement requis
    const [o] = goalOutcomes(goals, a, { assumptions, portfolio: { equity: 60, bond: 30, cash: 10, real_estate: 0 }, monteCarlo: { runs: 500, seed: 7 } });
    expect(o.valueByYear[2031]).toBeCloseTo(40000, 0);
    expect(o.status).not.toBe("unknown");
    expect(o.probability).not.toBeNull(); expect(o.probability!).toBeGreaterThan(0); expect(o.probability!).toBeLessThan(1);
  });
  it("projet dépensé la 1re année : couvert par la capacité de l'année", () => {
    const goals = [goal({ id: "p", spendYear: 2027, targetYear: 2027 })];
    const a = allocate(caps([-500, 1000]), rules, { fixedMonthly: 1000, reserveNow: 0, pensionTaxEfficient: null, debts: [], goals });
    const [o] = goalOutcomes(goals, a, { assumptions });
    expect(o.status).toBe("at_risk"); expect(o.gap).toBe(500);
  });
});
