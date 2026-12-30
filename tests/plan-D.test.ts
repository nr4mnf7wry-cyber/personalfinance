// Plan pluriannuel — intégration (agent D) : versions enregistrées (Ce mois, Vue d'ensemble), objectifs et projection
// d'après le plan, comparaison unique des dates, re-forecast et comparaison des versions.
import { describe, expect, it } from "vitest";
import { computeCalendarMonth } from "@/lib/calendar/month";
import { runMonteCarlo } from "@/lib/finance/montecarlo";
import { computePlan, type PlanInput } from "@/lib/fplan/computePlan";
import { migrationComparison, showMigration } from "@/lib/goals/legacy/migration";
import { goalView } from "@/lib/goals/verdict";
import type { VersionFull, VersionSummary } from "@/lib/hooks/usePlanData";
import { netOfDebts, netWorthAllocation, planProjectionInput, pointDate, pointLabel } from "@/lib/plan/planProjection";
import { actualsByYear, compareVersions, entriesActualGroups, leafLines, planMonth, planVsActual, planYearTotals, planYtd, reforecastVersion, versionFromResult, PLAN_GROUPS } from "@/lib/plan/planVersions";
import { goalPlanYear, preparePlanYear } from "@/lib/plan/planYear";
import { fixture } from "./fplan/fixture";

const asVersion = (input: PlanInput, label = "Plan", type: "plan" | "reforecast" = "plan"): VersionFull => {
  const r = computePlan(input);
  const v = versionFromResult(r, { label, type, settingsSnapshot: {}, overrides: input.overrides, activate: true });
  return { id: `${type}-${v.baseYear}`, label, type, status: "active", baseYear: v.baseYear, horizon: v.horizon, asOf: v.asOf, createdAt: "2026-12-29T00:00:00Z", checks: v.checks, settingsSnapshot: {}, lines: v.lines };
};
const deepFreeze = <T,>(o: T): T => { if (o && typeof o === "object") { Object.values(o as object).forEach(deepFreeze); Object.freeze(o); } return o; };

