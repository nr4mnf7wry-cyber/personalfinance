// Plus-value des actions de l'employeur mesurée sur l'argent réellement investi (brief §2.2).
import { describe, it, expect } from "vitest";
import { ownMoneyReturn, lotReturn, ownMoneyXirr } from "@/lib/finance/employerEquity";
import { buildLots } from "@/lib/finance/lots";

const R = { EUR: 1 };
const base = { ticker: "ACME", instrumentId: "ACME", type: "achat", currency: "EUR" };
const plan = { ...base, id: "p", date: "2025-01-02T10:00:00.000Z", quantity: 10, amount: 1000, acquisitionType: "plan_purchase", fmvAtAcquisition: 110 };
const match = { ...base, id: "m", date: "2025-01-02T11:00:00.000Z", quantity: 10, amount: 0, acquisitionType: "matching", fmvAtAcquisition: 110 };
const lots = (tx: any[]) => buildLots(tx, { before: new Date("2026-12-20") });

describe("plus-value sur l'argent propre", () => {
  it("exemple du brief : 1 000 € payés, 1 matching par action, valeur 2 400 € → +1 400 € = +140 %", () => {
    const r = ownMoneyReturn(lots([plan, match]).lots, 120, R);
    expect(r.value).toBe(2400); expect(r.ownPaid).toBe(1000); expect(r.gain).toBe(1400); expect(r.pct).toBeCloseTo(1.4, 10);
  });
  it("uniquement des actions de matching : gain en €, pas de %", () => {
    const r = ownMoneyReturn(lots([match]).lots, 120, R);
    expect(r.gain).toBe(1200); expect(r.pct).toBeNull(); expect(r.received).toBe(true);
  });
  it("lot par lot : acheté en % sur le prix payé ; matching « reçu gratuitement »", () => {
    const [lp, lm] = lots([plan, match]).lots;
    expect(lotReturn(lp, 120, R).pct).toBeCloseTo(0.2, 10);   // 1 200 / 1 000 − 1
    const m = lotReturn(lm, 120, R);
    expect(m.pct).toBeNull(); expect(m.gain).toBe(1200); expect(m.sinceReceipt).toBeCloseTo(120 / 110 - 1, 10); // mesure secondaire
  });
  it("vente partielle (FIFO) : l'argent propre restant suit les lots encore détenus", () => {
    const sale = { ...base, id: "s", date: "2026-06-01T10:00:00.000Z", type: "vente", quantity: 5, amount: 600 };
    const b = lots([plan, match, sale]);
    // FIFO : 5 actions du lot acheté vendues → reste 5 achetées (500 € payés) + 10 matching
    const r = ownMoneyReturn(b.lots, 120, R);
    expect(r.ownPaid).toBe(500); expect(r.value).toBe(1800); expect(r.gain).toBe(1300); expect(r.pct).toBeCloseTo(2.6, 10);
  });
  it("cours sous le prix d'origine : perte sur le lot acheté, mais la position reste positive grâce au matching", () => {
    const b = lots([plan, match]).lots;
    expect(lotReturn(b[0], 60, R).pct).toBeCloseTo(-0.4, 10);
    expect(ownMoneyReturn(b, 60, R).pct).toBeCloseTo(0.2, 10);  // 1 200 / 1 000 − 1
    expect(ownMoneyReturn(b, 40, R).pct).toBeCloseTo(-0.2, 10); // 800 / 1 000 − 1
  });
  it("XIRR sur l'argent propre : flux = paiements propres, valeur finale = tous les lots", () => {
    const b = lots([plan, match]);
    const x = ownMoneyXirr(b.lots, b.sales, 120, R, new Date("2026-01-02T10:00:00.000Z"));
    expect(x).toBeCloseTo(1.4, 2); // 1 000 → 2 400 en un an
  });
});
