import { describe, it, expect } from "vitest";
import { fillMonthGaps } from "@/lib/series";
import { formatEur, formatPct, formatEurSigned, axisEuro } from "@/lib/format";
import { parseAmount } from "@/components/ui/CurrencyInput";
import { privateValueAt, liquidBalanceOfMonth } from "@/lib/metrics";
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
    expect(formatEurSigned(-1234)).toMatch(/^−1\s234\s€$/);
    expect(formatPct(2.345, 1, true)).toMatch(/^\+2,3\s%$/);
    expect(axisEuro(36000)).toBe("36 k€");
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
    expect(privateValueAt(list, { EUR: 1 }, new Date("2026-10-31T23:00:00Z"))).toBe(1200);
    expect(privateValueAt(list, { EUR: 1 }, new Date("2026-02-01T00:00:00Z"))).toBe(1000 + 700);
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
