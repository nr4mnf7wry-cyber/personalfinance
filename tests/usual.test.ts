// Ce mois et Saisie : charges fixes jamais comptées deux fois, revenus attendus, montants habituels, compte neuf.
import { describe, it, expect } from "vitest";
import type { FixedCost } from "@/lib/calendar/fixedCosts";
import { computeCalendarMonth, type DayEntry, type MonthLine } from "@/lib/calendar/month";
import { usualLines, type UsualLine } from "@/lib/calendar/usual";
import { buildPlanner, type PlannedRow } from "@/lib/planner/model";

const fc = (o: Partial<FixedCost> = {}): FixedCost => ({ id: "loyer", name: "Loyer", category: "Loyer", amount: 900, dayOfMonth: 5, frequency: "monthly", startYear: 2026, startMonth: 1, endDate: null, autoPaid: false, provision: false, confirmed: true, ...o });
const NET = fc({ id: "net", name: "Internet", category: "Internet", amount: 45, dayOfMonth: 20 });
const today = new Date(2026, 11, 11);
type In = Partial<Parameters<typeof computeCalendarMonth>[0]>;
const cal = (o: In = {}) => computeCalendarMonth({ year: 2026, month: 12, dayEntries: [], monthLines: [], fixedCosts: [], flow: null, plannedSavings: null, today, ...o });
const line = (group: string, category: string, amount: number, undated?: number | null): MonthLine => ({ group, category, amount, undated });
const day = (id: string, group: DayEntry["group"], category: string, amount: number, o: Partial<DayEntry> = {}): DayEntry => ({ id, date: "2026-12-05", group, category, amount, ...o });
const planner = (c: ReturnType<typeof cal>, o: In & { categories?: { name: string; group: string }[] } = {}) => buildPlanner({ year: 2026, month: 12, cal: c, days: o.dayEntries ?? [], lines: o.monthLines ?? [], planned: (o.plannedItems ?? []) as PlannedRow[], contributions: [], goals: [], categories: o.categories ?? [], today: "2026-12-11" });
/** Chaque groupe de la vue Liste et chaque section du panneau redonnent les chiffres de la synthèse. */
const balanced = (o: In) => {
  const c = cal(o), p = planner(c, o), t = c.totals; const g = Object.fromEntries(p.list.groups.map((x) => [x.id, x]));
  const left = (id: string) => Math.round(g[id].rows.reduce((a, r) => a + (r.status === "paid" ? r.paid ?? 0 : Math.max(r.planned ?? 0, 0) + (r.item?.kind === "category" ? r.paid ?? 0 : r.planned == null ? r.paid ?? 0 : 0)), 0) * 100) / 100;
  expect(left("fixes")).toBe(t.fixed); if (t.income != null) expect(left("revenus")).toBe(t.income);
  const s = p.totals; expect(s.revenus).toBe(t.income);
  expect(Math.round(((s.fixes ?? 0) + (s.planifiees ?? 0) + (s.a_planifier ?? 0) + (s.variables ?? 0)) * 100) / 100).toBe(Math.round((t.fixed + t.plannedScheduled + t.variables) * 100) / 100);
  return { c, p, t };
};

