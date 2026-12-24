import { describe, it, expect } from "vitest";
import { tobExpected, regulatedSavings, dividendExemption, capitalGains } from "@/lib/tax/investments";
import type { TaxParam } from "@/lib/tax/params";

const P = (key: string, value: number | null, incomeYear = 2026, status = "checked"): TaxParam =>
  ({ key, incomeYear, region: "", value, unit: "eur", label: key, sourceLabel: "Wikifin", sourceUrl: "x", checkedAt: "2026-12-20", status, note: null });
const params: TaxParam[] = [
  P("tob.low.rate", 0.12), P("tob.low.cap", 1300), P("tob.mid.rate", 0.35), P("tob.mid.cap", 1600), P("tob.high.rate", 1.32), P("tob.high.cap", 4000),
  P("savings.regulated_exemption", 1020), P("savings.regulated_wht_rate", 15),
  P("dividend.exemption", 833, 2025), P("dividend.wht_rate", 30, 2025), P("dividend.exemption", null, 2026, "to_check"), P("dividend.wht_rate", 30),
  P("cgt.rate", 10), P("cgt.exemption", 10000, 2026, "to_check"), P("cgt.exemption_max", 15000),
  P("cgt.start_date", 20260101), P("cgt.reference_date", 20251231),
];

describe("TOB (2026)", () => {
  it("taux par catégorie", () => {
    expect((tobExpected(params, 2026, 10000, "low") as any).value).toBeCloseTo(12);
    expect((tobExpected(params, 2026, 10000, "mid") as any).value).toBeCloseTo(35);
    expect((tobExpected(params, 2026, 10000, "high") as any).value).toBeCloseTo(132);
    expect((tobExpected(params, 2026, 10000, "none") as any).value).toBe(0);
  });
  it("plafonds par transaction", () => {
    expect((tobExpected(params, 2026, 2_000_000, "low") as any).value).toBe(1300);
    expect((tobExpected(params, 2026, 2_000_000, "mid") as any).value).toBe(1600);
    expect((tobExpected(params, 2026, 2_000_000, "high") as any).value).toBe(4000);
  });
  it("année sans paramètres : refus", () => { expect(tobExpected(params, 2027, 1000, "mid").ok).toBe(false); });
});

describe("Épargne réglementée (2026)", () => {
  const lines = [
    { incomeYear: 2026, holder: "Moi", isRegulated: true, grossInterest: 800, withholdingTax: 0, institution: "A" },
    { incomeYear: 2026, holder: "Moi", isRegulated: true, grossInterest: 400, withholdingTax: 27, institution: "B" },
    { incomeYear: 2026, holder: "Partenaire", isRegulated: true, grossInterest: 600, withholdingTax: 0, institution: "A" },
    { incomeYear: 2026, holder: "Moi", isRegulated: false, grossInterest: 999, withholdingTax: 300, institution: "C" },
    { incomeYear: 2025, holder: "Moi", isRegulated: true, grossInterest: 5000, withholdingTax: 0, institution: "A" },
  ];
  it("exonération par personne, comptes de plusieurs banques additionnés", () => {
    const r = regulatedSavings(params, 2026, lines) as any;
    const me = r.perHolder.find((h: any) => h.holder === "Moi");
    expect(me.gross).toBe(1200); expect(me.exempt).toBe(1020); expect(me.taxable).toBe(180); expect(me.expectedTax).toBeCloseTo(27);
    expect(r.perHolder.find((h: any) => h.holder === "Partenaire").taxable).toBe(0);
  });
  it("2025 : paramètres absents → refus explicite", () => { expect(regulatedSavings(params, 2025, lines).ok).toBe(false); });
});

