// Calendrier : charges fixes (fréquences), totaux partagés Saisie/Flux, sous-lignes datées = total du mois.
import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { dayTotalsFor , monthTotal } from "@/lib/calendar/consistency";
import { occurrence, occurrencesIn, type FixedCost } from "@/lib/calendar/fixedCosts";
import { computeCalendarMonth, parseAmountExpr, pillarBreakdown, suggestPillar } from "@/lib/calendar/month";
import { computeMonthTotals } from "@/lib/finance/aggregate";

const fc = (o: Partial<FixedCost>): FixedCost => ({ id: "f", name: "Loyer", category: "Loyer", amount: 900, dayOfMonth: 5, frequency: "monthly", startYear: 2026, startMonth: 1, endDate: null, autoPaid: false, provision: false, overrides: null, confirmed: true, ...o });

describe("charges fixes", () => {
  it("mensuelle, trimestrielle, annuelle", () => {
    expect(occurrence(fc({}), 2026, 7)?.date).toBe("2026-07-05");
    const q = fc({ frequency: "quarterly", startMonth: 2, amount: 300, provision: true });
    expect([1, 2, 3, 4, 5, 8, 11].map((m) => !!occurrence(q, 2026, m))).toEqual([false, true, false, false, true, true, true]);
    expect(occurrence(q, 2026, 5)?.provisionMonthly).toBe(100);
    const y = fc({ frequency: "yearly", startMonth: 3, amount: 600 });
    expect(!!occurrence(y, 2027, 3)).toBe(true); expect(!!occurrence(y, 2027, 4)).toBe(false);
  });
  it("jour ramené à la fin d'un mois court, date de fin, exceptions du mois, non confirmée = absente", () => {
    expect(occurrence(fc({ dayOfMonth: 31 }), 2026, 2)?.date).toBe("2026-02-28");
    expect(occurrence(fc({ endDate: "2026-06-30" }), 2026, 7)).toBeNull();
    expect(occurrence(fc({ overrides: { "2026-07": { amount: 950, day: 8 } } }), 2026, 7)).toMatchObject({ amount: 950, date: "2026-07-08" });
    expect(occurrence(fc({ overrides: { "2026-07": { skip: true } } }), 2026, 7)).toBeNull();
    expect(occurrence(fc({ confirmed: false }), 2026, 7)).toBeNull();
  });
});

describe("totaux du mois (mêmes chiffres dans Saisie et Flux)", () => {
  const base = { year: 2026, month: 12, fixedCosts: [fc({}), fc({ id: "g", name: "Internet", category: "Internet", amount: 50, dayOfMonth: 20 })], plannedSavings: 300, today: new Date(2026, 11, 11) };
  const days = [{ id: "1", date: "2026-12-05", group: "fixes" as const, category: "Loyer", amount: 900, fixedCostId: "f" }, { id: "2", date: "2026-12-03", group: "variables" as const, category: "Courses", amount: 120 },
    { id: "3", date: "2026-12-01", group: "revenus" as const, category: "Salaire", amount: 3000 }];
  const lines = [{ group: "fixes", category: "Loyer", amount: 900, undated: 0 }, { group: "variables", category: "Courses", amount: 420, undated: 300 }, { group: "revenus", category: "Salaire", amount: 3000, undated: 0 }];
  it("reste à dépenser et par jour restant", () => {
    const c = computeCalendarMonth({ ...base, dayEntries: days, monthLines: lines, flow: { expectedIncome: 3000, savingsGoal: 400, startConfirmedAt: "2026-12-01" } });
    expect(c.totals).toMatchObject({ income: 3000, incomeSource: "confirmé", fixedPaid: 900, fixedScheduled: 50, fixed: 950, variables: 420, savingsGoal: 400, savingsGoalSource: "confirmé" });
    expect(c.totals.reste).toBe(3000 - 950 - 400 - 420); expect(c.totals.daysLeft).toBe(21); expect(c.totals.perDay).toBe(Math.round((1230 / 21) * 100) / 100);
    expect(c.days[4].planned[0].paid).toBe(true); expect(c.days[19].planned[0].paid).toBe(false);
    expect(c.undated).toEqual([{ group: "variables", category: "Courses", amount: 300 }]);
  });
  it("sans revenus confirmés ni reçus : reste inconnu ; objectif d'épargne estimé depuis Objectifs", () => {
    const c = computeCalendarMonth({ ...base, dayEntries: [], monthLines: [], flow: null });
    expect(c.totals.reste).toBeNull(); expect(c.totals.savingsGoal).toBe(300); expect(c.totals.savingsGoalSource).toBe("estimé");
  });
  it("rythme : neutre, ambre puis rouge", () => {
    const mk = (v: number) => computeCalendarMonth({ ...base, dayEntries: [], monthLines: [{ group: "variables", category: "X", amount: v }], flow: { expectedIncome: 3000, savingsGoal: 400, startConfirmedAt: "x" } }).totals.pace;
    // budget variable 3000 − 950 − 400 = 1650 ; 11/31 du mois écoulé → 585,48 attendus
    expect(mk(500)).toBe("neutral"); expect(mk(650)).toBe("amber"); expect(mk(800)).toBe("red");
  });
  it("une saisie optimiste compte tout de suite dans les totaux", () => {
    const c = computeCalendarMonth({ ...base, dayEntries: [...days, { id: "tmp", date: "2026-12-11", group: "variables", category: "Courses", amount: 20, pending: true }], monthLines: lines, flow: null });
    expect(c.totals.variables).toBe(440); expect(c.days[10].spent).toBe(20);
  });
});