describe("version enregistrée : mêmes chiffres que la grille", () => {
  const input = fixture({ horizon: 5 });
  const r = computePlan(input);
  const v = asVersion(input);
  it("année de base = N+1, cellules de N (atterrissage) à N+X, répartition mensuelle par année", () => {
    expect(v.baseYear).toBe(2027); expect(v.horizon).toBe(5);
    const l = v.lines.find((x) => x.key === "fix:fc:fc1")!;
    expect(l.cells.map((c) => c.year)).toEqual([2026, 2027, 2028, 2029, 2030, 2031]);
    expect(l.cells[0].months).toBeNull();
    for (const c of l.cells.slice(1)) expect(c.months!.reduce((a: number, b) => a + (b ?? 0), 0)).toBeCloseTo(c.refValue!, 2);
    const ov = v.lines.find((x) => x.key === "var:cat:Cat2")!.cells.find((c) => c.year === 2027)!;
    expect(ov).toMatchObject({ overridden: true, userValue: 999, baseRefAtOverride: 0 });
  });
  it("totaux annuels de la version = totaux du plan ; capacité = capacité du plan", () => {
    for (const y of r.years) {
      const t = planYearTotals(v, y);
      for (const g of PLAN_GROUPS) expect(t[g]).toBeCloseTo(r.totals.plan[y][g] as number, 2);
      expect(t.capacity).toBeCloseTo(r.capacity.find((c) => c.year === y)!.capacity!, 2);
    }
  });
  it("Ce mois : plan du mois par groupe = répartition de la grille ; somme des groupes = capacité du mois", () => {
    for (let m = 1; m <= 12; m++) {
      const pm = planMonth(v, 2027, m);
      for (const g of PLAN_GROUPS) expect(pm[g]).toBeCloseTo(r.monthly[2027][g][m - 1], 2);
      expect(pm.capacity).toBeCloseTo(r.monthly[2027].capacity[m - 1], 2);
      expect(pm.capacity).toBeCloseTo(pm.revenus! - pm.fixes! - pm.variables! - pm.projets!, 2);
    }
    // cumul des 12 mois = annuel (au centime)
    const ytd = planYtd(v, 2027, 12); const y = planYearTotals(v, 2027);
    for (const g of PLAN_GROUPS) expect(ytd[g]).toBeCloseTo(y[g]!, 2);
  });
  it("regroupements et mémo brut hors totaux ; ligne sans répartition listée, jamais 0", () => {
    expect(leafLines(v).some((l) => l.key === "var:pillar:plaisir" || l.key.endsWith(":gross"))).toBe(false);
    const broken: VersionFull = { ...v, lines: v.lines.map((l) => (l.key === "fix:fc:fc1" ? { ...l, cells: l.cells.map((c) => ({ ...c, months: null })) } : l)) };
    const pm = planMonth(broken, 2027, 3);
    expect(pm.missing).toContain("fix:fc:fc1");
    expect(pm.fixes).toBeCloseTo(r.monthly[2027].fixes[2] - (r.lines["fix:fc:fc1"].phasing[2027]?.months[2] ?? 0), 2);
  });
  it("plan vs réel : écart = réel − plan, défavorable selon le sens", () => {
    const rows = planVsActual({ revenus: 5000, fixes: 2000, variables: 1500, projets: 0, capacity: 1500 }, { revenus: 4800, fixes: 2000, variables: 1700, projets: 0, capacity: 1100 });
    expect(rows.map((x) => [x.key, x.delta, x.adverse])).toEqual([["revenus", -200, true], ["fixes", 0, false], ["variables", 200, true], ["projets", 0, false], ["capacity", -400, true]]);
    expect(planVsActual({ revenus: null, fixes: 1, variables: 1, projets: 0, capacity: null }, { revenus: 1, fixes: 1, variables: 1, projets: 0, capacity: -1 })[0].delta).toBeNull();
  });
  it("réel du mois par groupe : mêmes règles que le réel du plan (projet retiré de sa catégorie)", () => {
    const entries = [{ year: 2027, month: 3, group: "revenus" as const, category: "Salaire", amount: 3200 }, { year: 2027, month: 3, group: "fixes" as const, category: "Loyer", amount: 900 },
      { year: 2027, month: 3, group: "variables" as const, category: "Courses", amount: 450 }, { year: 2027, month: 3, group: "variables" as const, category: "Mariage", amount: 300, projectId: "g0" }];
    const days = [{ year: 2027, month: 3, group: "variables", category: "Courses", amount: 50, projectId: "g1" }];
    const a = entriesActualGroups(entries, days, 2027, [3]);
    expect(a).toMatchObject({ revenus: 3200, fixes: 900, variables: 400, projets: 350, capacity: 1550 });
    expect(entriesActualGroups(entries, [], 2027, [4])).toMatchObject({ revenus: null, capacity: null }); // mois sans saisie : inconnu
  });
});

describe("Ce mois : épargne visée selon le plan actif", () => {
  const input = fixture({ horizon: 5 }); const v = asVersion(input); const r = computePlan(input);
  const base = { year: 2027, month: 3, dayEntries: [], monthLines: [{ group: "revenus", category: "Salaire", amount: 6000 }], fixedCosts: [], plannedSavings: 300, today: new Date(2027, 2, 10) };
  it("plan actif : épargne visée = capacité du mois du plan (« plan ») et entre dans le reste à dépenser", () => {
    const planSavings = planMonth(v, 2027, 3).capacity!;
    expect(planSavings).toBeCloseTo(r.monthly[2027].capacity[2], 2);
    const c = computeCalendarMonth({ ...base, flow: { expectedIncome: 6000, startConfirmedAt: "2027-03-01" }, planSavings });
    expect(c.totals).toMatchObject({ savingsGoal: planSavings, savingsGoalSource: "plan" });
    expect(c.totals.reste).toBeCloseTo(6000 - planSavings, 2);
  });
  it("valeur confirmée du mois prioritaire ; sans plan : comportement inchangé (versements des objectifs)", () => {
    expect(computeCalendarMonth({ ...base, flow: { savingsGoal: 500, startConfirmedAt: "x" }, planSavings: 1234 }).totals).toMatchObject({ savingsGoal: 500, savingsGoalSource: "confirmé" });
    expect(computeCalendarMonth({ ...base, flow: null }).totals).toMatchObject({ savingsGoal: 300, savingsGoalSource: "estimé" });
    expect(computeCalendarMonth({ ...base, flow: null, planSavings: null }).totals).toMatchObject({ savingsGoal: 300, savingsGoalSource: "estimé" });
  });
});