describe("charges fixes : une seule fois", () => {
  it("déjà saisies dans les totaux du mois : elles remplacent la prévision", () => {
    const o = { fixedCosts: [fc(), NET], monthLines: [line("fixes", "Loyer", 900), line("fixes", "Internet", 45, null), line("fixes", "Assurances", 643)] };
    const { c, p } = balanced(o);
    expect(c.totals).toMatchObject({ fixedPaid: 1588, fixedScheduled: 0, fixed: 1588 }); // 2 533 € auparavant
    expect(c.occurrences.map((x) => [x.paid, x.covered])).toEqual([[true, 900], [true, 45]]);
    expect(p.panel.fixes.map((i) => [i.key, i.status])).toEqual([["fc:loyer", "paid"], ["fc:net", "paid"], ["cat:fixes:Assurances", "paid"]]);
    expect(p.overdue).toEqual([]);
  });
  it("montant réel différent de la prévision : c'est le réel qui compte", () => {
    const { t, p } = balanced({ fixedCosts: [fc()], monthLines: [line("fixes", "Loyer", 880)] });
    expect(t.fixed).toBe(880); expect(p.items[0]).toMatchObject({ amount: 900, paidAmount: 880, status: "paid" });
  });
  it("plusieurs charges dans une catégorie : celle du même montant, sinon dans l'ordre des dates", () => {
    const two = [fc({ id: "a", name: "Auto", category: "Assurances", amount: 50, dayOfMonth: 3 }), fc({ id: "h", name: "Habitation", category: "Assurances", amount: 30, dayOfMonth: 9 })];
    const same = balanced({ fixedCosts: two, monthLines: [line("fixes", "Assurances", 30)] });
    expect(same.c.occurrences.map((x) => x.paid)).toEqual([false, true]); expect(same.t.fixed).toBe(80);
    const part = balanced({ fixedCosts: two, monthLines: [line("fixes", "Assurances", 60)] });
    expect(part.c.occurrences.map((x) => [x.paid, x.covered])).toEqual([[true, 50], [false, 10]]); expect(part.t).toMatchObject({ fixedPaid: 60, fixedScheduled: 20, fixed: 80 });
    expect(balanced({ fixedCosts: two, monthLines: [line("fixes", "Assurances", 95)] }).t.fixed).toBe(95);
  });
  it("ligne datée du même montant ajoutée à la main : c'est le paiement", () => {
    const o = { fixedCosts: [fc()], dayEntries: [day("1", "fixes", "Loyer", 900)], monthLines: [line("fixes", "Loyer", 900, 0)] };
    const { t, p } = balanced(o); expect(t.fixed).toBe(900); expect(p.items.map((i) => i.key)).toEqual(["fc:loyer"]);
  });
  it("autre dépense de la même catégorie (montant différent) : la charge reste due", () => {
    const o = { fixedCosts: [fc()], dayEntries: [day("1", "fixes", "Loyer", 60)], monthLines: [line("fixes", "Loyer", 60, 0)] };
    expect(balanced(o).t).toMatchObject({ fixedPaid: 60, fixedScheduled: 900, fixed: 960 });
  });
  it("paiement d'une dépense prévue : ne paie pas la charge fixe", () => {
    const o = { fixedCosts: [fc()], dayEntries: [day("1", "fixes", "Loyer", 900)], monthLines: [line("fixes", "Loyer", 900, 0)], plannedItems: [{ id: "p", name: "Caution", group: "fixes", category: "Loyer", amount: 900, date: "2026-12-05", paidEntryId: "1" } as any] };
    expect(balanced(o).t.fixed).toBe(1800);
  });
  it("payée dans le calendrier et saisie dans les totaux : signalée, jamais corrigée en silence", () => {
    const o = { fixedCosts: [fc()], dayEntries: [day("1", "fixes", "Loyer", 900, { fixedCostId: "loyer" })], monthLines: [line("fixes", "Loyer", 1800, 900)] };
    const { t, p } = balanced(o); expect(t.fixed).toBe(1800);
    expect(p.panel.fixes.find((i) => i.key === "cat:fixes:Loyer")).toMatchObject({ amount: 900, double: 900 });
  });
  it("à planifier : comptée une fois, dans sa section", () => {
    const { p, t } = balanced({ fixedCosts: [fc(), { ...NET, overrides: { "2026-12": { unscheduled: true } } }], plannedItems: [{ id: "p", name: "Pneus", group: "variables", category: "Voiture", amount: 400, date: null } as any] });
    expect(t.fixed).toBe(945); expect(p.totals).toMatchObject({ fixes: 900, a_planifier: 445 });
  });
});

const H = (m: number, group: string, category: string, amount: number, year = 2026) => ({ year, month: m, group, category, amount });
const DEC = { year: 2026, month: 12 };
describe("montants habituels", () => {
  it("une prime isolée ne gonfle pas les revenus attendus", () => {
    const e = [H(9, "revenus", "Salaire", 3000), H(10, "revenus", "Salaire", 3000), H(11, "revenus", "Salaire", 3000), H(11, "revenus", "Prime", 2500)];
    expect(usualLines(e, DEC, DEC)).toEqual([{ group: "revenus", category: "Salaire", amount: 3000 }]); // 3 833 € auparavant (moyenne)
    expect(usualLines([H(9, "revenus", "Salaire", 3000), H(10, "revenus", "Salaire", 3000), H(11, "revenus", "Salaire", 5500)], DEC, DEC)[0].amount).toBe(3000);
  });
  it("les revenus de deux personnes, chacun dans sa catégorie", () => {
    const e = [9, 10, 11].flatMap((m) => [H(m, "revenus", "Salaire", 3000), H(m, "revenus", "Salaire Léa", 2400)]);
    expect(cal({ usual: usualLines(e, DEC, DEC) }).totals).toMatchObject({ income: 5400, incomeSource: "estimé" });
  });
  it("compte neuf : rien → inconnu ; un seul mois suffit ensuite, même s'il est en cours", () => {
    expect(usualLines([], DEC, DEC)).toEqual([]);
    expect(cal().totals).toMatchObject({ income: null, incomeSource: null, reste: null, perDay: null });
    expect(usualLines([H(11, "fixes", "Loyer", 900)], DEC, DEC)).toEqual([{ group: "fixes", category: "Loyer", amount: 900 }]);
    expect(usualLines([H(12, "revenus", "Salaire", 2000)], { year: 2027, month: 1 }, DEC)).toEqual([{ group: "revenus", category: "Salaire", amount: 2000 }]);
  });
  it("mois en cours ignoré dès qu'un mois est terminé ; au-delà de 6 mois, oublié ; deux mois : le plus bas", () => {
    expect(usualLines([H(11, "revenus", "Salaire", 2000), H(12, "revenus", "Prime", 900)], { year: 2027, month: 1 }, DEC)).toEqual([{ group: "revenus", category: "Salaire", amount: 2000 }]);
    expect(usualLines([H(5, "fixes", "Loyer", 900)], DEC, DEC)).toEqual([]);
    expect(usualLines([H(10, "fixes", "Eau", 40), H(11, "fixes", "Eau", 60)], DEC, DEC)[0].amount).toBe(40);
  });
});

