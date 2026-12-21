// Flux du mois et moteur d'objectifs — montants calculés à la main dans les commentaires.
import { describe, test, expect } from "vitest";
import type { Entry } from "@/lib/finance/aggregate";
import { computeMonthFlow, averageCapacity, softLimitStatus, suggestedProjects, plannedAllocations } from "@/lib/flux/flow";
import { planGoal, allocate, requiredMonthly, monthsToReach, valueAfter, projectTracking, calculatedTarget, accelerate } from "@/lib/goals/plan";

const e = (year: number, month: number, group: Entry["group"], category: string, amount: number): Entry => ({ year, month, group, category, amount });
// 6 mois réguliers : salaire 3 000, loyer 900, assurance 100, courses 400, épargne 300
const hist: Entry[] = [];
for (let m = 6; m <= 11; m++) hist.push(e(2026, m, "revenus", "Salaire", 3000), e(2026, m, "fixes", "Loyer", 900), e(2026, m, "fixes", "Assurance", 100), e(2026, m, "variables", "Courses", 400), e(2026, m, "epargne", "ETF", 300));
const today = new Date(2026, 11, 15); // 15 décembre 2026

describe("flux du mois", () => {
  test("cascade avec charges fixes saisies", () => {
    const f = computeMonthFlow(hist, 2026, 11, { today, goals: [{ id: "g1", name: "Mariage", monthlyPlanned: 250, fundingSource: "reste-libre", status: "funding" }] });
    expect(f.netIncome).toBe(3000); expect(f.fixed).toBe(1000); expect(f.fixedSource).toBe("saisie");
    expect(f.disponible).toBe(2000);                       // 3 000 − 1 000
    expect(f.resteLibre).toBe(2000 - 400 - 300 - 250);     // = 1 050
    expect(f.complete).toBe(true);
  });
  test("mois en cours : charges fixes prévues par les Récurrents, puis confirmées", () => {
    const cur = [...hist, e(2026, 12, "revenus", "Salaire", 3000), e(2026, 12, "variables", "Courses", 120)];
    const f = computeMonthFlow(cur, 2026, 12, { today });
    expect(f.fixedSource).toBe("recurrents"); expect(f.fixed).toBe(1000); expect(f.complete).toBe(false);
    const g = computeMonthFlow(cur, 2026, 12, { today, row: { year: 2026, month: 12, fixedConfirmed: 1080 } });
    expect(g.fixedSource).toBe("confirme"); expect(g.disponible).toBe(1920); expect(g.resteLibre).toBe(1920 - 120);
  });
  test("revenus non saisis : rien n'est inventé", () => {
    const f = computeMonthFlow(hist, 2027, 1, { today });
    expect(f.netIncome).toBeNull(); expect(f.disponible).toBeNull(); expect(f.resteLibre).toBeNull();
  });
  test("objectifs financés par les investissements : pas comptés deux fois", () => {
    const a = plannedAllocations([{ id: "a", name: "Retraite", monthlyPlanned: 300, fundingSource: "investissements", status: "funding" }, { id: "b", name: "Voyage", monthlyPlanned: 100, fundingSource: null, status: "funding" }, { id: "c", name: "Clos", monthlyPlanned: 50, fundingSource: null, status: "closed" }]);
    expect(a.map((x) => x.goalId)).toEqual(["b"]);
  });
  test("capacité moyenne (3 000 − 1 000 − 400 − 300 = 1 300) et historique insuffisant", () => {
    expect(averageCapacity(hist, 2026, 12)).toEqual({ value: 1300, months: 6 });
    expect(averageCapacity(hist.filter((x) => x.month >= 10), 2026, 12).value).toBeNull();
  });
  test("limites indicatives : seulement si activées", () => {
    const s = softLimitStatus(hist, [{ name: "Courses", group: "variables", softLimit: 450, softLimitOn: true }, { name: "Loisirs", group: "variables", softLimit: 100, softLimitOn: false }], 2026, 11);
    expect(s).toHaveLength(1); expect(s[0].level).toBe("near"); // 400 / 450 = 89 %
  });
  test("catégorie « Mariage » proposée comme projet, sauf si déjà liée", () => {
    const cats = [{ name: "Mariage", group: "variables" }, { name: "Courses", group: "variables" }];
    expect(suggestedProjects(cats, [])).toEqual(["Mariage"]);
    expect(suggestedProjects(cats, [{ name: "Notre mariage", linkedCategory: "Mariage" }])).toEqual([]);
  });
});

