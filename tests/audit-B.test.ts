// Audit (branche fix/B) : patrimoine net daté, épargne totale, ratios, actions de l'employeur.
import { describe, it, expect } from "vitest";
import { debtRemaining, privateValue, privateValueAt } from "@/lib/finance/metrics";
import { computeWealthEvolution, headlineWealth, memberWealth, netWorthOfMonth, type WealthData } from "@/lib/finance/wealth";
import { wealthChange } from "@/lib/finance/wealthKpi";

const data = (p: Partial<WealthData>): WealthData => ({ balances: [], transactions: [], instruments: [], histories: {}, rates: { EUR: 1 }, privateInvestments: [], debts: [], ...p });
const NOV_END = new Date(2026, 10, 30), NOW = new Date(2026, 11, 24, 12);
// solde fin novembre 20 000, achat ETF de 5 000 € le 10 décembre (solde de décembre 15 000, mois en cours)
const c1 = data({
  balances: [{ year: 2026, month: 11, endBalance: 20000 }, { year: 2026, month: 12, endBalance: 15000 }],
  transactions: [{ date: "2026-12-10", ticker: "IWDA", instrumentId: "iwda", type: "achat", quantity: 50, amount: 5000, currency: "EUR" }] as any,
});

describe("C1 : patrimoine net, une seule date de valeur", () => {
  it("l'argent investi ce mois n'est pas compté deux fois (20 000, pas 25 000)", () => {
    const h = headlineWealth(c1, NOV_END, NOW);
    expect(h.netWorthCost).toBe(20000);
    expect(h.liquidAsOf).toEqual({ year: 2026, month: 11 });
    expect(h.asOf.getDate()).toBe(30);
  });
  it("chiffre principal = netWorthOfMonth du même mois (même fonction)", () => {
    const h = headlineWealth(c1, NOV_END, NOW);
    expect(netWorthOfMonth(c1, "cost", 2026, 11).value).toBe(h.netWorthCost);
  });
  it("dettes à la même date que le solde (pas d'amortissement de décembre)", () => {
    const d = data({ balances: [{ year: 2026, month: 11, endBalance: 1000 }], debts: [{ amount: 12000, interestRatePct: 0, durationMonths: 12, monthlyPayment: 1000, startDate: "2026-01-01T00:00:00" }] });
    const h = headlineWealth(d, NOV_END, NOW);
    expect(h.debts).toBe(netWorthOfMonth(d, "cost", 2026, 11).wealth!.debts);
  });
  it("sans solde : liquidités null (signalées), pas un 0 silencieux", () => {
    const h = headlineWealth(data({ transactions: c1.transactions }), NOV_END, NOW);
    expect(h.liquid).toBeNull(); expect(h.liquidAsOf).toBeNull();
  });
  it("variation : comparée au mois précédant le solde", () => {
    const s = { referenceDate: NOV_END, wealthAsOf: new Date(2026, 9, 31, 23, 59, 59), liquidBalance: 100, totalWealth: 1000, unvestedIncluded: 0, netWorthAt: (y: number, m: number) => ({ value: y === 2026 && m === 9 ? 900 : null, complete: true, reason: "x" }) };
    expect(wealthChange(s).abs).toBe(100);
  });
});

describe("M19 : évolution = même définition que le chiffre principal", () => {
  it("non coté et dettes inclus ; dernier point = chiffre principal", () => {
    const d = data({ ...c1, privateInvestments: [{ amountInvested: 3000, currency: "EUR", startDate: "2026-01-01T00:00:00.000Z" }],
      debts: [{ amount: 12000, interestRatePct: 0, durationMonths: 12, monthlyPayment: 1000, startDate: "2026-01-01T00:00:00" }] });
    const evo = computeWealthEvolution(d, "cost", NOV_END);
    const last = evo[evo.length - 1];
    expect(last.total).toBe(headlineWealth(d, NOV_END, NOW).netWorthCost);
    expect(last.total).toBe(20000 + 3000 - debtRemaining(d.debts, new Date(2026, 10, 30, 23, 59, 59)));
    expect(last.debts).toBeGreaterThan(0);
  });
});

describe("L6 : membre du foyer, même date et même définition", () => {
  it("membre valorisé au mois de référence (solde de novembre, achat de décembre exclu)", () => {
    const m = memberWealth({ balances: c1.balances, transactions: c1.transactions }, { EUR: 1 }, NOV_END);
    expect(m.wealth).toBe(20000); expect(m.asOf!.getMonth()).toBe(10);
  });
  it("membre sans solde : liquidités null", () => {
    expect(memberWealth({ transactions: c1.transactions }, { EUR: 1 }, NOV_END).liquid).toBeNull();
  });
});

describe("M8 : non coté sans taux de change", () => {
  it("exclu et listé, pas compté pour 0 en silence", () => {
    const list = [{ name: "Parts US", amountInvested: 1000, currency: "USD", startDate: "2026-01-01" }, { name: "Prêt", amountInvested: 500, currency: "EUR" }];
    expect(privateValue(list, { EUR: 1 })).toEqual({ total: 500, excluded: ["Parts US"] });
    expect(privateValueAt(list, { EUR: 1 }, new Date("2026-06-01")).excluded).toEqual(["Parts US"]);
  });
});
