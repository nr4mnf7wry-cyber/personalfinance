// Saisie des cellules (parseCellInput) et répartition mensuelle (phase) : la somme des mois = l'annuel au centime.
import { describe, expect, it } from "vitest";
import { isParseError, parseCellInput } from "@/lib/fplan/parseCellInput";
import { phase } from "@/lib/fplan/phase";
import type { PhasingRule } from "@/lib/fplan/types";

describe("parseCellInput", () => {
  const ref = 1000, n1 = 950;
  it.each([
    ["+3%", 1030], ["+3 %", 1030], ["-5 %", 950], ["−5 %", 950], ["+2,5%", 1025],
    ["×1,02", 1020], ["x1.02", 1020], ["X1,02", 1020], ["*1.02", 1020],
    ["1 250", 1250], ["1\u202f250", 1250], ["1.250,50", 1250.5], ["1,250.50", 1250.5], ["1250.5", 1250.5], ["1250,5", 1250.5], ["1.250", 1250], ["12", 12],
    ["=ref", 1000], ["=Réf", 1000], ["= référence", 1000], ["=n-1", 950], ["=N-1", 950],
    ["+250", 1250], ["-250", 750], ["=-300", -300], ["=1 500", 1500],
  ])("« %s » → %s", (input, out) => { expect(parseCellInput(input, ref, n1)).toBe(out); });
  it("vide → null (revenir à la référence)", () => { expect(parseCellInput("  ", ref, n1)).toBeNull(); });
  it.each(["abc", "3%", "++3%", "1.2.3", "1,2,3", "×", "=foo", "12€€x", "1.25.5", "%"])("« %s » → erreur", (input) => {
    const r = parseCellInput(input, ref, n1);
    expect(isParseError(r)).toBe(true);
  });
  it("saisie relative sans référence → erreur, jamais 0", () => {
    expect(parseCellInput("+3%", null, n1)).toEqual({ error: "Référence inconnue" });
    expect(parseCellInput("=n-1", ref, null)).toEqual({ error: "Réel N-1 inconnu" });
    expect(parseCellInput("=ref", null, n1)).toBeNull();
  });
});

describe("phase — somme des mois = annuel au centime", () => {
  const rules: PhasingRule[] = [{ kind: "even" }, { kind: "seasonal" }, { kind: "months", months: [3, 6, 9] }, { kind: "schedule" }];
  const lastYear = [310.4, 280, 300.33, 290, 1200, 310, 330, 350, 290.1, 300, 310, 1900.07];
  const sched = [{ year: 2027, month: 1, amount: 120.5 }, { year: 2027, month: 4, amount: 120.5 }, { year: 2027, month: 7, amount: 133 }, { year: 2027, month: 10, amount: 133 }, { year: 2028, month: 1, amount: 9999 }];
  const amounts = [0, 0.01, 1, 100, 1000.01, 12345.67, 99999.99, -850.33, 7790];
  for (const rule of rules) for (const a of amounts) {
    it(`${rule.kind} ${a}`, () => {
      const p = phase(a, rule, lastYear, sched, 2027)!;
      expect(p.months).toHaveLength(12);
      const cents = p.months.reduce((s, m) => s + Math.round(m * 100), 0);
      expect(cents).toBe(Math.round(a * 100));
      for (const m of p.months) expect(Math.round(m * 100) / 100).toBe(m); // chaque mois au centime
    });
  }
  it("reste d'arrondi sur le dernier mois", () => {
    expect(phase(100, { kind: "even" })!.months).toEqual([...new Array(11).fill(8.33), 8.37]);
    expect(phase(100, { kind: "months", months: [3, 6, 9] })!.months.filter((m) => m !== 0)).toEqual([33.33, 33.33, 33.34]);
  });
  it("échéancier : suit les mois dus ; saisonnier : profil de l'an passé", () => {
    const p = phase(507, { kind: "schedule" }, [], sched, 2027)!;
    expect(p.months.map((m, i) => (m ? i + 1 : 0)).filter(Boolean)).toEqual([1, 4, 7, 10]);
    const s = phase(1200, { kind: "seasonal" }, [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100])!;
    expect(s.months).toEqual(new Array(12).fill(100));
  });
  it("profil inutilisable → uniforme, signalé ; annuel inconnu → null", () => {
    const p = phase(1200, { kind: "seasonal" }, [100, null, 100])!;
    expect(p.months).toEqual(new Array(12).fill(100)); expect(p.explain.flags).toContain("phasing_fallback_even");
    expect(phase(null, { kind: "even" })).toBeNull();
  });
});
