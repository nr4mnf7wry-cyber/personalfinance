import { readFileSync } from "fs";
import { describe, it, expect } from "vitest";
import { computeMonthTotals } from "@/lib/finance/aggregate";
import { employerEquitySummary, capitalSplit } from "@/lib/finance/employerEquity";
import { buildLots, lotParts } from "@/lib/finance/lots";
import { holdings, investedCapital } from "@/lib/finance/metrics";
import { computePerformance } from "@/lib/finance/portfolioPerformance";
import { capitalGains, employerEquityTax } from "@/lib/tax/investments";
import { loadTaxParams } from "./helpers/taxParams";

const P = (date: string, price: number) => ({ date, price, currency: "EUR", source: "market" });
const inst = [{ id: "ACME", type: "share", currency: "EUR", priceFrequency: "live", name: "Acme", isEmployer: true }];
const buy = { id: "b1", date: "2025-01-02T12:00:00.000Z", ticker: "ACME", instrumentId: "ACME", type: "achat", quantity: 10, amount: 1000, currency: "EUR", acquisitionType: "plan_purchase", fmvAtAcquisition: 100 };
const match = { id: "m1", date: "2025-01-02T12:00:00.000Z", ticker: "ACME", instrumentId: "ACME", type: "achat", quantity: 10, amount: 0, currency: "EUR", acquisitionType: "matching", fmvAtAcquisition: 100 };