describe("revenus attendus", () => {
  const usual: UsualLine[] = [{ group: "revenus", category: "Salaire", amount: 3000 }, { group: "fixes", category: "Loyer", amount: 900 }];
  it("rien d'indiqué : reçu + habituel pas encore reçu, estimé ; reçu : l'habituel disparaît", () => {
    expect(balanced({ usual }).t).toMatchObject({ income: 3000, incomeSource: "estimé", fixed: 900, fixedUsual: 900, reste: 2100 });
    expect(balanced({ usual, monthLines: [line("revenus", "Salaire", 2950), line("fixes", "Loyer", 910)] }).t).toMatchObject({ income: 2950, incomeSource: "reçu", fixed: 910, fixedUsual: 0 });
  });
  it("une prime reçue avant le salaire s'y ajoute ; un petit remboursement dans la même catégorie aussi", () => {
    expect(balanced({ usual, monthLines: [line("revenus", "Prime", 2500)] }).t.income).toBe(5500);
    expect(balanced({ usual, monthLines: [line("revenus", "Salaire", 120)] }).t.income).toBe(3120);
  });
  it("rentrée prévue : comptée avant d'être reçue, une seule fois", () => {
    const p = (o: object) => [{ id: "p", name: "13e mois", group: "revenus", category: "Prime", amount: 2500, date: "2026-12-20", ...o } as any];
    expect(balanced({ usual, plannedItems: p({}) }).t).toMatchObject({ incomePlanned: 2500, income: 5500, incomeSource: "estimé" });
    expect(balanced({ usual, plannedItems: p({ category: "Salaire", amount: 2800 }) }).t.income).toBe(2800); // remplace l'habituel
    expect(balanced({ usual, plannedItems: p({ paidEntryId: "e" }), dayEntries: [day("e", "revenus", "Prime", 2500)], monthLines: [line("revenus", "Prime", 2500, 0)] }).t.income).toBe(5500);
  });
  it("montant indiqué : il l'emporte sur l'estimation, sauf si plus est déjà reçu ou prévu", () => {
    const flow = { expectedIncome: 2800, startConfirmedAt: "2026-12-01" };
    expect(balanced({ usual, flow }).t).toMatchObject({ income: 2800, incomeSource: "confirmé" });
    expect(balanced({ usual, flow, monthLines: [line("revenus", "Salaire", 2000)] }).t.income).toBe(2800);
    expect(balanced({ usual, flow, monthLines: [line("revenus", "Salaire", 3100)] }).t).toMatchObject({ income: 3100, incomeSource: "reçu" });
  });
  it("mois terminé : ce qui est reçu, pas ce qui était attendu ; jamais d'estimation", () => {
    const past = { today: new Date(2027, 0, 10), usual };
    expect(balanced({ ...past, flow: { expectedIncome: 3200, startConfirmedAt: "x" }, monthLines: [line("revenus", "Salaire", 3000)] }).t).toMatchObject({ income: 3000, incomeSource: "reçu", fixedUsual: 0 });
    expect(cal(past).totals.income).toBeNull();
  });
  it("« pas ce mois » : une catégorie saisie à 0 n'est plus estimée", () => {
    expect(balanced({ usual, monthLines: [line("fixes", "Loyer", 0), line("revenus", "Salaire", 0)] }).t).toMatchObject({ fixed: 0, income: null });
  });
  it("charge planifiée ou prévue dans la catégorie : pas d'estimation en plus", () => {
    expect(balanced({ usual, fixedCosts: [fc({ amount: 950 })] }).t).toMatchObject({ fixed: 950, fixedUsual: 0 });
  });
});

