import { describe, it, expect } from "vitest";
import { allocate, driftFromTarget, concentrations } from "@/lib/finance/allocation";
import { annualFundCosts, feeDrag } from "@/lib/finance/costs";
import { holdings } from "@/lib/finance/metrics";
import { xirr, twr, annualize, cumulativeFromAnnual } from "@/lib/finance/performance";
import { computePerformance, realizedResults } from "@/lib/finance/portfolioPerformance";
import { priceAt, isStale, valueHolding, portfolioAt, pensionContributionsByYear, DEFAULT_STALE_DAYS } from "@/lib/finance/valuation";
import { getParam, pensionSavingsStatus, bestPensionRegime, deadline, TaxParam } from "@/lib/tax/params";

const now = new Date(2026, 11, 20);
const P = (date: string, price: number, currency = "EUR", source = "eodhd") => ({ date, price, currency, source });

describe("valorisation des fonds (VNI)", () => {
  const fund = { id: "f1", type: "fund", currency: "EUR", priceFrequency: "daily" };
  const pos = { key: "f1", ticker: "BE0123", currency: "EUR", quantity: 10, avgPrice: 100, cost: 1000 };
  it("VNI valide", () => {
    const v = valueHolding(pos, fund, [P("2026-12-18", 112)], { EUR: 1 }, now);
    expect(v.status).toBe("ok"); expect(v.valueEur).toBeCloseTo(1120); expect(v.price!.date).toBe("2026-12-18");
  });
  it("VNI absente : valeur indisponible, jamais remplacée", () => {
    const v = valueHolding(pos, fund, [], { EUR: 1 }, now);
    expect(v.status).toBe("missing_price"); expect(v.valueEur).toBeNull(); expect(v.reason).toBeTruthy();
  });
  it("VNI périmée : valeur affichée mais signalée", () => {
    const v = valueHolding(pos, fund, [P("2026-12-01", 110)], { EUR: 1 }, now);
    expect(v.status).toBe("stale"); expect(v.valueEur).toBeCloseTo(1100);
    expect(isStale(P("2026-12-16", 1), "live", now)).toBe(false); // 4 jours = seuil, pas encore périmé
    expect(isStale(P("2026-12-15", 1), "live", now)).toBe(true);
    expect(isStale(P("2026-12-15", 1), "daily", now)).toBe(false);
    expect(isStale(P("2026-12-01", 1), "daily", now, { ...DEFAULT_STALE_DAYS, daily: 30 })).toBe(false);
  });
  it("VNI en devise étrangère : conversion centralisée ; sans taux = indisponible", () => {
    const usd = { ...pos, currency: "USD" };
    expect(valueHolding(usd, { ...fund, currency: "USD" }, [P("2026-12-18", 50, "USD")], { EUR: 1, USD: 0.9 }, now).valueEur).toBeCloseTo(450);
    expect(valueHolding(usd, { ...fund, currency: "USD" }, [P("2026-12-18", 50, "USD")], { EUR: 1 }, now).status).toBe("missing_rate");
  });
  it("saisie manuelle prioritaire le même jour", () => {
    expect(priceAt([P("2026-12-18", 100, "EUR", "eodhd"), P("2026-12-18", 101, "EUR", "manual")], "2026-12-18")!.price).toBe(101);
  });
  it("assurance épargne-pension : valeur du contrat (relevé), pas un prix unitaire", () => {
    const ins = { id: "a1", type: "pension_insurance", currency: "EUR", priceFrequency: "manual" };
    const v = valueHolding({ ...pos, key: "a1", quantity: 3, cost: 3000 }, ins, [P("2026-10-01", 3180, "EUR", "statement")], { EUR: 1 }, now);
    expect(v.valueEur).toBe(3180); expect(v.status).toBe("ok");
  });
});

describe("reconstruction de la valeur historique", () => {
  const tx = [
    { date: "2026-01-05", ticker: "A", instrumentId: "A", type: "achat", quantity: 10, amount: 1000, currency: "EUR" },
    { date: "2026-06-05", ticker: "A", instrumentId: "A", type: "achat", quantity: 10, amount: 1200, currency: "EUR" },
  ];
  const inst = [{ id: "A", type: "etf", currency: "EUR", priceFrequency: "live" }];
  const hist = { A: [P("2026-01-05", 100), P("2026-03-31", 110), P("2026-06-30", 125), P("2026-12-18", 130)] };
  it("quantités et prix à la date demandée", () => {
    expect(portfolioAt(tx, inst, hist, { EUR: 1 }, new Date(2026, 2, 31)).marketValue).toBeCloseTo(1100);
    expect(portfolioAt(tx, inst, hist, { EUR: 1 }, new Date(2026, 5, 30)).marketValue).toBeCloseTo(2500);
    expect(portfolioAt(tx, inst, hist, { EUR: 1 }, new Date(2025, 11, 31)).positions).toHaveLength(0);
  });
});

