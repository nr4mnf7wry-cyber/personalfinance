// Audit L18 : helpers uniques de mois et d'arrondi — mêmes résultats que les copies supprimées.
import { describe, test, expect } from "vitest";
import { monthIndex, fromIndex, monthKey, monthsBetween, addMonths } from "@/lib/month";
import { r2, sum } from "@/lib/num";

describe("lib/month", () => {
  test("monthIndex / fromIndex : aller-retour, passage d'année", () => {
    expect(monthIndex(2026, 1)).toBe(2026 * 12);
    expect(monthIndex(2026, 12) + 1).toBe(monthIndex(2027, 1));
    for (const [y, m] of [[2025, 12], [2026, 1], [2026, 7]]) expect(fromIndex(monthIndex(y, m))).toEqual({ year: y, month: m });
  });
  test("monthKey : AAAA-MM", () => { expect(monthKey(2026, 3)).toBe("2026-03"); expect(monthKey(2026, 12)).toBe("2026-12"); });
  test("monthsBetween ignore le jour ; addMonths renvoie le 1er du mois", () => {
    expect(monthsBetween(new Date(2026, 0, 31), new Date(2026, 1, 1))).toBe(1);
    expect(monthsBetween(new Date(2026, 11, 15), new Date(2026, 0, 15))).toBe(-11);
    const d = addMonths(new Date(2026, 10, 30), 3);
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2027, 2, 1]);
  });
});

describe("lib/num", () => {
  test("r2 = Math.round(x × 100) / 100 ; sum vide = 0", () => {
    expect(r2(1.005)).toBe(Math.round(1.005 * 100) / 100);
    expect(r2(-2.344)).toBe(-2.34); expect(r2(12.5)).toBe(12.5);
    expect(sum([])).toBe(0); expect(sum([0.1, 0.2, 1])).toBeCloseTo(1.3, 10);
  });
});
