// Du brut au net (lib/tax/net), avec les vrais paramètres de prisma/data. Trois références indépendantes :
//  • belgian-wage-calculator.vercel.app, exemple affiché par défaut (brut 2 232,88 €, isolé), lu le 01/01/2027 ;
//  • indexo.be « La formule-clé, pas à pas » (brut 3 000 €, isolé, barème de novembre 2026) ;
//  • le texte de l'annexe III (tableaux des n° 31, 38 et 53).
import { describe, expect, it } from "vitest";
import { extraPay, householdOf, monthPay, settle, yearPay, type Household, type Pay, type PayResult } from "@/lib/tax/net";
import { defaultTaxYear } from "@/lib/tax/params";
import { emptyPerson, emptyProfile } from "@/lib/tax/profile";
import { estimateLine, salarySummary, emptyLedger } from "@/lib/tax/salary";
import type { PaySetup } from "@/lib/tax/salarySchema";
import { loadTaxParams } from "./helpers/taxParams";

const P = loadTaxParams(true);
const ALONE: Household = { joint: false, spouseIncome: true, children: 0, singleParent: false, disabled: false };
const ok = (r: PayResult): Pay => { if (!r.ok) throw new Error(r.missing.join()); return r.pay; };
const month = (gross: number, m = 1, h = ALONE, year = 2026) => ok(monthPay(gross, 0, m, h, P, year));

describe("un mois de salaire", () => {
  it("bas salaire, août 2026 : comme le calculateur belge (ONSS 0, précompte 120,91, CSSS 10,80, net 2 101,17)", () => {
    const p = month(2232.88, 8); expect([p.onss, p.taxable, p.csss]).toEqual([0, 2232.88, 10.8]); expect([p.bonusA, p.bonusB]).toEqual([127.54, 164.3]); expect(p.withholding).toBeCloseTo(120.91, 1); expect(p.net).toBeCloseTo(2101.17, 1);
  });
  it("3 000 € brut, novembre 2026 : comme la formule-clé expliquée pas à pas (ONSS 281,56, 466,03 € avant bonus fiscal de 36,63 €)", () => {
    const p = month(3000, 11); expect([p.onss, p.taxable, p.bonusA, p.bonusB]).toEqual([281.56, 2718.44, 110.54, 0]); expect(p.withholding).toBe(429.4); expect(p.steps.find((s) => s.label === "Base sur un an")!.value).toBe(26551.28);
  });
  it("la réforme de novembre 2026 : 8,47 € de précompte en moins par mois pour un isolé", () => { expect(month(5000, 10).withholding - month(5000, 11).withholding).toBeCloseTo(8.47, 1); });
  it("haut salaire : plus de bonus, frais forfaitaires et CSSS au maximum ; net = brut − retenues", () => {
    const p = month(7000, 3); expect([p.onss, p.bonusA, p.csss]).toEqual([914.9, 0, 60.94]); const base = (7000 - 914.9) * 12 - 6070; // 66 951,20 € : 4e tranche
    expect(p.withholding).toBeCloseTo((20320.38 + (base - 51050) * 0.535 - 2987.98) / 12, 1); expect(p.net).toBeCloseTo(7000 - p.onss - p.withholding - p.csss, 2);
  });
  it("enfants, parent isolé : réductions annuelles divisées par 12 ; conjoint sans revenus : moins de précompte, CSSS commune", () => {
    const base = month(4000, 2).withholding; expect(base - month(4000, 2, { ...ALONE, children: 2 }).withholding).toBeCloseTo(1656 / 12, 1); expect(base - month(4000, 2, { ...ALONE, children: 1, singleParent: true }).withholding).toBeCloseTo((624 + 624) / 12, 1);
    const one = month(4000, 2, { ...ALONE, joint: true, spouseIncome: false }), two = month(4000, 2, { ...ALONE, joint: true }); expect(one.withholding).toBeLessThan(base); expect(two.withholding).toBe(base); expect(two.csss).toBeCloseTo(14.44 + 0.011 * (4000 - 2190.18), 1); expect(month(9000, 2, { ...ALONE, joint: true }).csss).toBe(51.64);
  });
  it("CSSS d'une personne seule : les montants publiés aux limites (10,33 · 27,35 · 39,61 · 60,94)", () => { [[1900, 0], [2190.18, 10.33], [3737, 27.35], [4100, 39.62], [6038.82, 60.95 - 0.01], [9000, 60.94]].forEach(([g, v]) => expect(month(g, 2).csss).toBeCloseTo(v, 1)); });
  it("avantages de toute nature : imposés, jamais versés", () => { const a = ok(monthPay(4000, 150, 2, ALONE, P, 2026)), b = month(4000, 2); expect(a.taxable).toBe(b.taxable + 150); expect(a.withholding).toBeGreaterThan(b.withholding); expect(a.onss).toBe(b.onss); });
  it("2027 : barème publié ; bonus à l'emploi pas encore publié, dit et non compté ; une année sans paramètre n'est jamais devinée", () => {
    expect(month(5000, 1, ALONE, 2027).withholding).toBeLessThan(month(5000, 12).withholding); expect(month(2500, 1, ALONE, 2027).notes.join()).toContain("pas encore publié"); const r = monthPay(5000, 0, 1, ALONE, P, 2028); expect(r.ok).toBe(false); if (!r.ok) expect(r.missing).toContain("pp.rate1");
  });
});

