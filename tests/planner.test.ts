// Planificateur : postes du mois, « à planifier », versements d'objectifs, vue Liste = barre de synthèse.
import { describe, it, expect } from "vitest";
import { occurrence, type FixedCost } from "@/lib/calendar/fixedCosts";
import { computeCalendarMonth } from "@/lib/calendar/month";
import { buildPlanner, goalDate, type PlannedRow } from "@/lib/planner/model";

const fc = (o: Partial<FixedCost>): FixedCost => ({ id: "f", name: "Loyer", category: "Loyer", amount: 900, dayOfMonth: 5, frequency: "monthly", startYear: 2026, startMonth: 1, endDate: null, autoPaid: false, provision: false, overrides: null, confirmed: true, ...o });
const days = [
  { id: "1", date: "2026-12-05", group: "fixes" as const, category: "Loyer", amount: 900, fixedCostId: "f" },
  { id: "2", date: "2026-12-03", group: "variables" as const, category: "Courses", amount: 120 },
  { id: "3", date: "2026-12-01", group: "revenus" as const, category: "Salaire", amount: 3000 },
  { id: "4", date: "2026-12-08", group: "variables" as const, category: "Cadeaux", amount: 80 },
];
const lines = [{ group: "fixes", category: "Loyer", amount: 900, undated: 0 }, { group: "variables", category: "Courses", amount: 420, undated: 300 },
  { group: "revenus", category: "Salaire", amount: 3000, undated: 0 }, { group: "variables", category: "Cadeaux", amount: 80, undated: 0 }];
const planned: PlannedRow[] = [
  { id: "p1", year: 2026, month: 12, date: "2026-12-20", name: "Sapin", group: "variables", category: "Loisirs", amount: 60 },
  { id: "p2", year: 2026, month: 12, date: null, name: "Pneus hiver", group: "variables", category: "Voiture", amount: 400 },
  { id: "p3", year: 2026, month: 12, date: "2026-12-08", name: "Cadeau Léa", group: "variables", category: "Cadeaux", amount: 75, paidEntryId: "4" },
];
const goals = [{ id: "g1", name: "Mariage", monthlyPlanned: 300, contributionDay: 25 }, { id: "g2", name: "Réserve", monthlyPlanned: 100, contributionDay: null }, { id: "g3", name: "Fermé", monthlyPlanned: 50, status: "closed" }];
const fixedCosts = [fc({}), fc({ id: "g", name: "Internet", category: "Internet", amount: 50, dayOfMonth: 20, overrides: { "2026-12": { unscheduled: true } } })];
const today = new Date(2026, 11, 11);
const cal = computeCalendarMonth({ year: 2026, month: 12, dayEntries: days, monthLines: lines, fixedCosts, flow: { expectedIncome: 3200, savingsGoal: null, startConfirmedAt: "2026-12-01" }, plannedSavings: 400, today, plannedItems: planned });
const P = buildPlanner({ year: 2026, month: 12, cal, days, lines, planned, contributions: [{ id: "c1", goalId: "g1", year: 2026, month: 12, amount: 300, source: "plan" }], goals,
  categories: [{ name: "Courses", group: "variables" }, { name: "Restaurants", group: "variables" }, { name: "Salaire", group: "revenus" }], today: "2026-12-11" });

describe("charges fixes à planifier", () => {
  it("sans date ce mois-ci : toujours comptée, mais absente des jours", () => {
    const o = occurrence(fixedCosts[1], 2026, 12)!;
    expect(o.unscheduled).toBe(true);
    expect(cal.totals.fixedScheduled).toBe(50);
    expect(cal.days.some((d) => d.planned.some((p) => p.fixedCostId === "g"))).toBe(false);
    expect(P.panel.a_planifier.map((i) => i.key)).toContain("fc:g");
  });
});

describe("totaux avec dépenses planifiées", () => {
  it("seules les dépenses prévues non payées réduisent le reste (jamais deux fois)", () => {
    expect(cal.totals.plannedScheduled).toBe(460); // 60 + 400 ; la payée (75) est déjà dans Cadeaux
    expect(cal.totals.reste).toBe(3200 - 950 - 400 - 500 - 460);
  });
  it("sans dépense prévue : même résultat qu'avant", () => {
    const c0 = computeCalendarMonth({ year: 2026, month: 12, dayEntries: days, monthLines: lines, fixedCosts, flow: null, plannedSavings: 400, today });
    expect(c0.totals.plannedScheduled).toBe(0);
    expect(c0.totals.reste).toBe(3000 - 950 - 400 - 500);
  });
});

