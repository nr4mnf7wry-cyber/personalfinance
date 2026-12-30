// Actifs − dettes : valeur d'un actif dans le temps, lignes du patrimoine, explication d'un mouvement.
import { describe, expect, it } from "vitest";
import { assetValueAt, ownedAt } from "@/lib/finance/assets";
import { debtRemaining } from "@/lib/finance/metrics";
import { monthEnd, wealthAt, type WealthData } from "@/lib/finance/wealth";
import { wealthLinesAt, wealthMoves } from "@/lib/finance/wealthLines";

const data = (p: Partial<WealthData>): WealthData => ({ balances: [], transactions: [], instruments: [], histories: {}, rates: { EUR: 1 }, privateInvestments: [], debts: [], ...p });
const D = (s: string) => new Date(s + "T12:00:00Z");
const NOW = new Date(2027, 5, 15, 12);

describe("valeur d'un actif", () => {
  const house = { amountInvested: 300000, startDate: "2024-01-01T12:00:00.000Z", valuations: [{ date: "2026-01-01T12:00:00.000Z", estimatedValue: 330000 }] };
  it("ligne droite entre l'achat et l'estimation", () => {
    expect(assetValueAt(house, D("2024-01-01"))).toBe(300000);
    expect(assetValueAt(house, D("2025-01-01"))).toBeCloseTo(300000 + 30000 * (366 / 731), 0);
    expect(assetValueAt(house, D("2026-01-01"))).toBe(330000);
  });
  it("après la dernière estimation : stable sans pourcentage, composé avec", () => {
    expect(assetValueAt(house, D("2030-01-01"))).toBe(330000);
    expect(assetValueAt({ ...house, evolutionPct: 2 }, new Date(Date.parse("2026-01-01T12:00:00Z") + 4 * 365.25 * 86400000))).toBeCloseTo(330000 * 1.02 ** 4, 2);
    expect(assetValueAt({ amountInvested: 20000, startDate: "2026-01-01T00:00:00.000Z", evolutionPct: -20 }, new Date(Date.parse("2026-01-01T00:00:00Z") + 4 * 365.25 * 86400000))).toBeCloseTo(20000 * 0.8 ** 4, 2);
  });
  it("part détenue appliquée à la valeur", () => { expect(assetValueAt({ ...house, ownershipPct: 50 }, D("2026-01-01"))).toBe(165000); });
  it("ancienne « valeur initiale » le jour de l'achat : pas de doublon", () => {
    expect(assetValueAt({ amountInvested: 1000, startDate: "2025-01-01T00:00:00.000Z", valuations: [{ date: "2025-01-01T00:00:00.000Z", estimatedValue: 1000 }] }, D("2026-01-01"))).toBe(1000);
  });
  it("détenu de l'achat à la vente", () => {
    const a = { startDate: "2025-01-01T00:00:00.000Z", closedAt: "2026-01-01T00:00:00.000Z" };
    expect([D("2024-12-31"), D("2025-06-01"), D("2026-01-02")].map((t) => ownedAt(a, t))).toEqual([false, true, false]);
  });
});

const loan = { id: "l1", name: "Prêt maison", assetId: "h", amount: 240000, interestRatePct: 0, durationMonths: 240, monthlyPayment: 1000, startDate: "2027-01-10T00:00:00.000Z" };
const base = data({
  balances: [{ year: 2026, month: 12, endBalance: 80000 }, { year: 2027, month: 1, endBalance: 20000 }, { year: 2027, month: 5, endBalance: 24000 }],
  privateInvestments: [{ id: "h", name: "Maison", kind: "real_estate", amountInvested: 300000, startDate: "2027-01-10T00:00:00.000Z", evolutionPct: 2 }] as any,
  debts: [loan, { id: "l2", name: "Prêt perso", amount: 5000, interestRatePct: 0, durationMonths: 10, monthlyPayment: 500, startDate: "2026-06-01T00:00:00.000Z" }] as any,
  transactions: [{ date: "2026-11-02", ticker: "ETF", instrumentId: "etf", type: "achat", quantity: 10, amount: 1000, currency: "EUR" }] as any,
  instruments: [{ id: "etf", type: "etf", currency: "EUR", priceSource: "market", priceFrequency: "live" }] as any,
  histories: { etf: [{ date: "2026-11-02", price: 100, currency: "EUR", source: "market" }, { date: "2026-12-31", price: 110, currency: "EUR", source: "market" }, { date: "2027-05-31", price: 130, currency: "EUR", source: "market" }] } as any,
});

