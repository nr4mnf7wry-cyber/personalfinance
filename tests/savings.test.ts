// Épargne automatique : flux, effet marché, actions reçues et rapprochement Δ stock = épargne + marché + actions reçues.
import { describe, it, expect } from "vitest";
import { computeMonthTotals } from "@/lib/finance/aggregate";
import { expectedAccountBalances, missingBalances } from "@/lib/savings/balances";
import { monthSavings, marketEffect, expectedEndBalance, legacySavings } from "@/lib/savings/savings";

const R = { EUR: 1 };
const inst = [{ id: "ETF", type: "etf", currency: "EUR", priceFrequency: "daily", name: "ETF" }, { id: "ACME", type: "share", currency: "EUR", priceFrequency: "live", name: "Acme", isEmployer: true },
  { id: "PEN", type: "fund", currency: "EUR", priceFrequency: "daily", name: "Pension", isPensionSavings: true }];
const P = (date: string, price: number) => ({ date, price, currency: "EUR", source: "market" });
const histories = { ETF: [P("2026-09-30", 100), P("2026-10-31", 110)], ACME: [P("2026-09-30", 50), P("2026-10-31", 60)], PEN: [P("2026-09-30", 20), P("2026-10-31", 21)] };
const tx = [
  { id: "a", date: "2026-08-10T12:00:00Z", ticker: "ETF", instrumentId: "ETF", type: "achat", quantity: 10, amount: 900, currency: "EUR" },       // détenu au début
  { id: "p", date: "2026-08-10T12:00:00Z", ticker: "PEN", instrumentId: "PEN", type: "achat", quantity: 50, amount: 1000, currency: "EUR" },
  { id: "b", date: "2026-10-15T12:00:00Z", ticker: "ETF", instrumentId: "ETF", type: "achat", quantity: 5, amount: 520, fees: 5, currency: "EUR" },  // acheté pendant le mois
  { id: "m", date: "2026-10-20T12:00:00Z", ticker: "ACME", instrumentId: "ACME", type: "achat", quantity: 4, amount: 0, currency: "EUR", acquisitionType: "matching", fmvAtAcquisition: 55 },
  { id: "s", date: "2026-10-25T12:00:00Z", ticker: "ETF", instrumentId: "ETF", type: "vente", quantity: 2, amount: 216, currency: "EUR" },
];
const entries = [{ year: 2026, month: 10, group: "revenus" as const, category: "Salaire", amount: 3000 }, { year: 2026, month: 10, group: "variables" as const, category: "Courses", amount: 800 }];
const balances = [{ year: 2026, month: 9, startBalance: null, endBalance: 5000 }, { year: 2026, month: 10, startBalance: null, endBalance: 6000 }];

describe("épargne du mois et effet marché", () => {
  const totals = computeMonthTotals(entries, balances, tx as any, R).find((t) => t.year === 2026 && t.month === 10)!;
  it("épargne = Δ liquidités + argent net investi ; taux = épargne ÷ revenus", () => {
    expect(totals.netInvested).toBe(520 - 216);
    const s = monthSavings(totals, null, 5000, 6000, { tx: tx as any, instruments: inst, histories, rates: R }, 2026, 10);
    expect(s.savings).toBe(1000 + 304); expect(s.rate).toBeCloseTo(1304 / 3000, 10); expect(s.method).toBe("soldes");
  });
  it("effet marché indépendant : cours + achats/ventes du mois", () => {
    // ETF : 10×(110−100)=100 ; achat 5×110−520=30 ; vente 216−2×110=−4 → 126 ; pension 50×1=50 ; ACME : 4×60−0−220 = 20
    expect(marketEffect(tx as any, inst, histories, R, 2026, 10).value).toBe(196);
  });
  it("rapprochement : Δ stock = épargne + effet marché + actions reçues (écart 0)", () => {
    const s = monthSavings(totals, null, 5000, 6000, { tx: tx as any, instruments: inst, histories, rates: R }, 2026, 10);
    expect(s.employerReceived).toBe(220);
    // stock début 5000 + 1000 + 1000 = 7000 ; fin 6000 + 13×110 + 4×60 + 50×21 = 8720 ; 1304 + 196 + 220 = 1720
    expect(s.stockStart).toBe(7000); expect(s.stockEnd).toBe(8720); expect(s.gap).toBe(0); expect(s.reasons).toEqual([]);
  });
  it("sans soldes : épargne inconnue, ancienne méthode en note « historique », sans rapprochement", () => {
    const t = computeMonthTotals([...entries, { year: 2026, month: 10, group: "epargne" as any, category: "Épargne", amount: 400 }], [], [], R).find((x) => x.month === 10)!;
    const s = monthSavings(t, legacySavings([{ year: 2026, month: 10, group: "epargne", amount: 400 }], 2026, 10), null, null, { tx: [], instruments: inst, histories, rates: R }, 2026, 10);
    // audit L7 : une seule définition — sans soldes l'épargne est inconnue ; l'ancienne méthode n'est qu'une note
    expect(s.method).toBe("historique"); expect(s.savings).toBeNull(); expect(s.legacy).toBe(400); expect(s.gap).toBeNull(); expect(s.reasons).toContain("Solde de fin de mois non confirmé");
  });
  it("solde attendu = précédent + revenus − dépenses − investi net", () => {
    expect(expectedEndBalance(5000, totals)).toBe(5000 + 3000 - 800 - 304);
    expect(expectedEndBalance(null, totals)).toBeNull();
  });
});

describe("soldes de fin de mois pré-remplis", () => {
  it("par compte : lignes affectées, le reste et l'investi net sur le compte principal", () => {
    const r = expectedAccountBalances({ accounts: [{ id: "c" }, { id: "e" }], prev: { c: 2000, e: 10000 }, prevTotal: 12000,
      days: [{ group: "revenus", amount: 3000 }, { group: "variables", amount: 120 }, { group: "fixes", amount: 50, accountId: "e" }], undated: [{ group: "variables", amount: 200 }], netInvested: 500 });
    expect(r.perAccount).toEqual({ c: 2000 + 3000 - 120 - 200 - 500, e: 9950 }); expect(r.total).toBe(4180 + 9950);
  });
  it("solde précédent inconnu : pas de pré-remplissage", () => {
    expect(expectedAccountBalances({ accounts: [], prev: null, prevTotal: null, days: [], undated: [], netInvested: 0 }).total).toBeNull();
  });
  it("mois sans solde repérés (12 derniers mois)", () => {
    expect(missingBalances([{ year: 2026, month: 10 }, { year: 2026, month: 11 }], [{ year: 2026, month: 10, endBalance: 5 }], new Date(2026, 11, 15))).toEqual([{ year: 2026, month: 11 }]);
  });
});