describe("rendements", () => {
  it("XIRR : 1 000 → 1 100 en un an = 10 %", () => {
    expect(xirr([{ date: "2025-01-01", amount: -1000 }, { date: "2026-01-01", amount: 1100 }])!).toBeCloseTo(0.1, 4);
  });
  it("XIRR : versements multiples (valeur de référence)", () => {
    // 1000 au début, 1000 à mi-parcours, valeur finale 2150 après un an
    const r = xirr([{ date: "2025-01-01", amount: -1000 }, { date: "2025-07-02", amount: -1000 }, { date: "2026-01-01", amount: 2150 }])!;
    const check = -1000 * Math.pow(1 + r, 1) - 1000 * Math.pow(1 + r, 183 / 365) + 2150;
    expect(Math.abs(check)).toBeLessThan(1e-4);
    expect(r).toBeGreaterThan(0.09); expect(r).toBeLessThan(0.11);
  });
  it("XIRR indéfini sans flux de signes opposés", () => {
    expect(xirr([{ date: "2025-01-01", amount: -1000 }])).toBeNull();
  });
  it("TWR neutre vis-à-vis des flux", () => {
    // +10 % puis +10 %, avec un gros versement entre les deux : TWR = 21 %
    expect(twr([{ date: "a", valueBefore: 1000, inflow: 0 }, { date: "b", valueBefore: 1100, inflow: 10000 }, { date: "c", valueBefore: 12210, inflow: 0 }])!).toBeCloseTo(0.21, 10);
  });
  it("annualisation seulement au-delà d'un an", () => {
    expect(annualize(0.1, 200)).toBeNull();
    expect(annualize(0.21, 730)!).toBeCloseTo(0.1, 3);
    expect(cumulativeFromAnnual(0.1, 730)).toBeCloseTo(0.21, 3);
  });
});

describe("performance d'un portefeuille", () => {
  const inst = [{ id: "A", type: "etf", currency: "EUR", priceFrequency: "live" }];
  const tx = [
    { date: "2025-01-02", ticker: "A", instrumentId: "A", type: "achat", quantity: 10, amount: 1000, currency: "EUR", fees: 5, tob: 1.2 },
    { date: "2025-07-01", ticker: "A", instrumentId: "A", type: "vente", quantity: 5, amount: 600, currency: "EUR", fees: 5, tob: 0.72 },
  ];
  const hist = { A: [P("2025-01-01", 100), P("2025-06-30", 120), P("2026-12-18", 130)] };
  const perf = computePerformance({ transactions: tx, dividends: [{ date: "2025-09-01", instrumentId: "A", gross: 20, withholdingTax: 6, net: 14, currency: "EUR" }], instruments: inst, histories: hist, rates: { EUR: 1 }, start: null, end: new Date(2026, 11, 20) });
  // Valeur d'acquisition = prix payé + frais d'achat (capital propre) : le lot de 10 a coûté 1 006,20.
  it("résultat réalisé : par lot, frais d'achat et de vente déduits", () => {
    expect(realizedResults(tx, { EUR: 1 })[0].result!).toBeCloseTo(600 - 5.72 - 503.1);
    expect(perf.realized!).toBeCloseTo(91.18);
  });
  it("latent, coûts, dividendes, résultat de période cohérent", () => {
    expect(perf.endValue).toBeCloseTo(650);
    expect(perf.unrealized).toBeCloseTo(650 - 503.1);
    expect(perf.costs).toBeCloseTo(11.92);
    expect(perf.dividendsNet).toBe(14);
    expect(perf.withholding).toBe(6);
    // résultat = valeur finale − apports + retraits + revenus = réalisé + latent + dividendes (frais d'achat inclus dans le coût)
    expect(perf.periodResult!).toBeCloseTo(650 - 1006.2 + 594.28 + 14);
    expect(perf.periodResult!).toBeCloseTo(perf.realized! + perf.unrealized! + perf.dividendsNet);
  });
  it("XIRR et TWR calculés (> 1 an : annualisé)", () => {
    expect(perf.xirrAnnual).not.toBeNull();
    expect(perf.twrCumulative).not.toBeNull();
    expect(perf.twrAnnual).not.toBeNull();
    expect(perf.reasons).toEqual([]);
  });
  it("prix manquant : rendements indisponibles avec raison, pas de chiffre inventé", () => {
    const p = computePerformance({ transactions: tx, dividends: [], instruments: inst, histories: { A: [] }, rates: { EUR: 1 }, start: null, end: new Date(2026, 11, 20) });
    expect(p.xirrAnnual).toBeNull(); expect(p.periodResult).toBeNull(); expect(p.reasons.length).toBeGreaterThan(0);
  });
});