describe("objectifs et projection : mêmes chiffres dans tout le pipeline", () => {
  const input = fixture({ horizon: 5 });
  const r = computePlan(input);
  it("allocation = capacité ; versements des objectifs = allocation ; vue d'un objectif = son résultat du plan", () => {
    for (const a of r.allocation.years) {
      if (a.capacity != null && a.capacity > 0) expect(a.reserve! + a.pension! + a.goalsTotal! + a.prepayment! + a.investments!).toBeCloseTo(a.capacity, 2);
      expect(r.goals.reduce((s, g) => s + (g.fundedByYear[a.year] ?? 0), 0)).toBeCloseTo(a.goalsTotal ?? 0, 2);
    }
    const g = r.goals.find((x) => x.id === "w")!;
    const v = goalView(g, { target: 150000, current: 20000 }, r.years[0]);
    expect(v.perMonth).toBeCloseTo((g.fundedByYear[2027] ?? 0) / 12, 2);
    expect(v).toMatchObject({ status: g.status, completionYear: g.completionYear, options: g.options, inPlan: true });
  });
  it("prolongée à 10 ans : épargne annuelle choisie après le plan ; actifs selon leur évolution, dettes selon l'échéancier", () => {
    const zero = Object.fromEntries(["equity", "bond", "cash", "real_estate"].map((k) => [k, { expectedReturnPct: 0, volatilityPct: 0 }])) as any;
    const base = { startValue: 10000, from: { year: 2027, month: 1 }, capacity: [2027, 2028, 2029].map((year) => ({ year, capacity: 6000 })), allocation: { equity: 0, bond: 0, cash: 100, real_estate: 0 }, assets: zero, inflationPct: 2, goals: [{ id: "g", name: "G", target: 1000, completionYear: 2033 }], runs: 100, seed: 1 };
    const plan = planProjectionInput(base)!; const p = planProjectionInput({ ...base, extend: { years: 10, perYear: 4000 } })!;
    expect([plan.input.years, plan.milestones.length]).toEqual([3, 0]);
    expect(p.input.years).toBe(10); expect(p.added.map((x) => x.amount)).toEqual([6000, 6000, 6000, ...Array(7).fill(4000)]); expect(p.milestones[0]).toMatchObject({ year: 2033, yearOffset: 7 });
    const flat = (v: number) => Array(11).fill(v);
    const net = netOfDebts(runMonteCarlo(p.input), flat(150000).map((v, k) => v - k * 5000), flat(300000).map((v, k) => v + k * 6000));
    expect(net.p50[0]).toBeCloseTo(10000 + 300000 - 150000, 0);
    expect(net.p50[10]).toBeCloseTo(10000 + 18000 + 28000 + 360000 - 100000, 0);
    // année du plan inconnue : rien n'est prolongé
    expect(planProjectionInput({ ...base, capacity: [{ year: 2027, capacity: 1000 }, { year: 2028, capacity: null }], extend: { years: 10, perYear: 4000 } })!.input.years).toBe(1);
  });
  it("projection selon le plan : sans rendement ni inflation, patrimoine final = actuel + somme des capacités du plan", () => {
    const zero = { equity: { expectedReturnPct: 0, volatilityPct: 0 }, bond: { expectedReturnPct: 0, volatilityPct: 0 }, cash: { expectedReturnPct: 0, volatilityPct: 0 }, real_estate: { expectedReturnPct: 0, volatilityPct: 0 } };
    const p = planProjectionInput({ startValue: 100000, from: { year: 2027, month: 1 }, capacity: r.capacity, monthly: r.monthly, allocation: { equity: 60, bond: 20, cash: 20, real_estate: 0 }, assets: zero, inflationPct: 0,
      goals: r.goals.map((g) => ({ id: g.id, name: g.id, target: 1000, completionYear: g.completionYear })), runs: 100, seed: 1 })!;
    expect(p.input.years).toBe(5);
    const sum = r.capacity.reduce((s, c) => s + c.capacity!, 0);
    const out = runMonteCarlo(p.input);
    expect(out.deterministic.nominal[5]).toBeCloseTo(100000 + sum, 0);
    expect(out.nominal.p50[5]).toBeCloseTo(100000 + sum, 0);
    expect(p.added.map((x) => x.amount)).toEqual(r.capacity.map((c) => c.capacity));
    // objectifs en jalons : année d'atteinte du plan
    for (const m of p.milestones) expect(m.year).toBe(r.goals.find((g) => g.id === m.id)!.completionYear);
  });
  it("année entamée : seuls les mois restants du plan ; mois avant la 1re année du plan non ajoutés (signalé)", () => {
    const zero = Object.fromEntries(["equity", "bond", "cash", "real_estate"].map((k) => [k, { expectedReturnPct: 0, volatilityPct: 0 }])) as any;
    const p = planProjectionInput({ startValue: 0, from: { year: 2027, month: 10 }, capacity: r.capacity, monthly: r.monthly, allocation: { equity: 0, bond: 0, cash: 100, real_estate: 0 }, assets: zero, inflationPct: 0, goals: [], runs: 100, seed: 1 })!;
    expect(p.added[0]).toEqual({ year: 2027, amount: Math.round(r.monthly[2027].capacity.slice(9).reduce((a, b) => a + b, 0) * 100) / 100 });
    const q = planProjectionInput({ startValue: 0, from: { year: 2026, month: 12 }, capacity: r.capacity, allocation: { equity: 0, bond: 0, cash: 100, real_estate: 0 }, assets: zero, inflationPct: 0, goals: [], runs: 100, seed: 1 })!;
    expect(q.flags).toContain("months_before_plan"); expect(q.input.years).toBe(5);
    const unknown = planProjectionInput({ startValue: 0, from: { year: 2027, month: 1 }, capacity: [{ year: 2027, capacity: 1000 }, { year: 2028, capacity: null }, { year: 2029, capacity: 500 }], allocation: { equity: 0, bond: 0, cash: 100, real_estate: 0 }, assets: zero, inflationPct: 0, goals: [], runs: 100, seed: 1 })!;
    expect(unknown.added).toEqual([{ year: 2027, amount: 1000 }]); expect(unknown.flags).toContain("capacity_unknown:2028");
  });
  it("libellés des points : départ, fins d'année ou mois de départ", () => {
    const M = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
    expect([0, 1, 2].map((k) => pointLabel({ year: 2027, month: 1 }, k, M))).toEqual(["Auj.", "fin 2027", "fin 2028"]);
    expect(pointLabel({ year: 2026, month: 12 }, 2, M)).toBe("déc. 2028");
  });
  it("répartition du patrimoine net (même règle que la projection probabiliste)", () => {
    expect(netWorthAllocation({ liquidBalance: 2000, privateInvestedValue: 0, portfolio: { items: [{ key: "a", valueEur: 6000 }, { key: "b", valueEur: 2000 }] }, instruments: [{ id: "a", assetClass: "equity" }, { id: "b", assetClass: "bond" }] }))
      .toEqual({ equity: 60, bond: 20, cash: 20, real_estate: 0 });
  });
});

