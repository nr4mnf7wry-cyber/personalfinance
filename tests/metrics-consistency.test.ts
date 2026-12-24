import { describe, it, expect } from "vitest";
import { computeMonthTotals, savingsSummary, yearTotals, ytdCumulative } from "@/lib/finance/aggregate";
import { holdings, investedCapital, marketValue, privateValue, debtRemaining, liquidBalanceAt, netWorth } from "@/lib/finance/metrics";
import { computeRatios } from "@/lib/finance/ratios";
import { computeWealthEvolution } from "@/lib/finance/wealth";
import { isLocked, MAX_FAILURES } from "@/lib/loginLimit";

const tx = [
  { date: "2026-01-10", ticker: "CSSPX.MI", type: "achat", quantity: 10, amount: 5000, currency: "EUR" },
  { date: "2026-02-10", ticker: "CSSPX.MI", type: "achat", quantity: 10, amount: 6000, currency: "EUR" },
  { date: "2026-03-10", ticker: "CSSPX.MI", type: "vente", quantity: 5, amount: 3200, currency: "EUR" },
  { date: "2026-03-12", ticker: "NVDA", type: "achat", quantity: 4, amount: 400, currency: "USD" },
  { date: "2026-04-01", ticker: "OLD", type: "achat", quantity: 2, amount: 100, currency: "EUR" },
  { date: "2026-04-15", ticker: "OLD", type: "vente", quantity: 2, amount: 180, currency: "EUR" },
];

describe("capital investi et valeur de marché", () => {
  const pos = holdings(tx);
  // Définition par lots (FIFO) : la vente de 5 parts consomme le premier lot (10 × 500) ;
  // restent 5 × 500 + 10 × 600 = 8 500 (avant : prix moyen pondéré, 8 250).
  it("positions : lots FIFO, positions soldées retirées", () => {
    expect(pos.map((p) => p.ticker)).toEqual(["CSSPX.MI", "NVDA"]);
    const c = pos[0];
    expect(c.quantity).toBe(15);
    expect(c.cost).toBe(8500);
    expect(c.avgPrice).toBeCloseTo(8500 / 15);
  });
  it("capital investi converti, devise sans taux exclue et signalée", () => {
    expect(investedCapital(pos, { EUR: 1, USD: 0.9 }).total).toBeCloseTo(8500 + 360);
    const r = investedCapital(pos, { EUR: 1 });
    expect(r.total).toBe(8500);
    expect(r.excluded).toEqual(["NVDA"]);
  });
  it("valeur de marché : cours manquant → prix d'achat + avertissement", () => {
    const m = marketValue(pos, { "CSSPX.MI": 600, NVDA: null }, { EUR: 1, USD: 0.9 });
    expect(m.total).toBeCloseTo(15 * 600 + 360);
    expect(m.unpriced).toEqual(["NVDA"]);
    expect(m.complete).toBe(false);
    expect(marketValue(pos, { "CSSPX.MI": 600, NVDA: 120 }, { EUR: 1, USD: 0.9 }).complete).toBe(true);
  });
  it("taux de change de 1 valide ≠ taux indisponible", () => {
    const p = holdings([{ date: "2026-01-01", ticker: "X", type: "achat", quantity: 1, amount: 100, currency: "CHF" }]);
    expect(investedCapital(p, { EUR: 1, CHF: 1 }).total).toBe(100);
    expect(investedCapital(p, { EUR: 1 }).total).toBe(0);
  });
});

