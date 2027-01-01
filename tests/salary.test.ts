// Salaire mensuel → ONSS, précompte estimé, rapprochement. Paramètres de test explicites (jamais les valeurs réelles devinées).
import { describe, test, expect } from "vitest";
import type { TaxParam } from "@/lib/tax/params";
import { estimateLine, yearToDate, theoreticalWithholding, categorySuggestions, linkedCategoryTotals, type SalaryLine } from "@/lib/tax/salary";

const P = (key: string, value: number | null): TaxParam => ({ key, incomeYear: 2026, region: "", value, unit: "", label: key, sourceLabel: "test", sourceUrl: "", checkedAt: null, status: "to_check" });
const base = [P("ssc.employee.rate", 13.07)];
const line = (o: Partial<SalaryLine>): SalaryLine => ({ id: "x", month: 1, person: 0, kind: "normal", gross: 4000, net: 2600, benefitsInKind: null, payslip: null, useEstimate: false, ...o });

describe("estimation mensuelle", () => {
  test("ONSS et précompte déduit du brut et du net", () => {
    const r = estimateLine(line({}), base, 2026);
    expect(r.onss).toBe(522.8);          // 4 000 × 13,07 %
    expect(r.taxable).toBe(3477.2);      // 4 000 − 522,80
    expect(r.withholding).toBe(877.2);   // 4 000 − 522,80 − 2 600 (inclut la CSSS)
    expect(r.includesCsss).toBe(true); expect(r.status).toBe("Estimé"); expect(r.countsAsPaid).toBe(false);
  });
  test("barème du précompte absent : pas de contrôle théorique, aucun écart inventé", () => {
    const r = estimateLine(line({}), [...base, P("pp.rate1", null)], 2026);
    expect(r.theoretical).toBeNull(); expect(r.theoreticalMissing.length).toBeGreaterThan(0); expect(r.gap).toBeNull(); expect(r.unexplained).toBe(false);
  });
  test("écart non expliqué au-delà de la tolérance (barème de test)", () => {
    const pp = [P("pp.profcosts.rate", 30), P("pp.profcosts.max", 6000), P("pp.bracket1.upper", 15000), P("pp.bracket2.upper", 27000), P("pp.bracket3.upper", 47000),
      P("pp.rate1", 25), P("pp.rate2", 40), P("pp.rate3", 45), P("pp.rate4", 50), P("pp.base_reduction", 2800)];
    // annuel 41 726,40 ; frais min(12 517,92 ; 6 000) = 6 000 → 35 726,40 ; impôt 3 750 + 4 800 + 8 726,40×45 % = 12 476,88 ; −2 800 → 9 676,88 / 12 = 806,41
    expect(theoreticalWithholding(line({}), [...base, ...pp], 2026).value).toBe(806.41);
    const r = estimateLine(line({}), [...base, ...pp], 2026);
    expect(r.gap).toBe(70.79); expect(r.unexplained).toBe(true);
  });
  test("fiche de paie : statut Réel, compte comme payé", () => {
    const r = estimateLine(line({ payslip: { onss: 522.8, withholding: 790, csss: 30, otherDeductions: 57.2, netAllowances: 0, benefitsInKind: 0 } }), base, 2026);
    expect(r.status).toBe("Réel"); expect(r.withholdingBadge).toBe("Fiche de paie"); expect(r.countsAsPaid).toBe(true);
  });
  test("pécule de vacances sans fiche : À vérifier (ONSS non estimée)", () => {
    const r = estimateLine(line({ kind: "pecule" }), base, 2026);
    expect(r.onss).toBeNull(); expect(r.status).toBe("À vérifier");
  });
  test("ONSS sans paramètre de l'année : signalé, pas d'estimation", () => {
    const r = estimateLine(line({}), [], 2026);
    expect(r.onss).toBeNull(); expect(r.notes[0]).toMatch(/absent/);
  });
});

describe("cumul et catégories", () => {
  test("seules les estimations confirmées comptent dans le précompte payé", () => {
    const y = yearToDate([line({ id: "a", month: 1, useEstimate: true }), line({ id: "b", month: 2 })], base, 2026, 0);
    expect(y.monthsCovered).toBe(2); expect(y.gross).toBe(8000); expect(y.withholdingPaid).toBe(877.2); expect(y.unconfirmed).toBe(1);
  });
  test("suggestion de lien fiscal puis totaux liés", () => {
    const s = categorySuggestions([{ name: "Crèche", group: "fixes" }, { name: "Courses", group: "variables" }], {});
    expect(s.map((x) => x.link)).toEqual(["childcare"]);
    expect(categorySuggestions([{ name: "Crèche", group: "fixes" }], { "Crèche": "dismissed" })).toEqual([]);
    expect(linkedCategoryTotals([{ year: 2026, category: "Crèche", amount: 300 }, { year: 2026, category: "Crèche", amount: 300 }, { year: 2025, category: "Crèche", amount: 999 }], { "Crèche": "childcare" }, 2026))
      .toEqual({ childcare: { amount: 600, categories: ["Crèche"] } });
  });
});