describe("comparaison unique « Nouvelles dates prévues »", () => {
  const today = new Date(2026, 11, 29);
  const goal = (id: string, target: number, current: number, type: "project" | "wealth" = "project") => ({ id, name: id, type, priority: 1, target, current, targetDate: new Date(2028, 11, 1) });
  const outcome = (id: string, completionYear: number | null) => ({ id, fundedByYear: {}, valueByYear: {}, completionYear, completionBeyondHorizon: false, probability: null, status: "on_track" as const, gap: 0, options: [], explain: { steps: [], monthsUsed: [], flags: [] } });
  it("ancienne date (versement prévu, intérêts composés) face à l'année du plan", () => {
    const rows = migrationComparison([
      { input: goal("a", 12000, 0), monthlyPlanned: 500, expectedReturnPct: null }, // 24 mois → déc. 2028
      { input: goal("b", 12000, 0), monthlyPlanned: 1000, expectedReturnPct: null }, // 12 mois → déc. 2027
      { input: goal("c", 12000, 0), monthlyPlanned: null, expectedReturnPct: null }, // aucun versement : pas de date
    ], [outcome("a", 2028), outcome("b", 2029), outcome("c", 2030)], null, today);
    expect(rows.map((r) => [r.id, r.oldYear, r.newYear, r.change])).toEqual([["a", 2028, 2028, "same"], ["b", 2027, 2029, "later"], ["c", null, 2030, "unknown"]]);
    expect(rows[0].oldDate?.getMonth()).toBe(11);
  });
  it("objectif d'investissement : rendement propre, sinon celui des Hypothèses (règle de l'ancien écran)", () => {
    const own = migrationComparison([{ input: goal("w", 30000, 20000, "wealth"), monthlyPlanned: 0, expectedReturnPct: 10 }], [outcome("w", 2031)], 2, today)[0];
    const shared = migrationComparison([{ input: goal("w", 30000, 20000, "wealth"), monthlyPlanned: 0, expectedReturnPct: null }], [outcome("w", 2031)], 2, today)[0];
    expect(own.oldYear).toBe(2031); expect(shared.oldYear).toBe(2047);
  });
  it("montrée une seule fois, seulement avec un plan actif et des objectifs", () => {
    expect(showMigration(undefined, true, 2)).toBe(true);
    expect(showMigration("2026-12-29T10:00:00Z", true, 2)).toBe(false);
    expect(showMigration(undefined, false, 2)).toBe(false);
    expect(showMigration(undefined, true, 0)).toBe(false);
  });
});

