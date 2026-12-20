import { describe, it, expect } from "vitest";
import { computeBudgetRows, budgetTotals, detectRecurring, suggestBudget, median, budgetStatus } from "@/lib/budget/budget";

const E = (y: number, m: number, group: any, category: string, amount: number) => ({ year: y, month: m, group, category, amount });
const cats = [
  { id: "1", name: "Loyer", group: "fixes", monthlyBudget: 800 },
  { id: "2", name: "Courses", group: "variables", monthlyBudget: 300 },
  { id: "3", name: "Sorties", group: "variables", monthlyBudget: null },
  { id: "4", name: "Salaire", group: "revenus" },
];
const entries: any[] = [];
for (let m = 1; m <= 12; m++) { entries.push(E(2026, m, "fixes", "Loyer", 800)); entries.push(E(2026, m, "revenus", "Salaire", 2500)); }
[250, 270, 310].forEach((v, i) => entries.push(E(2026, 10 + i, "variables", "Courses", v)));
entries.push(E(2026, 12, "variables", "Sorties", 90));

describe("budget vs réel", () => {
  const rows = computeBudgetRows(entries, cats, 2026, 12);
  it("ignore les revenus", () => expect(rows).toHaveLength(3));
  it("calcule réel, écart et statut", () => {
    const c = rows.find((r) => r.name === "Courses")!;
    expect(c.actual).toBe(310);
    expect(c.diff).toBe(-10);
    expect(c.status).toBe("over");
    expect(c.pct).toBeCloseTo(103.33, 2);
  });
  it("seuils de statut", () => {
    expect(budgetStatus(89, 100)).toBe("ok");
    expect(budgetStatus(90, 100)).toBe("warn");
    expect(budgetStatus(100, 100)).toBe("warn");
    expect(budgetStatus(100.5, 100)).toBe("over");
    expect(budgetStatus(50, null)).toBe("none");
  });
  it("totaux : les dépenses sans budget ne faussent pas le reste à dépenser", () => {
    const t = budgetTotals(rows);
    expect(t.totalBudget).toBe(1100);
    expect(t.actualBudgeted).toBe(1110);
    expect(t.actualUnbudgeted).toBe(90);
    expect(t.remaining).toBe(-10);
    expect(t.overCount).toBe(1);
  });
  it("catégorie expirée sans dépense masquée", () => {
    const r = computeBudgetRows([], [{ id: "x", name: "Crédit", group: "fixes", expiresAt: "2025-01-01" }], 2026, 3);
    expect(r).toHaveLength(0);
  });
});

describe("suggestions et médiane", () => {
  it("médiane", () => { expect(median([3, 1, 2])).toBe(2); expect(median([1, 2, 3, 10])).toBe(2.5); expect(median([])).toBe(0); });
  it("médiane des 3 mois précédents (2 valeurs min.)", () => {
    expect(suggestBudget(entries, cats[1], 2026, 12)).toBe(260);
    expect(suggestBudget(entries, cats[2], 2026, 12)).toBeNull();
  });
  it("passe correctement le changement d'année", () => {
    const e = [E(2025, 11, "variables", "X", 100), E(2025, 12, "variables", "X", 120)];
    expect(suggestBudget(e, { id: "x", name: "X", group: "variables" }, 2026, 1)).toBe(110);
  });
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
