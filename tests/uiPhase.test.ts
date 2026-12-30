import { describe, it, expect } from "vitest";
import { parseAmount } from "@/components/ui/CurrencyInput";
import { suggestCategoryName, cleanupSuggestions, displayCategory } from "@/lib/budget/categoryNames";
import { spendingBreakdown } from "@/lib/finance/aggregate";
import { amortizationSchedule, simulatePrepayment } from "@/lib/finance/loan";
import { privateValueAt, liquidBalanceOfMonth } from "@/lib/finance/metrics";
import { computeRatios } from "@/lib/finance/ratios";
import { fillMonthGaps } from "@/lib/finance/series";
import { formatEur, formatPct, axisEuro } from "@/lib/format";
import { light, dark, viz } from "@/lib/tokens";

const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16))); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe("séries : trous explicites", () => {
  it("insère les mois manquants avec des valeurs vides, sans les sauter", () => {
    const out = fillMonthGaps([{ year: 2025, month: 11, v: 1 }, { year: 2026, month: 2, v: 4 }], (y, m) => ({ year: y, month: m, v: null as any }));
    expect(out.map((o) => `${o.year}-${o.month}:${o.v}`)).toEqual(["2025-11:1", "2025-12:null", "2026-1:null", "2026-2:4"]);
  });
});

describe("format fr-BE", () => {
  it("montants, signes, pourcentages, axes", () => {
    expect(formatEur(-0.001)).toBe(formatEur(0));
    expect(formatPct(2.345, 1, true)).toMatch(/^\+2,3\s%$/);
    expect(axisEuro(36000)).toBe("36\u202fk€");
  });
  it("saisie : vide ≠ 0, virgule et séparateurs acceptés", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("0")).toBe(0);
    expect(parseAmount("1 234,50")).toBe(1234.5);
    expect(parseAmount("1.234,50")).toBe(1234.5);
    expect(parseAmount("12abc")).toBe("invalid");
  });
});

describe("patrimoine à une date", () => {
  it("solde exact du mois, sans repli sur un mois antérieur", () => {
    const b = [{ year: 2026, month: 9, endBalance: 100 }, { year: 2026, month: 11, endBalance: 300 }];
    expect(liquidBalanceOfMonth(b, 2026, 11)).toBe(300);
    expect(liquidBalanceOfMonth(b, 2026, 10)).toBeNull();
  });
  it("non coté : ouvert à la date, valorisation ≤ date", () => {
    const list = [
      { amountInvested: 1000, startDate: "2026-01-01T00:00:00.000Z", valuations: [{ date: "2026-06-01T00:00:00.000Z", estimatedValue: 1200 }, { date: "2026-12-01T00:00:00.000Z", estimatedValue: 1500 }] },
      { amountInvested: 500, startDate: "2026-11-15T00:00:00.000Z" },
      { amountInvested: 700, startDate: "2025-01-01T00:00:00.000Z", closedAt: "2026-03-01T00:00:00.000Z" },
    ];
    // entre deux estimations : ligne droite (1200 le 1/6 → 1500 le 1/12), lib/finance/assets
    expect(privateValueAt(list, { EUR: 1 }, new Date("2026-06-01T00:00:00Z")).total).toBe(1200);
    expect(privateValueAt(list, { EUR: 1 }, new Date("2026-10-31T23:00:00Z")).total).toBeCloseTo(1200 + 300 * (152.958333 / 183), 2);
    expect(privateValueAt(list, { EUR: 1 }, new Date("2026-02-01T00:00:00Z")).total).toBeCloseTo(1000 + 200 * (31 / 151) + 700, 6);
  });
});

describe("jetons de design : contraste WCAG AA", () => {
  const texts = ["ink", "muted", "accent-strong", "positive", "negative", "warning", "info", "employer", "gray-400"];
  it.each([["clair", light], ["sombre (préparé)", dark]] as const)("textes ≥ 4,5:1 en mode %s", (_n, p) => {
    for (const t of texts) {
      expect(contrast(p[t], p.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p[t], p.canvas)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("séries de graphiques ≥ 3:1 sur blanc", () => {
    for (const c of viz) expect(contrast(c, "#ffffff")).toBeGreaterThanOrEqual(3);
  });
});


describe("dettes : échéancier et remboursement anticipé", () => {
  it("prêt à 0 % : intérêts nuls, fin au bout du capital / mensualité", () => {
    const rows = amortizationSchedule(7500, 0, 250, new Date(2027, 0, 1));
    expect(rows).toHaveLength(30);
    expect(rows.reduce((a, r) => a + r.interest, 0)).toBe(0);
  });
  it("remboursement anticipé : intérêts économisés positifs et fin avancée", () => {
    const sim = simulatePrepayment(100000, 3, 1000, 10000, new Date(2027, 0, 1));
    expect(sim.interestSaved).toBeGreaterThan(0);
    expect(sim.monthsSaved).toBeGreaterThan(0);
  });
});

describe("analyse : ratios et répartition", () => {
  const mt = [{ year: 2026, month: 11, revenus: 0, fixes: 900, variables: 300, epargne: null, netInvested: 0, depenses: 1200, net: -1200, savingsRate: null, hasBalances: false, employerEquity: 0, employerEquityIncomplete: false }];
  it("sans revenu : ratios non calculables (null), pas de 0 % « sain »", () => {
    const r = computeRatios(mt, [], []);
    expect(r.fixedToIncome).toBeNull();
    expect(r.housingRatio).toBeNull();
  });
  it("sans dépense de logement : ratio logement non applicable", () => {
    const r = computeRatios([{ ...mt[0], revenus: 3000 }], [{ year: 2026, month: 11, group: "fixes", category: "Assurance", amount: 50 }], [{ name: "Assurance", group: "fixes", isInvestment: false }]);
    expect(r.housingApplicable).toBe(false);
    expect(r.housingRatio).toBeNull();
  });
  it("répartition : une ligne par catégorie, triée, moyenne des 3 mois précédents", () => {
    const e = [
      { year: 2026, month: 11, group: "variables" as const, category: "Restaurants", amount: 150 },
      { year: 2026, month: 11, group: "variables" as const, category: "Restaurants", amount: 260 },
      { year: 2026, month: 11, group: "fixes" as const, category: "Loyer", amount: 900 },
      { year: 2026, month: 10, group: "variables" as const, category: "Restaurants", amount: 100 },
      { year: 2026, month: 10, group: "fixes" as const, category: "Loyer", amount: 900 },
    ];
    const rows = spendingBreakdown(e, [{ name: "Loisirs", group: "variables" }], 2026, 11);
    expect(rows.map((r) => r.category)).toEqual(["Loyer", "Restaurants", "Loisirs"]);
    expect(rows[1].amount).toBe(410);
    expect(rows[1].avg3).toBe(100);
    expect(rows[2].amount).toBe(0);
  });
});

describe("noms de catégories", () => {
  it("suggestions en français, sans doublon, données inchangées tant que non validées", () => {
    expect(suggestCategoryName("Carpayment")).toBe("Mensualité voiture");
    expect(suggestCategoryName("Other expenses")).toBe("Autres dépenses");
    expect(suggestCategoryName("creche")).toBe("Crèche");
    expect(suggestCategoryName("Loyer")).toBeNull();
    expect(displayCategory("mariage")).toBe("Mariage");
    expect(cleanupSuggestions([{ id: "a", name: "Rent", group: "fixes" }, { id: "b", name: "Loyer", group: "fixes" }])).toEqual([]);
  });
});