describe("re-forecast et comparaison des versions", () => {
  // Plan v1 de 2026 (préparé fin 2025) puis re-forecast avec le réel 2026 jusqu'en septembre
  const v1Input = { ...fixture({ horizon: 4 }), asOf: { year: 2025, month: 12 }, overrides: [] };
  const plan = deepFreeze(asVersion(v1Input));
  const before = JSON.stringify(plan);
  const rfInput = fixture({ horizon: 4 });
  const rf = computePlan(rfInput);
  const out = reforecastVersion(rf, plan, { settingsSnapshot: { horizon: 4 }, overrides: rfInput.overrides })!;
  it("nouvelle version « reforecast » active de la même année ; le plan d'origine est inchangé", () => {
    expect(plan.baseYear).toBe(2026);
    expect(JSON.stringify(plan)).toBe(before);
    expect(out).toMatchObject({ type: "reforecast", baseYear: 2026, horizon: 4, activate: true, asOf: { year: 2026, month: 9 } });
    for (const l of out.lines) for (const c of l.cells) { expect(c.year).toBeGreaterThanOrEqual(2026); expect(c.year).toBeLessThanOrEqual(2029); }
    // 2026 = atterrissage avec le réel à date
    expect(out.lines.find((l) => l.key === "fix:fc:fc1")!.cells.find((c) => c.year === 2026)!.refValue).toBe(rf.lines["fix:fc:fc1"].landing.landing);
    expect(reforecastVersion(computePlan(v1Input), plan, { settingsSnapshot: {} })).toBeNull(); // pas l'année du plan
  });
  it("Plan v1 · Re-forecast · Réel par ligne et par année, Δ = re-forecast − plan, Δ réel = réel − plan", () => {
    const acts = actualsByYear(rfInput.actuals);
    const rows = compareVersions(plan, { baseYear: out.baseYear, horizon: out.horizon, lines: out.lines }, acts);
    const k = "rev:cat:Autre1"; const row = rows.find((x) => x.key === k)!;
    const c26 = row.years.find((c) => c.year === 2026)!;
    const p = plan.lines.find((l) => l.key === k)!.cells.find((c) => c.year === 2026)!.refValue!;
    const f = rf.lines[k].landing.landing!;
    const ytd = rfInput.actuals[k].filter((a) => a.year === 2026).reduce((s, a) => s + a.amount!, 0);
    expect(c26).toEqual({ year: 2026, plan: p, reforecast: f, actual: Math.round(ytd * 100) / 100, delta: Math.round((f - p) * 100) / 100, deltaActual: Math.round((ytd - p) * 100) / 100 });
    expect(row.years.map((c) => c.year)).toEqual([2026, 2027, 2028, 2029]);
    // capacité : plan = totaux de la version ; re-forecast = totaux du re-forecast
    const cap = rows.find((x) => x.key === "capacity")!.years[1];
    expect(cap.plan).toBeCloseTo(planYearTotals(plan, 2027).capacity!, 2);
    expect(cap.reforecast).toBeCloseTo(rf.capacity.find((c) => c.year === 2027)!.capacity!, 2);
    expect(cap.actual).toBeNull(); // aucun réel en 2027
  });
  it("sans re-forecast : colonnes re-forecast et Δ vides (null), jamais 0", () => {
    const rows = compareVersions(plan, null, {});
    expect(rows[0].years[0]).toMatchObject({ reforecast: null, actual: null, delta: null, deltaActual: null });
  });
});

