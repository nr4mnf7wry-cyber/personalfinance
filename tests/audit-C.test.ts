// Tests de non-régression de l'audit (lot C) : prêts, fiscalité des placements, paramètres, taux de change historiques.
import * as ReactNS from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { Limits } from "@/components/tax/TaxDetail";
import { computeMonthTotals, investmentCashFlowEur } from "@/lib/finance/aggregate";
import { computeLoanState, loanStateAt } from "@/lib/finance/loan";
import { debtRemaining } from "@/lib/finance/metrics";
import { eurAmountOf, fetchEcbRateToEur, fillFxRates } from "@/lib/fx/historical";
import { buildAppData } from "@/lib/tax/appData";
import { computeTax, emptyAppData } from "@/lib/tax/engine";
import { capitalGains, employerEquityTax, tobClassLabel } from "@/lib/tax/investments";
import { findOpportunities } from "@/lib/tax/opportunities";
import { emptyProfile } from "@/lib/tax/profile";
import { loadTaxParams } from "./helpers/taxParams";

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
    // dates de la taxe (paramètres) seulement
    const r = capitalGains(loadTaxParams().filter((p) => p.key === "cgt.start_date" || p.key === "cgt.reference_date"), 2026, tx, [], {}, { EUR: 1 });
    expect(r.sales).toHaveLength(1);
    expect(r.sales[0].gain).toBeCloseTo(0, 6);
  });
});

const taxParams = loadTaxParams();
function single50k() {
  const p = emptyProfile();
  p.region = "VL"; p.municipality = "Gand"; p.municipalRate = 7; p.marital = "single"; p.propertiesConfirmed = true;
  p.persons[0].birthYear = 1985;
  Object.assign(p.persons[0].employee!, { grossTaxable: 50000, socialContrib: 6535, withholding: 11000, monthsCovered: 12 });
  return p;
}

describe("M15 — données fiscales écartées sans signal", () => {
  const interest = [{ incomeYear: 2026, holder: "Moi", isRegulated: true, grossInterest: 1500, withholdingTax: 72, institution: "Banque" }];
  it("paramètre de l'épargne réglementée absent : ligne « manquant » et paramètre listé", () => {
    const params = taxParams.filter((p) => !p.key.startsWith("savings.regulated"));
    const a = buildAppData(snap(), interest, params, 2026);
    const r = computeTax(single50k(), params, 2026, a);
    const line = r.lines.find((l) => l.id.startsWith("regint"));
    expect(line?.status).toBe("manquant");
    expect(r.missingParams).toContain("savings.regulated_exemption");
    expect(r.complete).toBe(false);
  });
  it("plus-values : vente sans cours de référence au 31/12/2025 → ligne « a_verifier », résultat incomplet", () => {
    const tx = [
      { date: "2025-03-01", ticker: "X", instrumentId: "x", type: "achat", quantity: 10, amount: 1000, currency: "EUR" },
      { date: "2026-05-01", ticker: "X", instrumentId: "x", type: "vente", quantity: 10, amount: 30000, currency: "EUR" },
    ];
    const a = buildAppData(snap({ transactions: tx, instruments: [{ id: "x", name: "X" }] }), [], taxParams, 2026);
    expect(a.cgt?.incomplete?.length).toBeGreaterThan(0);
    const r = computeTax(single50k(), taxParams, 2026, a);
    expect(r.lines.find((l) => l.id === "cgt")?.status).toBe("a_verifier");
    expect(r.complete).toBe(false);
  });
  it("réduction d'impôt dont le paramètre manque : estimation incomplète", () => {
    const p = single50k(); p.persons[0].deductions.donations = 500;
    const params = taxParams.filter((x) => !x.key.startsWith("gifts."));
    const r = computeTax(p, params, 2026, emptyAppData());
    expect(r.lines.find((l) => l.id.startsWith("gifts"))?.amount).toBeNull();
    expect(r.complete).toBe(false);
  });
});

describe("L10 — exercice d'imposition = année de revenus sélectionnée + 1", () => {
  it("revenus 2024 → exercice 2025", () => {
    (globalThis as any).React = ReactNS; // JSX classique (tsconfig « preserve »)
    const html = renderToStaticMarkup(ReactNS.createElement(Limits as any, { year: 2024 }));
    expect(html).toContain("exercice 2025");
  });
});