describe("Dividendes", () => {
  const div = [
    { date: "2025-05-01", gross: 600, withholdingTax: 180, currency: "EUR", instrumentType: "share" },
    { date: "2025-06-01", gross: 400, withholdingTax: 120, currency: "EUR", instrumentType: "share" },
    { date: "2025-07-01", gross: 300, withholdingTax: 90, currency: "EUR", instrumentType: "etf" },
  ];
  it("2025 : actions seulement, plafonné à l'exonération", () => {
    const r = dividendExemption(params, 2025, div, { EUR: 1 }) as any;
    expect(r.totals.eligibleGross).toBe(1000); expect(r.totals.excludedCount).toBe(1);
    expect(r.recoverable).toBeCloseTo(833 * 0.3);
  });
  it("plafonné au précompte réellement retenu", () => {
    const r = dividendExemption(params, 2025, [{ date: "2025-05-01", gross: 500, withholdingTax: 50, currency: "EUR", instrumentType: "share" }], { EUR: 1 }) as any;
    expect(r.recoverable).toBe(50);
  });
  it("2026 : montant non vérifié → pas d'estimation, totaux quand même", () => {
    const r = dividendExemption(params, 2026, [{ date: "2026-05-01", gross: 100, withholdingTax: 30, currency: "EUR", instrumentType: "share" }], { EUR: 1 }) as any;
    expect(r.ok).toBe(false); expect(r.totals.gross).toBe(100);
  });
});

describe("Plus-values 2026", () => {
  const inst = [{ id: "A" }, { id: "B" }, { id: "P", isPensionSavings: true }];
  const hist = { A: [{ date: "2025-12-31", price: 150, currency: "EUR", source: "market" }], B: [] as any[] };
  it("valeur de référence au 31/12/2025, pas le prix d'achat historique", () => {
    const tx = [
      { date: "2024-01-10", instrumentId: "A", ticker: "A", type: "achat", quantity: 10, amount: 1000 },
      { date: "2026-06-01", instrumentId: "A", ticker: "A", type: "vente", quantity: 10, amount: 2000 },
    ];
    const r = capitalGains(params, 2026, tx, inst, hist, { EUR: 1 }) as any;
    expect(r.net).toBeCloseTo(500); // 2000 − 10 × 150
    expect(r.taxable).toBe(0); // sous l'exonération
  });
  it("titres achetés en 2026 : prix d'acquisition (frais inclus), pertes compensées dans l'année", () => {
    const tx = [
      { date: "2026-01-10", instrumentId: "A", ticker: "A", type: "achat", quantity: 100, amount: 10000, fees: 10 },
      { date: "2026-03-10", instrumentId: "A", ticker: "A", type: "vente", quantity: 100, amount: 40000, fees: 10 },
      { date: "2026-02-10", instrumentId: "B", ticker: "B", type: "achat", quantity: 10, amount: 5000 },
      { date: "2026-04-10", instrumentId: "B", ticker: "B", type: "vente", quantity: 10, amount: 3000 },
    ];
    const r = capitalGains(params, 2026, tx, inst, { A: [], B: [] }, { EUR: 1 }) as any;
    expect(r.gains).toBeCloseTo(29980); expect(r.losses).toBeCloseTo(2000); expect(r.net).toBeCloseTo(27980);
    expect(r.taxable).toBeCloseTo(17980); expect(r.estimatedTax).toBeCloseTo(1798);
  });
  it("cours du 31/12/2025 manquant : vente non estimée et signalée", () => {
    const tx = [
      { date: "2025-03-10", instrumentId: "B", ticker: "B", type: "achat", quantity: 1, amount: 100 },
      { date: "2026-03-10", instrumentId: "B", ticker: "B", type: "vente", quantity: 1, amount: 300 },
    ];
    const r = capitalGains(params, 2026, tx, inst, { B: [] }, { EUR: 1 }) as any;
    expect(r.unknownReference).toEqual(["B"]); expect(r.sales).toHaveLength(0);
  });
  it("épargne-pension exclue ; report d'exonération plafonné", () => {
    const tx = [{ date: "2026-01-10", instrumentId: "P", ticker: "P", type: "vente", quantity: 1, amount: 9999 }];
    expect((capitalGains(params, 2026, tx, inst, {}, { EUR: 1 }) as any).excluded).toEqual(["P"]);
    expect((capitalGains(params, 2026, [], inst, {}, { EUR: 1 }, 8000) as any).exemption).toBe(15000);
  });
  it("2025 : pas de taxe", () => { expect(capitalGains(params, 2025, [], inst, {}, { EUR: 1 }).ok).toBe(false); });
});