describe("dettes", () => {
  it("un prêt futur n'est pas encore dû ; il compte dès son premier jour", () => {
    expect(debtRemaining([loan], new Date(2026, 11, 31, 23))).toBe(0);
    expect(debtRemaining([loan], new Date(2027, 0, 10, 8))).toBe(240000);
  });
});

describe("lignes du patrimoine", () => {
  it("chaque euro une seule fois : somme (valeur − dette) = patrimoine net", () => {
    const at = new Date(2027, 4, 31, 23, 59, 59);
    const lines = wealthLinesAt(base, at, 24000, new Set());
    const w = wealthAt(base, at, 24000);
    expect(lines.reduce((s, l) => s + (l.value ?? 0) - l.debt, 0)).toBeCloseTo(w.netWorthMarket, 1);
    expect(lines.map((l) => l.kind)).toEqual(["real_estate", "cash", "listed"]); // prêt perso soldé : plus de ligne
    expect(lines[0]).toMatchObject({ key: "asset:h", debt: 236000, loanIds: ["l1"] });
  });
  it("prêt sans actif : sa propre ligne ; solde non saisi : valeur inconnue, jamais 0", () => {
    const lines = wealthLinesAt({ ...base, debts: [{ ...loan, assetId: null }] as any }, new Date(2027, 1, 28, 23), null, new Set());
    expect(lines.find((l) => l.kind === "loan")).toMatchObject({ value: 0, debt: 239000 });
    expect(lines.find((l) => l.kind === "cash")).toMatchObject({ value: null, incomplete: true });
  });
  it("devise sans taux : valeur inconnue et signalée", () => {
    const d = data({ privateInvestments: [{ id: "u", name: "Parts", currency: "USD", amountInvested: 100, startDate: "2025-01-01T00:00:00.000Z" }] as any });
    expect(wealthLinesAt(d, D("2026-01-01"), 1, new Set()).find((l) => l.key === "asset:u")).toMatchObject({ value: null, incomplete: true });
  });
});

describe("pourquoi le patrimoine a bougé", () => {
  const none = () => 0;
  it("achat financé : ni gain ni perte ; les trois mouvements expliquent tout", () => {
    const m = wealthMoves(base, { year: 2026, month: 12 }, { year: 2027, month: 1 }, none, NOW)!;
    expect(m.net).toBeCloseTo(m.saved! + m.revalued! + m.repaid, 1);
    expect(m.repaid).toBeCloseTo(500, 2);                 // prêt perso seulement : le prêt maison vient d'être pris
    expect(m.revalued!).toBeGreaterThan(0); expect(m.revalued!).toBeLessThan(500); // 21 jours à 2 %/an
    expect(m.saved).toBeCloseTo(0, 1);                    // 60 000 € sortis du compte = apport dans la maison
  });
  it("plusieurs mois : cours, évolution de la maison et capital remboursé", () => {
    const m = wealthMoves(base, { year: 2027, month: 1 }, { year: 2027, month: 5 }, none, NOW)!;
    const w0 = wealthAt(base, monthEnd(2027, 1), 20000).netWorthMarket, w1 = wealthAt(base, monthEnd(2027, 5), 24000).netWorthMarket;
    expect(m.net).toBeCloseTo(w1 - w0, 1);
    expect(m.repaid).toBeCloseTo(4000 + 1500, 2);
    expect(m.saved).toBeCloseTo(4000, 1);
  });
  it("actif vendu : le prix reçu remplace sa valeur", () => {
    const d = data({ balances: [{ year: 2027, month: 1, endBalance: 0 }, { year: 2027, month: 2, endBalance: 9000 }],
      privateInvestments: [{ id: "c", name: "Voiture", amountInvested: 10000, startDate: "2026-01-01T00:00:00.000Z", closedAt: "2027-02-10T00:00:00.000Z", closedAmount: 9000 }] as any });
    expect(wealthMoves(d, { year: 2027, month: 1 }, { year: 2027, month: 2 }, none, NOW)).toMatchObject({ net: -1000, revalued: -1000, saved: 0, repaid: 0 });
  });
  it("solde manquant → rien ; cours manquant → épargné et valeur inconnus", () => {
    expect(wealthMoves(base, { year: 2027, month: 1 }, { year: 2027, month: 3 }, none, NOW)).toBeNull();
    const m = wealthMoves({ ...base, histories: {} }, { year: 2027, month: 1 }, { year: 2027, month: 5 }, none, NOW)!;
    expect([m.saved, m.revalued]).toEqual([null, null]); expect(m.missing).toEqual(["etf"]);
  });
});