describe("moteur d'objectifs", () => {
  test("formules : versement requis et durée, sans et avec rendement", () => {
    expect(requiredMonthly(12000, 0, 24, 0)).toBe(500);
    expect(monthsToReach(12000, 0, 500, 0)).toBe(24);
    const i = Math.pow(1.05, 1 / 12) - 1; const v = requiredMonthly(100000, 10000, 120, i)!;
    expect(Math.abs(valueAfter(10000, v, 120, i) - 100000)).toBeLessThan(0.01);
  });
  test("projet dans les temps / à risque / irréalisable, avec options chiffrées", () => {
    const base = { id: "m", name: "Mariage", type: "project" as const, priority: 1, target: 15000, current: 6000, targetDate: new Date(2027, 11, 1), expectedReturnPct: null };
    // 12 mois restants (déc. 2026 → déc. 2027) : (15 000 − 6 000) / 12 = 750 €/mois
    const ok = planGoal({ ...base, monthlyPlanned: 750 }, 1300, today);
    expect(ok.monthsLeft).toBe(12); expect(ok.required).toBe(750); expect(ok.feasibility).toBe("on_track"); expect(ok.pct).toBe(0.4);
    const risk = planGoal({ ...base, monthlyPlanned: 600 }, 1300, today);
    expect(risk.feasibility).toBe("at_risk");
    expect(risk.options.map((o) => [o.kind, o.value])).toEqual([["increase", 150], ["delay", 3], ["reduce", 1800]]);
    expect(risk.options[0].label.replace(/\s/g, " ")).toBe("+150 €/mois"); // 9 000/600 = 15 mois ; 6 000 + 7 200 = 13 200
    expect(planGoal({ ...base, monthlyPlanned: 600 }, 700, today).feasibility).toBe("not_feasible");
  });
  test("données manquantes : statut inconnu, jamais zéro", () => {
    const p = planGoal({ id: "x", name: "X", type: "project", priority: 1, target: 5000, current: null, targetDate: null, monthlyPlanned: 100, expectedReturnPct: null }, 1000, today);
    expect(p.required).toBeNull(); expect(p.feasibility).toBe("unknown"); expect(p.reasons).toContain("Montant actuel inconnu");
  });
  test("jalons : date atteinte d'après les versements", () => {
    const p = planGoal({ id: "m", name: "M", type: "project", priority: 1, target: 1000, current: 600, targetDate: new Date(2027, 5, 1), monthlyPlanned: 100, expectedReturnPct: null,
      contributions: [{ year: 2026, month: 9, amount: 300 }, { year: 2026, month: 10, amount: 300 }] }, null, today);
    expect(p.milestones[0].reached?.getMonth()).toBe(8); // 300 ≥ 250 en septembre
    expect(p.milestones[1].reached?.getMonth()).toBe(9); // 600 ≥ 500 en octobre
    expect(p.milestones[3].projected?.getMonth()).toBe(3); // 400 restants à 100 €/mois → avril 2027
  });
  test("cascade par priorité et dépassement en montants fixes", () => {
    const g = [{ id: "a", priority: 2, required: 500, monthlyPlanned: 500 }, { id: "b", priority: 1, required: 900, monthlyPlanned: 900 }];
    const w = allocate(g, 1300, "priority");
    expect(w.lines).toEqual([{ id: "b", amount: 900, shortfall: 0 }, { id: "a", amount: 400, shortfall: 100 }]);
    expect(allocate(g, 1300, "fixed").exceeds).toBe(true);
  });
  test("cible calculée et accélération", () => {
    expect(calculatedTarget("reserve", { reserveMonths: 3, avgFixed: 1000 })).toBe(3000);
    expect(calculatedTarget("reserve", { reserveMonths: 3, avgFixed: null })).toBeNull();
    expect(accelerate({ id: "m", name: "M", type: "project", priority: 1, target: 1200, current: 0, targetDate: null, monthlyPlanned: 100, expectedReturnPct: null }, 200, today)?.getMonth()).toBe(5);
  });
  test("suivi d'un projet : mis de côté, dépensé par ligne, non affecté", () => {
    const t = projectTracking({ target: 15000, contributions: [{ amount: 6000 }], lines: [{ id: "l1", name: "Salle", budget: 5000 }, { id: "l2", name: "Traiteur", budget: 6000 }],
      spending: [{ amount: 2000, lineId: "l1" }, { amount: 300, lineId: null }] });
    expect(t).toMatchObject({ setAside: 6000, spent: 2300, available: 3700, remainingToSave: 9000, unassigned: 300, budgetTotal: 11000, overBudget: false });
    expect(t.lines[0]).toMatchObject({ spent: 2000, left: 3000 });
  });
});
