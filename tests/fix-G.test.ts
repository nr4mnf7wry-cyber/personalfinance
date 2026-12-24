// Taxe sur les plus-values (loi du 6 avril 2026, texte adopté DOC 56 1244/008 = 1244/010) :
// FIFO, conversion au cours du jour de l'achat et de la réalisation, dates de début et de référence paramétrées.
import { describe, it, expect } from "vitest";
import { capitalGains } from "@/lib/tax/investments";
import type { TaxParam } from "@/lib/tax/params";
import { loadTaxParams } from "./helpers/taxParams";

const P = (key: string, value: number | null, unit = "eur", incomeYear = 2026): TaxParam =>
  ({ key, incomeYear, region: "", value, unit, label: key, sourceLabel: "test", sourceUrl: "x", checkedAt: "2026-12-25", status: "checked", note: null });
const base: TaxParam[] = [P("cgt.rate", 10, "percent"), P("cgt.exemption", 10000), P("cgt.exemption_max", 15000)];
const params: TaxParam[] = [...base, P("cgt.start_date", 20260101, "yyyymmdd"), P("cgt.reference_date", 20251231, "yyyymmdd")];
const today = { EUR: 1, USD: 0.86 };

// Exemple chiffré : deux achats à des prix et des cours USD différents, une vente partielle.
const usdTx = [
  { id: "b1", date: "2026-02-02", instrumentId: "U", ticker: "U", type: "achat", quantity: 10, amount: 1000, currency: "USD", fxRateToEur: 0.9 },
  { id: "b2", date: "2026-04-01", instrumentId: "U", ticker: "U", type: "achat", quantity: 10, amount: 1500, currency: "USD", fxRateToEur: 0.8 },
  { id: "s1", date: "2026-09-01", instrumentId: "U", ticker: "U", type: "vente", quantity: 12, amount: 2400, currency: "USD", fxRateToEur: 0.85 },
];

describe("G — méthode FIFO (art. 102, § 1er, al. 4 CIR 92)", () => {
  it("les premières parts acquises sont les premières vendues (pas le coût moyen)", () => {
    const eur = usdTx.map((t) => ({ ...t, currency: "EUR", fxRateToEur: 1 }));
    const r = capitalGains(params, 2026, eur, [], {}, today) as any;
    // FIFO : 2 400 − (1 000 + 2 × 150) = 1 100 ; coût moyen : 2 400 − 12 × 125 = 900
    expect(r.net).toBeCloseTo(1100, 6);
    expect(r.method).toBe("fifo");
  });
});

describe("G — conversion au cours de l'achat et de la réalisation (art. 102, § 1er, al. 5 CIR 92)", () => {
  it("coût au cours du jour d'achat, produit au cours du jour de vente", () => {
    const r = capitalGains(params, 2026, usdTx, [], {}, today) as any;
    // coût = 1 000 × 0,90 + (2/10) × 1 500 × 0,80 = 1 140 ; produit = 2 400 × 0,85 = 2 040
    expect(r.net).toBeCloseTo(900, 6);
    expect(r.toVerify).toEqual([]);
  });
  it("taux historique absent : estimation au taux du jour, signalée « à vérifier »", () => {
    const tx = usdTx.map((t) => (t.id === "s1" ? { ...t, fxRateToEur: null } : t));
    const r = capitalGains(params, 2026, tx, [], {}, today) as any;
    expect(r.net).toBeCloseTo(2400 * 0.86 - 1140, 6);
    expect(r.toVerify.length).toBe(1);
    expect(r.toVerify[0]).toMatch(/taux du jour/);
  });
});

describe("G — titres acquis avant le début de la taxe (art. 102, § 4 CIR 92)", () => {
  const inst = [{ id: "A" }];
  it("lot d'avant 2026 : valeur au dernier cours de 2025 ; lot de 2026 : prix d'acquisition, en FIFO", () => {
    const tx = [
      { date: "2024-01-10", instrumentId: "A", ticker: "A", type: "achat", quantity: 10, amount: 1000, currency: "EUR" },
      { date: "2026-02-10", instrumentId: "A", ticker: "A", type: "achat", quantity: 10, amount: 2000, currency: "EUR" },
      { date: "2026-06-01", instrumentId: "A", ticker: "A", type: "vente", quantity: 15, amount: 3000, currency: "EUR" },
    ];
    const hist = { A: [{ date: "2025-12-31", price: 150, currency: "EUR", source: "market" }] } as any;
    const r = capitalGains(params, 2026, tx, inst, hist, today) as any;
    // 3 000 − (10 × 150 + 5 × 200) = 500
    expect(r.net).toBeCloseTo(500, 6);
  });
  it("cours antérieur au 31/12/2025 dans le mois : utilisé mais signalé « à vérifier »", () => {
    const tx = [
      { date: "2025-03-10", instrumentId: "A", ticker: "A", type: "achat", quantity: 1, amount: 100, currency: "EUR" },
      { date: "2026-03-10", instrumentId: "A", ticker: "A", type: "vente", quantity: 1, amount: 300, currency: "EUR" },
    ];
    const r = capitalGains(params, 2026, tx, inst, { A: [{ date: "2025-12-15", price: 120, currency: "EUR", source: "market" }] } as any, today) as any;
    expect(r.net).toBeCloseTo(180, 6);
    expect(r.toVerify.some((m: string) => /15\/12\/2025/.test(m))).toBe(true);
  });
});

describe("G — dates de la taxe lues dans les paramètres", () => {
  it("paramètres de dates absents : aucune estimation, raison « absent »", () => {
    const r = capitalGains(base, 2026, usdTx, [], {}, today) as any;
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/cgt\.(start_date|reference_date).*absent/);
    expect(r.sales).toEqual([]);
  });
  it("le fichier de paramètres contient les dates sourcées (texte adopté par la Chambre)", () => {
    const all = loadTaxParams();
    const start = all.find((p) => p.key === "cgt.start_date" && p.incomeYear === 2026);
    const ref = all.find((p) => p.key === "cgt.reference_date" && p.incomeYear === 2026);
    expect(start?.value).toBe(20260101);
    expect(ref?.value).toBe(20251231);
    expect(start?.sourceUrl).toMatch(/dekamer\.be|lachambre\.be/);
    expect(ref?.status).toBe("checked");
  });
});
