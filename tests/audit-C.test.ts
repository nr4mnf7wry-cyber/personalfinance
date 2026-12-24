// Tests de non-régression de l'audit (lot C) : prêts, fiscalité des placements, paramètres, taux de change historiques.
import { describe, it, expect } from "vitest";
import { computeLoanState, loanStateAt } from "@/lib/finance/loan";
import { debtRemaining } from "@/lib/finance/metrics";
import { buildAppData } from "@/lib/tax/appData";

const snap = (over: any = {}): any => ({ transactions: [], instruments: [], dividends: [], histories: {}, rates: { EUR: 1 }, debts: [], entries: [],
  employer: { instrumentIds: new Set() }, listedMarketValue: null, ...over });

describe("H6 — lignes de prêt de la fiche fiscale : remboursements anticipés et clôture", () => {
  const debt = { id: "d1", name: "Maison", type: "house", amount: 200000, interestRatePct: 2, durationMonths: 240, monthlyPayment: 1011.77,
    startDate: "2020-01-01T00:00:00.000Z", prepayments: [{ amount: 160000, date: "2025-06-15T00:00:00.000Z" }] };
  it("dette soldée en juin 2025 : aucune ligne de prêt en 2026", () => {
    const a = buildAppData(snap({ debts: [debt] }), [], [], 2026);
    expect(a.loans).toEqual([]);
  });
  it("2025 : seuls les mois de janvier à juin sont repris", () => {
    const a = buildAppData(snap({ debts: [debt] }), [], [], 2025);
    expect(a.loans).toHaveLength(1);
    const noPrep = buildAppData(snap({ debts: [{ ...debt, prepayments: [] }] }), [], [], 2025).loans[0];
    expect(a.loans[0].interest).toBeLessThan(noPrep.interest * 0.6);
    expect(a.loans[0].interest).toBeGreaterThan(noPrep.interest * 0.4);
  });
  it("remboursement partiel : intérêts de l'année calculés sur le solde réduit", () => {
    const part = { ...debt, prepayments: [{ amount: 50000, date: "2024-12-10T00:00:00.000Z" }] };
    const a = buildAppData(snap({ debts: [part] }), [], [], 2025).loans[0];
    const st = loanStateAt(part, new Date(2024, 11, 31));
    // intérêt de janvier 2025 = solde fin 2024 × taux mensuel
    expect(a.interest).toBeLessThan(st.remainingBalance * 0.02);
    expect(a.interest).toBeGreaterThan(st.remainingBalance * 0.02 * 0.9);
  });
});

describe("M1 — solde d'une dette à une date passée", () => {
  it("ignore les remboursements anticipés postérieurs à la date", () => {
    const d = [{ amount: 12000, interestRatePct: 0, durationMonths: 12, monthlyPayment: 1000, startDate: "2026-01-01T00:00:00", prepayments: [{ amount: 3000, date: "2026-11-10T11:00:00.000Z" }] }];
    expect(debtRemaining(d, new Date(2026, 2, 31))).toBe(10000);
    expect(debtRemaining(d, new Date(2026, 9, 31))).toBe(12000 - 9 * 1000);
    expect(debtRemaining(d, new Date(2026, 10, 30))).toBe(0);
  });
});

describe("M6 — mensualité arrondie : solde nul à l'échéance", () => {
  it("200 k, 3 %, 300 mois, mensualité 948 (exacte 948,42) : plus de reliquat après le terme", () => {
    const s = computeLoanState(200000, 3, 300, 948, new Date(2001, 0, 1), 0, new Date(2026, 11, 1));
    expect(s.monthsRemaining).toBe(0);
    expect(s.remainingBalance).toBe(0);
  });
  it("mensualité éloignée de l'annuité : signalée", () => {
    const s = computeLoanState(200000, 3, 300, 900, new Date(2001, 0, 1), 0, new Date(2010, 0, 1));
    expect(s.paymentMismatch).toBe(true);
    expect(computeLoanState(200000, 3, 300, 948, new Date(2001, 0, 1), 0, new Date(2010, 0, 1)).paymentMismatch).toBe(false);
  });
});

describe("L13 — mensualité inférieure ou égale aux intérêts", () => {
  it("100 000 à 6 %, mensualité 400 : drapeau insufficientPayment", () => {
    const s = computeLoanState(100000, 6, 240, 400, new Date(2026, 0, 1), 0, new Date(2026, 6, 1));
    expect(s.insufficientPayment).toBe(true);
    expect(computeLoanState(100000, 6, 240, 800, new Date(2026, 0, 1), 0, new Date(2026, 6, 1)).insufficientPayment).toBe(false);
  });
});

import { capitalGains, employerEquityTax } from "@/lib/tax/investments";

describe("H7 — avantage imposable et précompte de la fiche de paie : montants en EUR", () => {
  it("lot RSU en USD : 1 100 € saisis restent 1 100 € (pas de conversion par le taux USD)", () => {
    const tx: any[] = [{ id: "t1", date: "2026-03-10", instrumentId: "emp", ticker: "EMP", type: "achat", quantity: 10, amount: 0, currency: "USD",
      acquisitionType: "rsu_vest", fmvAtAcquisition: 120, taxableBenefit: 1100, payrollTaxWithheld: 500 }];
    const r = employerEquityTax([], 2026, tx, [], new Set(["emp"]), { EUR: 1, USD: 0.86 });
    expect(r.recognizedTotal).toBe(1100);
    expect(r.payrollWithheldTotal).toBe(500);
    // l'avantage brut estimé (valeur en USD) reste converti
    expect(r.lots[0].grossBenefit).toBeCloseTo(1200 * 0.86, 6);
  });
});

describe("M20 — vente supérieure à la quantité détenue : produit proportionnel", () => {
  it("10 détenues, 12 vendues pour 1 200 : gain sur 10 parts = 1 000 − base", () => {
    const tx: any[] = [
      { date: "2026-02-01", ticker: "X", type: "achat", quantity: 10, amount: 1000, currency: "EUR" },
      { date: "2026-05-01", ticker: "X", type: "vente", quantity: 12, amount: 1200, currency: "EUR" },
    ];
    const r = capitalGains([], 2026, tx, [], {}, { EUR: 1 });
    expect(r.sales).toHaveLength(1);
    expect(r.sales[0].gain).toBeCloseTo(0, 6);
  });
});
