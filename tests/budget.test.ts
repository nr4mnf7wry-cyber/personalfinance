import { describe, it, expect } from "vitest";
import { detectRecurring, median } from "@/lib/budget/budget";

const E = (y: number, m: number, group: any, category: string, amount: number) => ({ year: y, month: m, group, category, amount });
const entries: any[] = [];
for (let m = 1; m <= 12; m++) { entries.push(E(2026, m, "fixes", "Loyer", 800)); entries.push(E(2026, m, "revenus", "Salaire", 2500)); }
[250, 270, 310].forEach((v, i) => entries.push(E(2026, 10 + i, "variables", "Courses", v)));
entries.push(E(2026, 12, "variables", "Sorties", 90));

describe("médiane", () => {
  it("médiane", () => { expect(median([3, 1, 2])).toBe(2); expect(median([1, 2, 3, 10])).toBe(2.5); expect(median([])).toBe(0); });
});

describe("charges récurrentes", () => {
  it("détecte un loyer stable, pas des courses variables", () => {
    const rec = detectRecurring(entries, 2026, 12);
    expect(rec.map((r) => r.name)).toEqual(["Loyer"]);
    expect(rec[0].annual).toBe(9600);
  });
  it("signale une hausse du dernier montant", () => {
    const e2 = entries.map((e) => (e.category === "Loyer" && e.month === 12 ? { ...e, amount: 840 } : e));
    expect(Math.round(detectRecurring(e2, 2026, 12)[0].changePct)).toBe(5);
  });
  it("ignore une charge arrêtée depuis plus de 2 mois", () => {
    expect(detectRecurring(entries, 2027, 6)).toHaveLength(0);
  });
  it("variables : exige 6 mois et un écart ≤ 8 %", () => {
    const stable = Array.from({ length: 6 }, (_, i) => E(2026, 7 + i, "variables", "Netflix", 15.99));
    expect(detectRecurring(stable, 2026, 12).map((r) => r.name)).toEqual(["Netflix"]);
    expect(detectRecurring(stable.slice(1), 2026, 12)).toHaveLength(0);
  });
});