describe("M17 — règles fiscales lues dans les paramètres", () => {
  const withHome = (contractYear: number) => {
    const p = single50k();
    p.properties = [{ label: "Maison", use: "own_home", region: "VL", cadastralIncome: null, sharePct: 100, rentReceived: null, provincialOpc: null, municipalOpc: null, propertyTaxReal: 800 }];
    p.mortgages = [{ label: "Prêt", debtId: null, propertyIndex: 0, contractYear, interestPaid: null, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null }];
    return p;
  };
  const setParam = (key: string, value: number | null) => taxParams.map((x) => (x.key === key ? { ...x, value } : x));
  it("bonus logement flamand : la date de fin vient du paramètre vl.woonbonus.end_year", () => {
    const def = computeTax(withHome(2019), taxParams, 2026, emptyAppData()).lines.find((l) => l.id === "wb0");
    expect(def?.status).toBe("manquant");
    expect(def?.params.map((x) => x.key)).toContain("vl.woonbonus.end_year");
    const moved = computeTax(withHome(2020), setParam("vl.woonbonus.end_year", 2021), 2026, emptyAppData()).lines.find((l) => l.id === "wb0");
    expect(moved?.label).toContain("Bonus logement flamand");
  });
  it("bonus logement flamand : paramètre absent → ligne « manquant », jamais « pas d'avantage »", () => {
    const r = computeTax(withHome(2022), taxParams.filter((x) => x.key !== "vl.woonbonus.end_year"), 2026, emptyAppData());
    const l = r.lines.find((x) => x.id === "wb0");
    expect(l?.status).toBe("manquant");
    expect(r.missingParams).toContain("vl.woonbonus.end_year");
  });
  it("titres-services : l'avertissement cite l'année de revenus calculée", () => {
    const p = single50k(); p.persons[0].deductions.serviceVouchers = 500;
    const r = computeTax(p, taxParams.filter((x) => !x.key.includes("servicevouchers")), 2027, emptyAppData());
    const w = r.warnings.find((x) => x.text.startsWith("Titres-services"));
    expect(w?.text).toContain("2027");
    expect(w?.text).not.toContain("2026");
  });
  it("frais de garde : l'âge limite vient du paramètre childcare.max_age", () => {
    const p = single50k();
    p.dependants = [{ kind: "child", label: "A", birthYear: 2013, disabled: null, coParenting: null, netResources: null, childcareDays: null, childcarePaid: null }];
    const base = computeTax(p, taxParams, 2026, emptyAppData());
    expect(findOpportunities(p, taxParams, 2026, emptyAppData(), base).some((o) => o.key === "childcare")).toBe(true);
    const lowered = setParam("childcare.max_age", 12);
    const o = findOpportunities(p, lowered, 2026, emptyAppData(), computeTax(p, lowered, 2026, emptyAppData()));
    expect(o.some((x) => x.key === "childcare")).toBe(false);
  });
  it("libellés TOB construits à partir des paramètres tob.*.rate", () => {
    expect(tobClassLabel("mid", setParam("tob.mid.rate", 0.4), 2026)).toMatch(/^0,4 %/);
    expect(tobClassLabel("mid")).not.toMatch(/%/);
  });
});

describe("H11 — taux BCE du jour de la transaction (fxRateToEur)", () => {
  const today = { EUR: 1, USD: 0.8 };
  it("eurAmountOf : taux historique s'il existe, sinon taux du jour, et dit lequel", () => {
    expect(eurAmountOf({ amount: 1000, currency: "USD", fxRateToEur: 0.95 }, today)).toEqual({ value: 950, source: "historical" });
    expect(eurAmountOf({ amount: 1000, currency: "USD", fxRateToEur: null }, today)).toEqual({ value: 800, source: "today" });
    expect(eurAmountOf({ amount: 1000, currency: "GBP" }, today)).toEqual({ value: null, source: "missing" });
    expect(eurAmountOf({ amount: 10, currency: "EUR" }, {})).toEqual({ value: 10, source: "historical" });
  });
  it("épargne d'un mois passé : montant investi au taux du jour de l'achat (ne bouge plus avec le dollar)", () => {
    const tx: any[] = [{ date: "2026-03-10", amount: 1000, currency: "USD", type: "achat", fxRateToEur: 0.95 }];
    const [t] = computeMonthTotals([], [{ year: 2026, month: 3, startBalance: 5000, endBalance: 4050 }], tx, today);
    expect(t.netInvested).toBeCloseTo(950, 6);
    expect(t.epargne).toBeCloseTo(0, 6);
  });
  it("contrôle mensuel : sortie de compte d'une transaction au taux historique", () => {
    const t = { type: "achat", amount: 1000, fees: 10, tob: 3.5, otherTaxes: 0, currency: "USD", fxRateToEur: 0.95 };
    expect(investmentCashFlowEur(t, today)).toBeCloseTo(1013.5 * 0.95, 6);
    expect(investmentCashFlowEur({ ...t, type: "vente", fxRateToEur: null }, today)).toBeCloseTo(-(1000 - 13.5) * 0.8, 6);
  });
  it("taux BCE à une date : EUR = 1 sans appel ; échec → null (aucune valeur de repli)", async () => {
    let calls = 0;
    const ok = async (url: string) => { calls++; expect(url).toBe("https://api.frankfurter.app/2026-03-10?from=USD&to=EUR"); return { ok: true, json: async () => ({ rates: { EUR: 0.9312 } }) } as any; };
    expect(await fetchEcbRateToEur("EUR", "2026-03-10", ok)).toBe(1);
    expect(calls).toBe(0);
    expect(await fetchEcbRateToEur("usd", "2026-03-10", ok)).toBe(0.9312);
    expect(await fetchEcbRateToEur("USD", "2026-03-10", async () => { throw new Error("réseau"); })).toBeNull();
    expect(await fetchEcbRateToEur("USD", "2026-03-10", async () => ({ ok: false }) as any)).toBeNull();
    expect(await fetchEcbRateToEur("US D", "2026-03-10", ok)).toBeNull();
  });
  it("rattrapage : un appel par devise et par jour, lignes sans taux laissées à null", async () => {
    const rows = [
      { id: "a", currency: "USD", date: new Date("2026-03-10T11:00:00Z") },
      { id: "b", currency: "USD", date: new Date("2026-03-10T11:00:00Z") },
      { id: "c", currency: "EUR", date: new Date("2026-03-11T11:00:00Z") },
      { id: "d", currency: "GBP", date: new Date("2026-03-12T11:00:00Z") },
    ];
    const seen: string[] = [];
    const out = await fillFxRates(rows, async (cur, day) => { seen.push(`${cur}@${day}`); return cur === "USD" ? 0.93 : cur === "EUR" ? 1 : null; });
    expect(seen.sort()).toEqual(["EUR@2026-03-11", "GBP@2026-03-12", "USD@2026-03-10"]);
    expect(out).toEqual([{ id: "a", fxRateToEur: 0.93 }, { id: "b", fxRateToEur: 0.93 }, { id: "c", fxRateToEur: 1 }]);
  });
});