describe("coûts et allocation", () => {
  it("frais courants pondérés ; TER manquant signalé", () => {
    const c = annualFundCosts([{ key: "A", valueEur: 10000, ter: 0.2 }, { key: "B", valueEur: 5000, ter: 1.5 }, { key: "C", valueEur: 1000, ter: null }]);
    expect(c.totalEur).toBeCloseTo(95); expect(c.weightedTerPct!).toBeCloseTo(95 / 15000 * 100); expect(c.missingTer).toEqual(["C"]);
  });
  it("effet des frais : nul à TER 0, croissant avec le TER", () => {
    expect(feeDrag({ initial: 10000, monthly: 0, years: 10, grossReturnPct: 6, terPct: 0 }).cost).toBeCloseTo(0, 6);
    const d = feeDrag({ initial: 10000, monthly: 0, years: 10, grossReturnPct: 6, terPct: 1 });
    expect(d.withoutFees).toBeCloseTo(10000 * Math.pow(1.06, 10), 2);
    expect(d.withFees).toBeCloseTo(10000 * Math.pow(1.06 * 0.99, 10), 2);
  });
  it("répartition, écart à la cible, concentration", () => {
    const a = allocate([{ key: "A", valueEur: 7000, bucket: "Actions" }, { key: "B", valueEur: 3000, bucket: "Obligations" }]);
    expect(a[0]).toEqual({ bucket: "Actions", value: 7000, pct: 70 });
    const d = driftFromTarget(a, { Actions: 60, Obligations: 40 });
    expect(d.find((x) => x.bucket === "Actions")!.drift).toBeCloseTo(10);
    expect(d.find((x) => x.bucket === "Obligations")!.rebalance).toBeCloseTo(1000);
    expect(concentrations([{ key: "A", valueEur: 7000 }, { key: "B", valueEur: 3000 }], 50)).toEqual([{ key: "A", pct: 70 }]);
  });
});

describe("module fiscal (paramètres versionnés)", () => {
  const base = { region: "", unit: "eur", label: "", sourceLabel: "Wikifin", sourceUrl: "x", checkedAt: "2026-12-20", note: null };
  const params: TaxParam[] = [
    { ...base, key: "pension.ceiling_30", incomeYear: 2026, value: 1050, status: "checked" },
    { ...base, key: "pension.rate_30", incomeYear: 2026, value: 30, unit: "percent", status: "checked" },
    { ...base, key: "pension.ceiling_25", incomeYear: 2026, value: 1350, status: "checked" },
    { ...base, key: "pension.rate_25", incomeYear: 2026, value: 25, unit: "percent", status: "checked" },
    { ...base, key: "pension.deadline_mmdd", incomeYear: 2026, value: 1231, unit: "mmdd", status: "checked" },
    { ...base, key: "dividend.exemption", incomeYear: 2026, value: null, status: "to_check" },
  ];
  it("2026 : avantage, marge restante, dépassement", () => {
    const s = pensionSavingsStatus(params, 2026, 900, "30");
    expect(s.ok && s.remaining).toBe(150); expect(s.ok && s.estimatedBenefit).toBeCloseTo(270);
    const o = pensionSavingsStatus(params, 2026, 1100, "30");
    expect(o.ok && o.over).toBe(50); expect(o.ok && o.estimatedBenefit).toBeCloseTo(315);
  });
  it("choix du régime selon le montant versé", () => {
    expect(bestPensionRegime(params, 2026, 1050)!.regime).toBe("30");
    expect(bestPensionRegime(params, 2026, 1350)!.regime).toBe("25");
  });
  it("année absente : avertissement, jamais de reprise de l'année précédente", () => {
    const s = pensionSavingsStatus(params, 2027, 500, "30");
    expect(s.ok).toBe(false);
    expect(getParam(params, "pension.ceiling_30", 2027).ok).toBe(false);
  });
  it("valeur non vérifiée : refus explicite", () => {
    const r = getParam(params, "dividend.exemption", 2026);
    expect(r.ok).toBe(false);
  });
  it("date limite paramétrée", () => {
    expect(deadline(params, "pension.deadline_mmdd", 2026)!.toDateString()).toBe(new Date(2026, 11, 31).toDateString());
  });
  it("versements d'épargne-pension par année", () => {
    const c = pensionContributionsByYear([
      { date: "2025-12-15", ticker: "P", instrumentId: "P", type: "achat", quantity: 1, amount: 1050 },
      { date: "2026-03-01", ticker: "P", instrumentId: "P", type: "achat", quantity: 1, amount: 500 },
      { date: "2026-03-01", ticker: "X", instrumentId: "X", type: "achat", quantity: 1, amount: 9999 },
    ] as any, new Set(["P"]));
    expect(c).toEqual({ 2025: 1050, 2026: 500 });
  });
});