describe("postes du mois", () => {
  it("groupes : revenus, charges fixes, planifiées, à planifier, variables (catégories à 0 visibles)", () => {
    expect(P.panel.fixes.map((i) => i.key)).toEqual(["fc:f"]);
    expect(P.panel.planifiees.map((i) => i.key)).toEqual(["pi:p3", "pi:p1", "goal:g1"]);
    expect(P.panel.a_planifier.map((i) => i.key).sort()).toEqual(["fc:g", "goal:g2", "pi:p2"]);
    expect(P.panel.variables.find((i) => i.name === "Restaurants")).toMatchObject({ amount: 0, status: "planned" });
  });
  it("statuts : payé, prévu, à planifier, en retard", () => {
    const by = (k: string) => P.items.find((i) => i.key === k)!;
    expect(by("fc:f").status).toBe("paid");
    expect(by("pi:p3")).toMatchObject({ status: "paid", paidAmount: 80 });
    expect(by("pi:p2").status).toBe("unscheduled");
    expect(by("goal:g1")).toMatchObject({ status: "paid", date: "2026-12-25", paidAmount: 300 });
    expect(P.items.some((i) => i.key === "goal:g3")).toBe(false);
  });
  it("le paiement d'un poste n'apparaît pas une seconde fois comme dépense", () => {
    expect(P.items.some((i) => i.key === "en:4")).toBe(false);
    expect(P.items.some((i) => i.key === "en:1")).toBe(false);
    expect(P.byDay.get("2026-12-03")?.map((i) => i.key)).toEqual(["en:2"]);
  });
  it("versement d'objectif : jour du mois ou à planifier, jamais de jour par défaut", () => {
    expect(goalDate({ id: "x", name: "x", monthlyPlanned: 1, contributionDay: 31 }, 2027, 2)).toBe("2027-02-28");
    expect(goalDate({ id: "x", name: "x", monthlyPlanned: 1, contributionDay: null }, 2027, 2)).toBeNull();
    expect(goalDate({ id: "x", name: "x", monthlyPlanned: 1, contributionDay: 5, contributionOverrides: { "2027-02": { unscheduled: true } } }, 2027, 2)).toBeNull();
    expect(goalDate({ id: "x", name: "x", monthlyPlanned: 1, contributionDay: 5, contributionOverrides: { "2027-02": { day: 12 } } }, 2027, 2)).toBe("2027-02-12");
  });
  it("à venir : les 7 prochains jours, non payés", () => {
    expect(P.upcoming.map((i) => i.key)).toEqual([]);
    const P2 = buildPlanner({ year: 2026, month: 12, cal, days, lines, planned, contributions: [], goals, categories: [], today: "2026-12-19" });
    expect(P2.upcoming.map((i) => i.key)).toEqual(["pi:p1", "goal:g1"]);
  });
});

describe("vue Liste = barre de synthèse", () => {
  it("chaque sous-total égale le chiffre de la synthèse, le total égale le reste à dépenser", () => {
    const g = Object.fromEntries(P.list.groups.map((x) => [x.id, x]));
    const sum = (id: string, f: "paid" | "planned") => g[id].rows.reduce((a: number, r: any) => a + (r[f] ?? 0), 0);
    expect(g.revenus.subtotal).toBe(cal.totals.income);
    expect(sum("revenus", "paid") + sum("revenus", "planned")).toBe(3200); // 3000 reçus + 200 attendus
    expect(g.variables.subtotal).toBe(cal.totals.variables);
    expect(sum("variables", "paid")).toBe(cal.totals.variables);
    expect(g.fixes.subtotal).toBe(cal.totals.fixed);
    expect(g.epargne.subtotal).toBe(400);
    expect(P.list.total).toBe(cal.totals.reste);
  });
  it("rien n'est caché : postes à 0 et non planifiés présents", () => {
    const all = P.list.groups.flatMap((x) => x.rows.map((r) => r.key));
    expect(all).toContain("cat:Restaurants"); expect(all).toContain("pi:p2"); expect(all).toContain("goal:g2"); expect(all).toContain("fc:g");
  });
});
