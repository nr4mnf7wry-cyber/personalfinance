// Filet de sécurité avant refonte : modules du domaine encore sans test.
import { describe, test, expect } from "vitest";
import { wealthChange, wealthStatus } from "@/lib/finance/wealthKpi";
import { buildAppData, withLinkedData, budgetNetIncome } from "@/lib/tax/appData";
import { companyCarBenefit } from "@/lib/tax/benefits";
import { emptyProfile } from "@/lib/tax/profile";
import { loadTaxParams } from "./helpers/taxParams";

const params = loadTaxParams();

describe("données reprises pour la fiche fiscale", () => {
  const snap = {
    transactions: [
      { id: "t1", date: "2026-03-10", instrumentId: "p", ticker: "PSF", type: "achat", quantity: 1, amount: 900, currency: "EUR", tob: 0 },
      { id: "t2", date: "2026-05-10", instrumentId: "e", ticker: "ETF", type: "achat", quantity: 2, amount: 1000, currency: "EUR", tob: 1.2 },
    ],
    instruments: [{ id: "p", isPensionSavings: true, type: "pension_fund" }, { id: "e", type: "etf", tobClass: "low" }],
    dividends: [{ date: "2026-06-01", instrumentId: "e", gross: 10, withholdingTax: 3, currency: "EUR" }],
    histories: {}, rates: { EUR: 1 },
    debts: [{ id: "d1", name: "Prêt", type: "house", startDate: "2025-12-01", amount: 120000, interestRatePct: 2.4, durationMonths: 240, monthlyPayment: 630 }],
    entries: [{ year: 2026, month: 1, group: "revenus", category: "Salaire", amount: 3000 }, { year: 2026, month: 1, group: "fixes", category: "Loyer", amount: 900 }],
    employer: { instrumentIds: new Set<string>() }, listedMarketValue: 2100, listedInvestedCapital: 1900,
  };
  const app = buildAppData(snap as any, [{ incomeYear: 2026, holder: "Moi", isRegulated: true, grossInterest: 1100, withholdingTax: 12, institution: "X" }], params, 2026);
  test("épargne-pension, TOB, intérêts, dividendes, budget", () => {
    expect(app.pensionSavingsFromInvestments).toBe(900);
    expect(app.tob!.paid).toBeCloseTo(1.2);
    expect(app.tobByMonth[4]).toBeCloseTo(1.2);
    expect(app.regulatedInterest[0].taxable).toBeCloseTo(80);
    expect(app.dividends!.withheld).toBe(3);
    expect(app.dividends!.recoverable).toBe(0); // fonds/ETF : pas d'exonération
    expect(app.expensesByCategory.Loyer).toBe(900);
    expect(app.unrealizedGain).toBe(200);
    expect(budgetNetIncome(snap.entries, 2026)).toEqual({ total: 3000, months: 1 });
  });
  test("intérêts d'emprunt de l'année (échéancier théorique) repris dans le profil", () => {
    const loan = app.loans[0];
    expect(loan.interest).toBeGreaterThan(2500); expect(loan.interest).toBeLessThan(2900);
    const p = emptyProfile(); p.mortgages.push({ label: "Prêt", debtId: "d1", propertyIndex: null, contractYear: 2025, interestPaid: null, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null });
    const l = withLinkedData(p, app);
    expect(l.profile.mortgages[0].interestPaid).toBeCloseTo(loan.interest, 1);
    expect(l.linked.has("m0.interest")).toBe(true);
    expect(p.mortgages[0].interestPaid).toBeNull(); // le profil d'origine n'est pas modifié
  });
});

describe("avantage voiture de société", () => {
  test("formule paramétrée et minimum", () => {
    // 40 000 × 100 % × 6/7 × (5,5 + (120 − 71) × 0,1) % = 3 565,71
    const r = companyCarBenefit(params, 2026, { catalogueValue: 40000, firstRegistration: "2026-01-15", co2: 120, fuel: "petrol", ownContribution: 0 });
    expect(r.ok && r.value).toBeCloseTo(3565.71, 1);
    const ev = companyCarBenefit(params, 2026, { catalogueValue: 30000, firstRegistration: "2026-01-15", co2: null, fuel: "electric", ownContribution: 0 });
    expect(ev.ok && ev.value).toBe(1690); // 30 000 × 6/7 × 4 % = 1 028,57 < minimum
    expect(companyCarBenefit(params, 2026, { catalogueValue: null, firstRegistration: null, co2: null, fuel: null, ownContribution: null }).ok).toBe(false);
  });
});

describe("indicateur patrimoine", () => {
  test("variation non calculée sans solde ; calculée sinon", () => {
    const base = { referenceDate: new Date(2026, 10, 30), liquidBalance: null, totalWealth: 1000, includeUnvested: false, employer: { unvestedValue: 0 }, netWorthAt: () => ({ value: 900, complete: true, reason: null }) };
    expect(wealthChange(base).abs).toBeNull();
    const c = wealthChange({ ...base, liquidBalance: 100 });
    expect(c.abs).toBe(100); expect(c.pct).toBeCloseTo(11.11, 1);
    expect(wealthStatus({ marketValueInfo: { excluded: [], unpriced: [], stale: [] } })).toBeUndefined();
    expect(wealthStatus({ marketValueInfo: { excluded: [], unpriced: ["x"], stale: [] } })).toEqual({ status: "check" });
  });
});
