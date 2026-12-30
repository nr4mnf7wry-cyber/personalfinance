// Audit (branche fix/B) : patrimoine net daté, épargne totale, ratios, actions de l'employeur.
import { describe, it, expect } from "vitest";
import { employerPriceEur, ownMoneyReturn, employerOwnTotals } from "@/lib/finance/employerEquity";
import { buildLots } from "@/lib/finance/lots";
import { debtRemaining, privateValue, privateValueAt } from "@/lib/finance/metrics";
import { computeIncomeAllocation, computeRatios } from "@/lib/finance/ratios";
import { computeWealthEvolution, employerShareOfNetWorth, headlineWealth, memberWealth, netWorthOfMonth, type WealthData } from "@/lib/finance/wealth";
import { wealthChange } from "@/lib/finance/wealthKpi";
import { latestSavingsStock, marketEffect, monthSavings, valueAt } from "@/lib/savings/savings";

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
  it("solde du mois en cours saisi → compté tout de suite, placements et dettes valorisés au jour (jamais à une date future)", () => {
    const h = headlineWealth(c1, NOW, NOW);
    expect(h.liquidAsOf).toEqual({ year: 2026, month: 12 });
    expect(h.asOf.getTime()).toBe(NOW.getTime());
    expect(h.netWorthCost).toBe(20000); // 15 000 de liquidités + 5 000 d'ETF achetés le 10 décembre
    const evo = computeWealthEvolution(c1, "cost", NOW);
    expect(evo[evo.length - 1]).toMatchObject({ year: 2026, month: 12, total: 20000 });
  });
  it("mois en cours sans solde : chiffre au dernier mois saisi, pas de trou en bout de courbe", () => {
    const d = data({ balances: [{ year: 2026, month: 11, endBalance: 20000 }] });
    expect(headlineWealth(d, NOW, NOW).liquidAsOf).toEqual({ year: 2026, month: 11 });
    const evo = computeWealthEvolution(d, "cost", NOW);
    expect(evo[evo.length - 1]).toMatchObject({ year: 2026, month: 11, total: 20000 });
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
const R1 = { EUR: 1 } as any;
const pensionInst = [{ id: "ins", type: "pension_insurance", currency: "EUR", priceFrequency: "manual", isPensionSavings: true, name: "AG Pension" }];
const pay = (d: string) => ({ date: d, ticker: "INS", instrumentId: "ins", type: "achat", quantity: 1, amount: 1000, currency: "EUR" });

describe("H5 : assurance épargne-pension = valeur du contrat, pas × nombre de versements", () => {
  it("valueAt : 3 versements, relevé 3 150 → 3 150 (pas 9 450)", () => {
    const tx = ["2024-03-01", "2025-03-01", "2026-03-01"].map(pay);
    const hist = { ins: [{ date: "2026-11-30", price: 3150, currency: "EUR", source: "manual" }] };
    expect(valueAt(tx as any, pensionInst as any, hist as any, R1, new Date(Date.UTC(2026, 10, 30, 23, 59, 59))).pension).toBe(3150);
  });
  it("marketEffect : Δ relevé − versements du mois (3 150 − 2 100 − 1 000 = 50)", () => {
    const tx = ["2024-03-01", "2025-03-01", "2026-11-15"].map(pay);
    const hist = { ins: [{ date: "2026-10-31", price: 2100, currency: "EUR", source: "manual" }, { date: "2026-11-30", price: 3150, currency: "EUR", source: "manual" }] };
    expect(marketEffect(tx as any, pensionInst as any, hist as any, R1, 2026, 11).value).toBe(50);
  });
});

describe("M7 : devise sans taux = valeur manquante, pas 0", () => {
  const inst = [{ id: "voo", type: "etf", currency: "USD", priceFrequency: "live", name: "Vanguard S&P 500" }];
  const tx = [{ date: "2026-09-10", ticker: "VOO", instrumentId: "voo", type: "achat", quantity: 2, amount: 1000, currency: "USD" }];
  const hist = { voo: [{ date: "2026-10-31", price: 500, currency: "USD", source: "live" }, { date: "2026-11-30", price: 520, currency: "USD", source: "live" }] };
  it("valueAt : investments null et instrument listé", () => {
    const v = valueAt(tx as any, inst as any, hist as any, R1, new Date(Date.UTC(2026, 10, 30, 23, 59, 59)));
    expect(v.investments).toBeNull(); expect(v.missing).toContain("Vanguard S&P 500");
  });
  it("marketEffect : null", () => {
    expect(marketEffect(tx as any, inst as any, hist as any, R1, 2026, 11).value).toBeNull();
  });
});

describe("M3 : actions de l'employeur bloquées = lots bloqués restants", () => {
  const inst = [{ id: "emp", type: "share", currency: "EUR", priceFrequency: "live", name: "Emp" }];
  const hist = { emp: [{ date: "2026-11-28", price: 20, currency: "EUR", source: "live" }] };
  const at = new Date(Date.UTC(2026, 10, 30, 23, 59, 59));
  it("toutes les actions bloquées vendues → 0 (pas 2 000)", () => {
    const tx = [
      { date: "2025-06-01", ticker: "EMP", instrumentId: "emp", type: "achat", quantity: 100, amount: 0, currency: "EUR", acquisitionType: "free_grant", fmvAtAcquisition: 10, lockUntil: "2028-06-01" },
      { date: "2026-02-01", ticker: "EMP", instrumentId: "emp", type: "vente", quantity: 100, amount: 1500, currency: "EUR" },
    ];
    expect(valueAt(tx as any, inst as any, hist as any, R1, at).lockedEmployer).toBe(0);
  });
  it("vente partielle : quantité restante seulement ; instrument non employeur ignoré", () => {
    const tx = [
      { date: "2025-06-01", ticker: "EMP", instrumentId: "emp", type: "achat", quantity: 100, amount: 0, currency: "EUR", acquisitionType: "free_grant", fmvAtAcquisition: 10, lockUntil: "2028-06-01" },
      { date: "2026-02-01", ticker: "EMP", instrumentId: "emp", type: "vente", quantity: 40, amount: 600, currency: "EUR" },
      { date: "2025-06-01", ticker: "ETF", instrumentId: "etf", type: "achat", quantity: 10, amount: 1000, currency: "EUR", lockUntil: "2028-06-01" },
    ];
    const h = { ...hist, etf: [{ date: "2026-11-28", price: 110, currency: "EUR", source: "live" }] };
    const i2 = [...inst, { id: "etf", type: "etf", currency: "EUR", priceFrequency: "live", name: "ETF" }];
    expect(valueAt(tx as any, i2 as any, h as any, R1, at).lockedEmployer).toBe(60 * 20);
  });
});

describe("L7 : une seule définition de l'épargne", () => {
  it("mois sans soldes : épargne inconnue (null), l'ancienne méthode n'est qu'une note", () => {
    const t = { year: 2026, month: 10, revenus: 3000, fixes: 0, variables: 0, epargne: null, netInvested: 0, depenses: 0, net: 3000, savingsRate: null, hasBalances: false, employerEquity: 0, employerEquityIncomplete: false };
    const s = monthSavings(t, 400, null, null, { tx: [], instruments: [], histories: {}, rates: R1 }, 2026, 10);
    expect(s.savings).toBeNull(); expect(s.rate).toBeNull(); expect(s.legacy).toBe(400); expect(s.method).toBe("historique");
  });
  it("source d'objectif « Épargne totale » = stock de la Vue d'ensemble (fin de mois, sans non coté)", () => {
    const inst = [{ id: "e", type: "etf", currency: "EUR", priceFrequency: "live", name: "ETF" }];
    const tx = [{ date: "2026-09-10", ticker: "E", instrumentId: "e", type: "achat", quantity: 10, amount: 1000, currency: "EUR" }];
    const hist = { e: [{ date: "2026-10-31", price: 110, currency: "EUR", source: "live" }, { date: "2026-12-20", price: 150, currency: "EUR", source: "live" }] };
    const st = latestSavingsStock([{ year: 2026, month: 10, endBalance: 5000 }], { tx: tx as any, instruments: inst as any, histories: hist as any, rates: R1 });
    expect(st).toMatchObject({ year: 2026, month: 10, total: 5000 + 1100 });
  });
});

const MT = (p: any) => ({ year: 2026, month: 1, revenus: 0, fixes: 0, variables: 0, epargne: null, netInvested: 0, depenses: 0, net: 0, savingsRate: null, hasBalances: false, employerEquity: 0, employerEquityIncomplete: false, ...p });
describe("M9 L12 L4 : ratios sur les mêmes mois", () => {
  it("M9 : épargne cash = épargne − investi des MÊMES mois connus (500, pas −500)", () => {
    const a = MT({ month: 1, revenus: 3000, epargne: 800, netInvested: 300, hasBalances: true });
    const b = MT({ month: 2, revenus: 3000, netInvested: 1000 });
    expect(computeIncomeAllocation([a, b]).cashSavingsAmt).toBe(500);
  });
  it("L12 : un mois créé seulement par une transaction n'abaisse pas les moyennes", () => {
    const a = MT({ month: 1, revenus: 3000, fixes: 1000, variables: 500, depenses: 1500 });
    const b = MT({ month: 2, netInvested: 1000 });
    const r = computeRatios([a, b], [], []);
    expect(r.avgMonthlyIncome).toBe(3000); expect(r.avgCostOfLiving).toBe(1500);
  });
  it("L4 : sans revenu, répartition non calculable (null), pas 0 %", () => {
    const r = computeIncomeAllocation([MT({ fixes: 900, depenses: 900 })]);
    expect(r.fixedPct).toBeNull(); expect(r.cashSavingsPct).toBeNull();
  });
});

describe("M8 : actions de l'employeur, taux de change manquant", () => {
  const tx = [{ date: "2025-01-10", ticker: "EMP", instrumentId: "emp", type: "achat", quantity: 10, amount: 1000, currency: "USD", acquisitionType: "plan_purchase", fmvAtAcquisition: 120 }];
  it("prix en EUR null (pas 0) quand le taux manque", () => {
    const items = [{ key: "emp", status: "missing_rate", valueEur: null, costEur: null, price: { date: "2026-12-20", price: 150, currency: "USD", source: "live" } }];
    expect(employerPriceEur(items as any, { EUR: 1 })("emp")).toBeNull();
    expect(employerPriceEur(items as any, { EUR: 1, USD: 0.9 })("emp")).toBeCloseTo(135);
  });
  it("rendement sur l'argent propre : inconnu, jamais « Reçu gratuitement »", () => {
    const { lots } = buildLots(tx as any);
    const r = ownMoneyReturn(lots, 135, { EUR: 1 });
    expect(r.value).toBeNull(); expect(r.ownPaid).toBeNull(); expect(r.gain).toBeNull(); expect(r.received).toBe(false);
    const t = employerOwnTotals(lots, new Set(["emp"]), () => null, { EUR: 1 } as any);
    expect(t.value).toBeNull(); expect(t.ownPaid).toBeNull(); expect(t.gain).toBeNull();
  });
});

describe("L8 : concentration employeur ÷ patrimoine net en valeur de marché (hors non acquis)", () => {
  it("indépendante de la base choisie : 2 000 ÷ 10 000 = 20 %", () => {
    const d = data({
      balances: [{ year: 2026, month: 11, endBalance: 8000 }],
      transactions: [{ date: "2025-01-10", ticker: "EMP", instrumentId: "emp", type: "achat", quantity: 10, amount: 1000, currency: "EUR", acquisitionType: "plan_purchase", fmvAtAcquisition: 100 },
        { date: "2027-03-01", ticker: "EMP", instrumentId: "emp", type: "achat", quantity: 10, amount: 0, currency: "EUR", acquisitionType: "rsu_vest", fmvAtAcquisition: 200 }] as any,
      instruments: [{ id: "emp", type: "share", currency: "EUR", priceFrequency: "live", name: "Emp", isEmployer: true }],
      histories: { emp: [{ date: "2026-11-27", price: 200, currency: "EUR", source: "live" }] },
    });
    const h = headlineWealth(d, NOV_END, NOW);
    expect(h.netWorthCost).toBe(9000);
    expect(employerShareOfNetWorth(h)).toBeCloseTo(20, 6);
  });
});