describe("13e mois et double pécule", () => {
  const x = (kind: "treizieme" | "pecule", g: number, h = ALONE, year = 2026) => ok(extraPay(kind, { monthGross: g }, kind === "pecule" ? 5 : 12, month(g, 2, h, year).taxable * 12, h, P, year));
  it("taux fixe selon le salaire annuel imposable (annexe III, n° 53)", () => {
    const t = x("treizieme", 4000); expect([t.gross, t.onss, t.rate]).toEqual([4000, 522.8, 46.44]); expect(t.withholding).toBeCloseTo(3477.2 * 0.4644, 1); // 41 726 € par an
    const p = x("pecule", 4000); expect([p.gross, p.onss, p.rate]).toEqual([3680, 444.38, 42.39]); expect(x("pecule", 7000).rate).toBe(53.5); expect(x("treizieme", 7000, ALONE, 2027).rate).toBe(53.5);
  });
  it("enfants : réduction sous la limite de salaire, rien au-dessus", () => { const h = { ...ALONE, children: 2 }; expect(x("treizieme", 2300, h).withholding).toBeCloseTo(x("treizieme", 2300).withholding * 0.8, 1); expect(x("treizieme", 4000, h).withholding).toBe(x("treizieme", 4000).withholding); });
});

describe("l'année", () => {
  const setup: PaySetup = { gross: 4000, benefits: null, thirteenth: 100, holiday: true, spouse: null, children: null }; const slip = { onss: 530, withholding: 900, csss: 30, otherDeductions: null, netAllowances: null, benefitsInKind: null };
  const line = (m: number, kind: "normal" | "treizieme" | "prime", gross: number, payslip: typeof slip | null = null) => ({ id: `${m}-0`, month: m, person: 0, kind, gross, net: null, benefitsInKind: null, payslip, useEstimate: false });
  const y = (lines: ReturnType<typeof line>[], s = setup) => { const r = yearPay(lines, s, ALONE, P, 2026, 0); if (!r || !r.ok) throw new Error("incomplet"); return r.year; };
  it("12 mois, 13e mois et pécule ; le total est la somme des lignes", () => { const a = y([]); expect(a.rows.map((r) => [r.kind, r.count])).toEqual([["salaire", 12], ["treizieme", 1], ["pecule", 1]]); expect(a.total.gross).toBe(48000 + 4000 + 3680); expect(a.total.net).toBeCloseTo(a.total.gross - a.total.onss - a.total.withholding - a.total.csss, 2); });
  it("fiche de paie : ses montants remplacent le calcul de ce mois ; un 13e mois saisi remplace l'estimé", () => {
    const a = y([]), b = y([line(3, "normal", 4100, slip), line(12, "treizieme", 2000)]); expect(b.rows[0].real).toBe(1); expect(b.rows[0].withholding).toBeCloseTo(a.rows[0].withholding - a.rows[0].pays[2].withholding + 900, 2); expect(b.rows[1].gross).toBe(2000); expect(y([line(4, "prime", 500)]).notes.join()).toContain("avril");
  });
  it("sans brut : rien ; sans 13e ni pécule : 12 mois seulement", () => { expect(yearPay([], { ...setup, gross: null }, ALONE, P, 2026, 0)).toBeNull(); expect(y([], { ...setup, thirteenth: null, holiday: null }).rows).toHaveLength(1); });
  it("retenu face à l'impôt dû : réparti selon l'imposable, somme exacte", () => { const a = y([]); const s = settle(a, 12345.67); expect(s.reduce((t, r) => t + r.due, 0)).toBeCloseTo(12345.67, 2); expect(s[1].gap).toBeGreaterThan(0); expect(s.reduce((t, r) => t + r.gap, 0)).toBeCloseTo(a.total.withholding - 12345.67, 2); });
});

