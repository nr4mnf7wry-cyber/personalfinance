import { describe, it, expect } from "vitest";
import { computeMonthTotals } from "@/lib/finance/aggregate";
import { computeLoanState } from "@/lib/finance/loan";
import { computeIncomeAllocation } from "@/lib/finance/ratios";

const E = (y: number, m: number, group: any, category: string, amount: number) => ({ year: y, month: m, group, category, amount });

describe("totaux mensuels et définition de l'épargne", () => {
  const entries = [E(2026, 3, "revenus", "Salaire", 3000), E(2026, 3, "fixes", "Loyer", 900), E(2026, 3, "variables", "Courses", 400)];
  it("épargne = variation du solde + montant net investi", () => {
    const [t] = computeMonthTotals(entries, [{ year: 2026, month: 3, startBalance: 2000, endBalance: 2700 }],
      [{ date: "2026-03-10", amount: 1000, currency: "EUR", type: "achat" }, { date: "2026-03-20", amount: 300, currency: "EUR", type: "vente" }]);
    expect(t.depenses).toBe(1300);
    expect(t.netInvested).toBe(700);
    expect(t.epargne).toBe(1400);
    expect(t.savingsRate).toBeCloseTo(46.67, 2);
  });
  it("convertit les devises et exclut une devise sans taux", () => {
    const tx = [{ date: "2026-03-10", amount: 100, currency: "USD", type: "achat" }];
    expect(computeMonthTotals(entries, [], tx, { EUR: 1, USD: 0.9 })[0].netInvested).toBeCloseTo(90);
    expect(computeMonthTotals(entries, [], tx, { EUR: 1 })[0].netInvested).toBe(0);
  });
  it("sans soldes : épargne INCONNUE (plus de repli sur les catégories « épargne »)", () => {
    const [t] = computeMonthTotals([...entries, E(2026, 3, "epargne", "Livret", 500)]);
    expect(t.epargne).toBeNull();
    expect(t.savingsRate).toBeNull();
    expect(t.hasBalances).toBe(false);
  });
  it("solde de début repris du solde de fin du mois précédent", () => {
    const mt = computeMonthTotals([E(2026, 2, "revenus", "S", 3000), ...entries],
      [{ year: 2026, month: 2, startBalance: 1000, endBalance: 2000 }, { year: 2026, month: 3, startBalance: null, endBalance: 2600 }]);
    expect(mt.find((t) => t.month === 3)!.epargne).toBe(600);
  });
});

describe("répartition du revenu", () => {
  it("la somme fait toujours 100 %", () => {
    const mt = computeMonthTotals([E(2026, 3, "revenus", "S", 3000), E(2026, 3, "fixes", "L", 900), E(2026, 3, "variables", "C", 400)],
      [{ year: 2026, month: 3, startBalance: 2000, endBalance: 2700 }], [{ date: "2026-03-10", amount: 500, currency: "EUR", type: "achat" }]);
    const a = computeIncomeAllocation(mt, [{ date: "2026-03-10", amount: 500, currency: "EUR", type: "achat" }]);
    expect(a.fixedPct! + a.variablePct! + a.investedPct! + a.cashSavingsPct! + a.remainderPct!).toBeCloseTo(100, 6); // types nullables (audit L4)
    expect(a.investedPct).toBeCloseTo(16.67, 2);
  });
});

describe("prêts", () => {
  it("taux zéro : capital - mensualités payées", () => {
    const s = computeLoanState(10000, 0, 10, 1000, new Date(2026, 0, 1), 0, new Date(2026, 4, 1));
    expect(s.remainingBalance).toBe(6000);
    expect(s.monthsRemaining).toBe(6);
  });
  it("amortissement : solde nul à l'échéance, anticipé déduit", () => {
    const P = 12000, r = 0.036 / 12, n = 12;
    const pay = (P * r) / (1 - Math.pow(1 + r, -n));
    expect(computeLoanState(P, 3.6, n, pay, new Date(2026, 0, 1), 0, new Date(2027, 0, 1)).remainingBalance).toBeCloseTo(0, 6);
    const half = computeLoanState(P, 3.6, n, pay, new Date(2026, 0, 1), 0, new Date(2026, 6, 1)).remainingBalance;
    expect(computeLoanState(P, 3.6, n, pay, new Date(2026, 0, 1), 1000, new Date(2026, 6, 1)).remainingBalance).toBeCloseTo(half - 1000, 6);
  });
});