describe("patrimoine net", () => {
  it("liquidités + coté + non coté − dettes", () => {
    expect(netWorth({ liquid: 10000, listed: 8000, unlisted: 2000, debts: 5000 })).toBe(15000);
  });
  it("dernier solde de fin de mois connu au mois de référence", () => {
    const b = [{ year: 2026, month: 1, endBalance: 100 }, { year: 2026, month: 2, endBalance: null }, { year: 2026, month: 3, endBalance: 300 }];
    expect(liquidBalanceAt(b, new Date(2026, 1, 28))).toEqual({ amount: 100, year: 2026, month: 1 });
    expect(liquidBalanceAt(b, new Date(2026, 5, 1))!.amount).toBe(300);
    expect(liquidBalanceAt([], new Date())).toBeNull();
  });
  it("non coté : dernière valorisation, clôturés exclus", () => {
    const v = privateValue([
      { amountInvested: 1000, currency: "EUR", valuations: [{ date: "2026-01-01", estimatedValue: 1100 }, { date: "2026-06-01", estimatedValue: 1200 }] },
      { amountInvested: 500, currency: "EUR", closedAt: "2026-05-01" },
      { amountInvested: 300, currency: "EUR" },
    ], { EUR: 1 });
    expect(v).toEqual({ total: 1500, excluded: [] }); // audit M8 : renvoie aussi la liste des placements exclus (taux manquant)
  });
  it("dettes : solde restant à la date demandée", () => {
    expect(debtRemaining([{ amount: 12000, interestRatePct: 0, durationMonths: 12, monthlyPayment: 1000, startDate: "2026-01-01T00:00:00", prepayments: [{ amount: 500 }] }], new Date(2026, 3, 1))).toBe(8500);
  });
});

describe("cohérence entre pages (mêmes définitions partout)", () => {
  const E = (y: number, m: number, group: any, category: string, amount: number) => ({ year: y, month: m, group, category, amount });
  const entries = [1, 2, 3, 4].flatMap((m) => [E(2026, m, "revenus", "S", 3000), E(2026, m, "fixes", "L", 1000), E(2026, m, "variables", "C", 500)]);
  const balances = [
    { year: 2026, month: 1, startBalance: 1000, endBalance: 2000 },
    { year: 2026, month: 2, startBalance: 2000, endBalance: 3000 },
    // mars : pas de soldes -> épargne inconnue
    { year: 2026, month: 4, startBalance: 3500, endBalance: 4000 },
  ];
  const mt = computeMonthTotals(entries, balances);

  it("moyenne d'épargne et taux calculés sur les mêmes mois (Vue d'ensemble, Analyse, Objectifs)", () => {
    const s = savingsSummary(mt);
    expect(s.monthsWithSavings).toBe(3);
    expect(s.missingMonths).toEqual([{ year: 2026, month: 3 }]);
    expect(s.totalSavings).toBe(2500);
    expect(s.avgMonthlySavings).toBeCloseTo(2500 / 3);
    expect(s.savingsRate).toBeCloseTo((2500 / 9000) * 100);
  });
  it("Analyse (ratios) et comparaison annuelle donnent le même taux d'épargne", () => {
    const r = computeRatios(mt, entries, [], [], { EUR: 1 });
    expect(r.savingsRate).toBeCloseTo(yearTotals(mt, 2026).savingsRate as number);
    expect(r.avgSavings).toBeCloseTo(savingsSummary(mt).avgMonthlySavings as number);
  });
  it("cumul annuel : trou pour un mois inconnu, pas de zéro inventé", () => {
    expect(ytdCumulative(mt, 2026, "epargne").map((p) => p.cumulative)).toEqual([1000, 2000, null, 2500]);
  });
  it("l'évolution du patrimoine utilise le même capital investi que la Synthèse", () => {
    // signature changée (audit M19) : l'évolution est calculée par netWorthOfMonth, même définition que le chiffre principal
    const evo = computeWealthEvolution({ balances: [{ year: 2026, month: 12, endBalance: 1000 }], transactions: tx, instruments: [], histories: {}, rates: { EUR: 1, USD: 0.9 }, privateInvestments: [], debts: [] }, "cost", new Date(2026, 11, 31));
    expect(evo[0].invested).toBeCloseTo(investedCapital(holdings(tx), { EUR: 1, USD: 0.9 }).total);
  });
});

describe("limitation des connexions", () => {
  it(`bloque à partir de ${MAX_FAILURES} échecs en 15 min, puis se libère`, () => {
    const now = new Date(2026, 0, 1, 12, 0);
    const recent = Array.from({ length: MAX_FAILURES }, (_, i) => new Date(now.getTime() - i * 60_000));
    expect(isLocked(recent, now)).toBe(true);
    expect(isLocked(recent.slice(1), now)).toBe(false);
    expect(isLocked(recent, new Date(now.getTime() + 16 * 60_000))).toBe(false);
  });
});