describe("situation familiale", () => {
  it("lue dans le profil : enfants à la première personne d'une déclaration commune, partenaire sans revenus précisé", () => {
    const p = emptyProfile(); p.marital = "married"; p.dependants = [1, 2].map((i) => ({ kind: "child" as const, label: `Enfant ${i}`, birthYear: null, disabled: i === 2, coParenting: null, netResources: null, childcareDays: null, childcarePaid: null }));
    expect(householdOf(p, 0, { spouse: "none", children: null })).toEqual({ joint: true, spouseIncome: false, children: 3, singleParent: false, disabled: false }); p.persons.push(emptyPerson("B")); expect(householdOf(p, 1).children).toBe(0);
    expect(householdOf(p, 0, { spouse: null, children: false }).children).toBe(0); expect(householdOf(p, 1, { spouse: null, children: true }).children).toBe(3);
    p.persons[1].employee!.grossTaxable = 20000; expect(householdOf(p, 0, { spouse: "none", children: null }).spouseIncome).toBe(true); p.marital = "single"; p.singleParent = true; expect(householdOf(p, 0).singleParent).toBe(true);
  });
});

describe("année et fiche fiscale", () => {
  it("ouvre la dernière année dont le barème est publié, jamais une année sans barème", () => { expect(defaultTaxYear(P, 2027)).toBe(2026); expect(defaultTaxYear(P, 2026)).toBe(2026); expect(defaultTaxYear([], 2027)).toBe(2027); });
  it("« Votre salaire » complète l'année ; sans lui, rien n'est estimé", () => {
    const l = emptyLedger(); expect(salarySummary(l, P, 2026, 0, null)).toBeNull(); l.pay["0"] = { gross: 4000, benefits: 100, thirteenth: 100, holiday: true, spouse: null, children: null };
    const r = salarySummary(l, P, 2026, 0, null)!; expect(r.estimated).toBe(true); expect(r.grossTaxable).toBe(48000 + 1200 + 4000 + 3680); expect(r.thirteenth).toBe(4000); expect(r.withholding).toBeGreaterThan(0); expect(salarySummary(l, P, 2026, 1, null)).toBeNull();
  });
  it("contrôle d'un mois : la cotisation spéciale ne fait pas d'écart, une situation inconnue pas de contrôle", () => {
    const pay = ok(monthPay(4000, 0, 8, ALONE, P, 2026)); const line = { id: "8-0", month: 8, person: 0, kind: "normal" as const, gross: 4000, net: pay.net, benefitsInKind: null, payslip: null, useEstimate: false };
    expect(estimateLine(line, P, 2026).gap).toBeCloseTo(0, 2); expect(estimateLine(line, P, 2026, null).gap).toBeNull(); expect(estimateLine(line, P, 2026, null).unexplained).toBe(false);
  });
});