describe("Totaux du mois : report des charges fixes", async () => {
  const { carriedFixed, dueOfMonth, prefillMonth } = await import("@/components/budget/input/prefill");
  const NOV = { year: 2026, month: 11 };
  it("une charge annuelle ou terminée ne se reporte pas le mois suivant ; une mensuelle, oui", () => {
    const yearly = fc({ id: "y", name: "Assurance auto", category: "Assurances", amount: 600, frequency: "yearly", startMonth: 11 });
    const due = dueOfMonth([fc(), yearly, fc({ id: "c", name: "Crédit", category: "Crédit", amount: 250, endDate: "2026-11-30" })], NOV, DEC);
    expect([due("Assurances"), due("Loyer"), due("Crédit"), due("Eau")]).toEqual([{ prev: 600, now: 0 }, { prev: 900, now: 900 }, { prev: 250, now: 0 }, null]);
    const c = (name: string) => ({ id: name, group: "fixes", name, defaultAmount: null }) as any; const p = (category: string, amount: number) => ({ group: "fixes", category, amount });
    const { map } = prefillMonth([c("Assurances"), c("Loyer"), c("Crédit"), c("Eau")], [], [p("Assurances", 640), p("Loyer", 880), p("Crédit", 250), p("Eau", 35)], due);
    expect(map).toEqual({ Assurances: undefined, Loyer: 880, "Crédit": undefined, Eau: 35 });
  });
  it("le reste de la catégorie, lui, se reporte ; première saisie : le montant planifié", () => {
    expect(carriedFixed(900, { prev: 600, now: 0 })).toBe(300); expect(carriedFixed(300, { prev: 0, now: 600 })).toBe(900);
    expect(carriedFixed(undefined, { prev: 0, now: 45 })).toBe(45); expect(carriedFixed(undefined, null)).toBeUndefined(); expect(carriedFixed(undefined, { prev: 600, now: 0 })).toBeUndefined();
  });
});

describe("double déjà enregistré", async () => {
  const { doubledFixedCosts } = await import("@/lib/calendar/consistency");
  it("même montant sans date et payé dans le calendrier : signalé ; montants différents : non", () => {
    const l = (category: string, undated: number | null, month = 11) => ({ year: 2026, month, group: "fixes", category, undated }); const d = (category: string, amount: number, fixedCostId: string | null = "f", month = 11) => ({ year: 2026, month, group: "fixes", category, amount, fixedCostId });
    expect(doubledFixedCosts([l("Loyer", 900), l("Loyer", 900, 12), l("Eau", 40), l("Internet", 45), l("Gaz", null)], [d("Loyer", 900), d("Loyer", 850, "f", 12), d("Eau", 40, null), d("Gaz", 80)])).toEqual([{ year: 2026, month: 11, category: "Loyer", amount: 900 }]);
  });
  it("payer une charge déjà comprise dans le total du mois lui donne une date, sans l'ajouter", async () => {
    const { undatedKept } = await import("@/lib/calendar/month"); const { occurrencesIn } = await import("@/lib/calendar/fixedCosts");
    const fc = (id: string, amount: number, dayOfMonth: number) => ({ id, name: "Loyer", category: "Loyer", amount, dayOfMonth, frequency: "monthly", startYear: 2026, startMonth: 1, endDate: null, autoPaid: false, provision: false, confirmed: true }) as any;
    const kept = (costs: any[], undated: number, id: string, paid: number) => undatedKept(occurrencesIn(costs, 2026, 12), [], [{ group: "fixes", category: "Loyer", subCategory: "", amount: undated, undated } as any], id, "Loyer", paid);
    expect([kept([fc("a", 900, 1)], 900, "a", 900), kept([fc("a", 900, 1)], 880, "a", 900), kept([fc("a", 900, 1)], 940, "a", 900)]).toEqual([0, 0, 40]);
    // Loyer de chacun : payer celui de l'un ne retire pas celui de l'autre, déjà dans le total du mois
    const two = [fc("a", 900, 1), fc("b", 400, 5)]; expect(kept(two, 900, "b", 400)).toBe(900); expect(kept(two, 1300, "b", 400)).toBe(900); expect(kept(two, 400, "a", 900)).toBe(400);
  });
});