describe("année du plan et invitation annuelle", () => {
  const v = (baseYear: number, status: VersionSummary["status"] = "active"): VersionSummary => ({ id: `v${baseYear}${status}`, label: "", type: "plan", status, baseYear, horizon: 5, asOf: { year: baseYear - 1, month: 9 }, createdAt: `${baseYear - 1}-10-01`, checks: [] });
  it("objectifs : plan actif N+1, sinon N, sinon plan de référence selon le mois de préparation", () => {
    expect(goalPlanYear([v(2027)], { year: 2026, month: 12 }, 10)).toBe(2027);
    expect(goalPlanYear([v(2027)], { year: 2027, month: 3 }, 10)).toBe(2027);
    expect(goalPlanYear([], { year: 2027, month: 3 }, 10)).toBe(2027);
    expect(goalPlanYear([], { year: 2027, month: 11 }, 10)).toBe(2028);
    expect(goalPlanYear([v(2027), v(2028, "draft")], { year: 2027, month: 11 }, 10)).toBe(2027);
  });
  it("« Préparer le plan N+1 » du mois de préparation à décembre, sans plan N+1 actif", () => {
    expect(preparePlanYear([v(2027)], { year: 2027, month: 9 }, 10)).toBeNull();
    expect(preparePlanYear([v(2027)], { year: 2027, month: 10 }, 10)).toBe(2028);
    expect(preparePlanYear([v(2027), v(2028)], { year: 2027, month: 12 }, 10)).toBeNull();
    expect(preparePlanYear([v(2028, "draft")], { year: 2027, month: 11 }, 10)).toBe(2028);
    expect(preparePlanYear(null, { year: 2027, month: 11 }, 10)).toBeNull();
  });
});

describe("projection selon le plan : dettes supérieures aux actifs", () => {
  it("actifs simulés − capital restant dû : pas de remontée artificielle à 0", () => {
    // 10 000 € d'actifs, 160 000 € de dette, 5 000 €/an remboursés, rendement nul, 6 000 €/an d'épargne
    const cash = { expectedReturnPct: 0, volatilityPct: 0 }; const a0 = { equity: cash, bond: cash, cash, real_estate: cash } as any;
    const p = planProjectionInput({ startValue: 10000, from: { year: 2027, month: 1 }, capacity: [2027, 2028, 2029].map((year) => ({ year, capacity: 6000 })), allocation: { equity: 0, bond: 0, cash: 100, real_estate: 0 }, assets: a0, inflationPct: 0, goals: [], runs: 100, seed: 1 })!;
    const net = netOfDebts(runMonteCarlo(p.input), [160000, 155000, 150000, 145000]);
    expect(net.p50[0]).toBe(-150000); expect(net.p50[1]).toBeCloseTo(-139000, 0); expect(net.p50[3]).toBeCloseTo(-117000, 0);
  });
  it("dates des points : fin du mois de départ, puis chaque année", () => {
    expect(pointDate({ year: 2027, month: 1 }, 0).toDateString()).toBe(new Date(2026, 11, 31).toDateString());
    expect(pointDate({ year: 2026, month: 12 }, 1).toDateString()).toBe(new Date(2027, 10, 30).toDateString());
  });
});