describe("actions de l'employeur : définitions", () => {
  it("un lot de matching payé 0 € n'augmente pas le capital propre investi", () => {
    const [p] = holdings([buy, match]);
    expect(p.own).toBe(1000);
    expect(p.employer).toBe(1000);
    expect(p.cost).toBe(2000); // valeur d'acquisition (base « prix d'acquisition » du patrimoine net)
    expect(lotParts(match).own).toBe(0);
  });

  it("patrimoine : lots acquis inclus, lots non acquis exclus par défaut (valeur indicative à part)", () => {
    const unvested = { id: "r1", date: "2099-03-01T00:00:00.000Z", grantDate: "2025-03-01", ticker: "ACME", instrumentId: "ACME", type: "achat", quantity: 5, amount: 0, currency: "EUR", acquisitionType: "rsu_vest", fmvAtAcquisition: null };
    const tx = [buy, match, unvested];
    expect(holdings(tx)[0].quantity).toBe(20);
    expect(investedCapital(holdings(tx), { EUR: 1 }).total).toBe(2000);
    const s = employerEquitySummary({ transactions: tx, instruments: inst, histories: { ACME: [P("2026-12-18", 130)] }, rates: { EUR: 1 }, at: new Date("2026-12-20") });
    expect(s.vestedValue).toBe(20 * 130);
    expect(s.unvestedValue).toBe(5 * 130);
    expect(s.timeline[0]).toMatchObject({ kind: "vesting", quantity: 5 });
    // lot perdu : ni détenu ni non acquis
    const lost = employerEquitySummary({ transactions: [buy, { ...unvested, lotStatus: "forfeited" }], instruments: inst, histories: { ACME: [P("2026-12-18", 130)] }, rates: { EUR: 1 }, at: new Date("2026-12-20") });
    expect(lost.unvestedValue).toBe(0);
  });

  it("rendement du capital propre (XIRR) vs rendement des placements (TWR) : résultats explicables", () => {
    // 10 actions payées 1 000 € + 10 offertes (valeur 1 000 €) ; le cours reste à 100 € pendant un an
    const hist = { ACME: [P("2025-01-01", 100), P("2026-01-02", 100)] };
    const perf = computePerformance({ transactions: [buy, match], dividends: [], instruments: inst, histories: hist, rates: { EUR: 1 }, start: null, end: new Date("2026-01-02T12:00:00Z") });
    expect(perf.contributions).toBe(1000);           // votre argent
    expect(perf.employerContributions).toBe(1000);   // apport de l'employeur, à part
    expect(perf.twrCumulative!).toBeCloseTo(0, 6);   // le cours n'a pas bougé : 0 %
    expect(perf.xirrAnnual!).toBeCloseTo(1, 2);      // 1 000 € payés valent 2 000 € un an plus tard : +100 %
    expect(perf.periodResult!).toBeCloseTo(1000);    // le gain = les actions offertes
  });

  it("l'épargne du mois ne change pas quand des actions de l'employeur sont reçues", () => {
    const entries = [{ year: 2025, month: 1, group: "revenus" as const, category: "Salaire", amount: 3000 }];
    const balances = [{ year: 2025, month: 1, startBalance: 1000, endBalance: 1500 }];
    const without = computeMonthTotals(entries, balances, [], { EUR: 1 })[0];
    const withMatch = computeMonthTotals(entries, balances, [match, { ...match, id: "f1", acquisitionType: "free_grant" }], { EUR: 1 })[0];
    expect(withMatch.epargne).toBe(without.epargne);
    expect(withMatch.netInvested).toBe(0);
    expect(withMatch.employerEquity).toBe(2000); // affiché à part : « Actions reçues de l'employeur »
  });

  it("résultat réalisé lot par lot sur une vente partielle (FIFO)", () => {
    const sell = { id: "s1", date: "2025-06-01T12:00:00.000Z", ticker: "ACME", instrumentId: "ACME", type: "vente", quantity: 12, amount: 1800, currency: "EUR", fees: 10 };
    const m2 = { ...match, id: "m2", date: "2025-02-01T12:00:00.000Z", quantity: 5, fmvAtAcquisition: 120 };
    const { sales, lots } = buildLots([{ ...buy, acquisitionType: "purchase" }, m2, sell]);
    expect(sales[0].consumed.map((c) => [c.lotId, c.quantity])).toEqual([["b1", 10], ["m2", 2]]);
    // 1 790 net − (1 000 + 2 × 120)
    expect(sales[0].result).toBeCloseTo(1790 - 1240);
    expect(lots.find((l) => l.id === "m2")!.remaining).toBe(3);
    // LIFO si l'instrument l'exige
    const lifo = buildLots([{ ...buy, acquisitionType: "purchase" }, m2, sell], { methods: { ACME: "lifo" } }).sales[0];
    expect(lifo.consumed.map((c) => [c.lotId, c.quantity])).toEqual([["m2", 5], ["b1", 7]]);
  });

  it("paramètres fiscaux absents : avertissement, aucune estimation silencieuse", () => {
    const locked = { ...match, lockUntil: "2028-01-02T12:00:00.000Z", benefitTaxYear: 2025 };
    const r = employerEquityTax([], 2025, [locked], [], new Set(["ACME"]), { EUR: 1 });
    expect(r.lots[0].estimate).toBeNull();
    expect(r.lots[0].estimateReason).toMatch(/absent/);
    const sale = { id: "s", date: "2026-03-01T12:00:00.000Z", ticker: "ACME", instrumentId: "ACME", type: "vente", quantity: 5, amount: 700, currency: "EUR" };
    // lot reçu en 2026 (après la date de référence du 31/12/2025)
    const cgtDates = loadTaxParams().filter((p) => p.key === "cgt.start_date" || p.key === "cgt.reference_date");
    const cgt = capitalGains(cgtDates, 2026, [{ ...match, date: "2026-01-10T12:00:00.000Z" }, sale], inst, {}, { EUR: 1 });
    expect(cgt.employerBasisUnknown).toEqual(["ACME"]);
    expect(cgt.sales).toEqual([]);
  });

  it("avantage imposable : montant de la fiche de paie prioritaire, sinon estimation avec décote paramétrée", () => {
    const params = [
      { key: "employer.lockup_discount_pct", incomeYear: 2025, region: "", value: 16.67, unit: "percent", label: "x", sourceLabel: "s", sourceUrl: "u", checkedAt: "2026-12-20", status: "to_check" },
      { key: "employer.lockup_min_years", incomeYear: 2025, region: "", value: 2, unit: "years", label: "x", sourceLabel: "s", sourceUrl: "u", checkedAt: "2026-12-20", status: "to_check" },
    ];
    const locked = { ...match, lockUntil: "2027-01-03T12:00:00.000Z" };
    const r = employerEquityTax(params, 2025, [locked, { ...match, id: "m9", taxableBenefit: 900, payrollTaxWithheld: 400 }], [], new Set(["ACME"]), { EUR: 1 });
    expect(r.lots[0].estimate!).toBeCloseTo(1000 * (1 - 0.1667));
    expect(r.lots[1].recognized).toBe(900);
    expect(r.lots[1].estimate).toBeNull();
    expect(r.payrollWithheldTotal).toBe(400);
  });

  it("répartition : capital propre · apport employeur · gain de marché", () => {
    const split = capitalSplit(holdings([buy, match]), 2600, { EUR: 1 });
    expect(split).toMatchObject({ own: 1000, employer: 1000, reinvested: 0, gain: 600 });
  });

  it("migration : les transactions existantes deviennent des achats, inchangés", () => {
    const sql = readFileSync("prisma/migrations/20261220190000_employer_equity/migration.sql", "utf8");
    expect(sql).toMatch(/"acquisitionType" TEXT NOT NULL DEFAULT 'purchase'/);
    const legacy = { date: "2025-01-02", ticker: "X", type: "achat", quantity: 2, amount: 200, currency: "EUR" };
    expect(lotParts(legacy)).toEqual({ own: 200, employer: 0, reinvested: 0 });
    expect(holdings([legacy])[0].cost).toBe(200);
  });
});