describe("sous-lignes datées = total mensuel de la catégorie", () => {
  it("total = sans date + somme des datées", () => {
    const t = dayTotalsFor([{ group: "variables", category: "Courses", subCategory: "", amount: 12.5 }, { group: "variables", category: "Courses", subCategory: "", amount: 8 }]);
    expect(t.get("variables|Courses|")).toBe(20.5);
  });
});

describe("saisie rapide et piliers", () => {
  it("calcul dans le champ montant", () => {
    expect(parseAmountExpr("12,5+8")).toBe(20.5); expect(parseAmountExpr("100-15,25")).toBe(84.75); expect(parseAmountExpr("12++")).toBeNull(); expect(parseAmountExpr("abc")).toBeNull();
  });
  it("piliers : suggestion à confirmer, ventilation et écart à la moyenne de 3 mois", () => {
    expect(suggestPillar("Courses")).toBe("essentiel"); expect(suggestPillar("Restaurant")).toBe("plaisir"); expect(suggestPillar("Divers")).toBeNull();
    const map: Record<string, any> = { Courses: "essentiel", Resto: "plaisir" };
    const b = pillarBreakdown([{ group: "variables", category: "Courses", amount: 400 }, { group: "variables", category: "Resto", amount: 100 }, { group: "variables", category: "Divers", amount: 30 }],
      (c) => map[c] ?? null, [[{ group: "variables", category: "Courses", amount: 300 }], [{ group: "variables", category: "Courses", amount: 500 }], [{ group: "variables", category: "Resto", amount: 60 }]]);
    expect(b.find((x) => x.pillar === "essentiel")).toMatchObject({ value: 400, avg3: Math.round(800 / 3 * 100) / 100 });
    expect(b.find((x) => x.pillar === "none")?.value).toBe(30);
  });
});


describe("Saisie et Flux : mêmes chiffres que les analyses", () => {
  it("les totaux du calendrier = totaux mensuels utilisés partout (revenus, fixes, variables)", () => {
    const lines = [{ year: 2026, month: 12, group: "revenus" as const, category: "Salaire", amount: 3000 }, { year: 2026, month: 12, group: "fixes" as const, category: "Loyer", amount: 900 },
      { year: 2026, month: 12, group: "variables" as const, category: "Courses", amount: 420 }];
    const t = computeMonthTotals(lines, [], [], { EUR: 1 })[0];
    const c = computeCalendarMonth({ year: 2026, month: 12, dayEntries: [], monthLines: lines, fixedCosts: [], flow: null, plannedSavings: null, today: new Date(2026, 11, 20) });
    expect([c.totals.incomeReceived, c.totals.fixedPaid, c.totals.variables]).toEqual([t.revenus, t.fixes, t.variables]);
  });
  it("première ligne datée sur un total mensuel existant : l'ancien total reste « sans date »", () => {
    expect(monthTotal({ amount: 500, undated: null }, 20, false)).toEqual({ undated: 500, amount: 520 });
    expect(monthTotal({ amount: 520, undated: 500 }, 0, true)).toEqual({ undated: 500, amount: 500 });
    expect(monthTotal(null, 35.5, false)).toEqual({ undated: 0, amount: 35.5 });
  });
});

describe("aucun lien vers les pages retirées", () => {
  const removed = ["/dashboard/signaux", "/dashboard/revues", "/budget/recurrents", "/patrimoine/succession", "/patrimoine/actions-employeur", "/patrimoine/epargne-pension", "/parametres/signaux"];
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(tsx?|js)$/.test(f)) files.push(p); } };
  ["app", "components", "lib"].forEach(walk);
  it.each(removed)("%s n'est plus référencé (hors redirections)", (path) => {
    const hits = files.filter((f) => readFileSync(f, "utf8").includes(`"${path}`));
    expect(hits).toEqual([]);
  });
});
