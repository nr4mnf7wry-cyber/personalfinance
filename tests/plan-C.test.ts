// Plan pluriannuel C : assemblage des entrées (buildPlanInput) et aides de la grille (saisie, actions groupées).
import { describe, expect, it } from "vitest";
import type { FixedCost } from "@/lib/calendar/fixedCosts";
import { DEFAULT_ASSUMPTIONS } from "@/lib/finance/montecarlo";
import { computePlan } from "@/lib/fplan/computePlan";
import { DEFAULT_PLAN_SETTINGS } from "@/lib/fplan/settings";
import type { GoalRow } from "@/lib/goals/current";
import { asOfFor, buildPlanInput, PARTNER_LINE, TAX_LINE, type PlanInputRaw } from "@/lib/plan/buildPlanInput";
import type { Ledger } from "@/lib/tax/salarySchema";

const fc = (o: Partial<FixedCost> & { id: string }): FixedCost => ({ name: o.id, category: "Assurances", amount: 100, dayOfMonth: 15, frequency: "monthly", startYear: 2024, startMonth: 1,
  endDate: null, autoPaid: false, provision: false, overrides: null, confirmed: true, archived: false, ...o });
const goal = (o: Partial<GoalRow> & { id: string }): GoalRow => ({ name: o.id, type: "project", targetMode: "amount", targetAmount: 10000, targetDate: "2028-06-01", reserveMonths: null, period: null,
  priority: 1, fundingSource: null, currentMode: "auto", currentAmount: null, monthlyPlanned: null, expectedReturnPct: null, status: "active", linkedCategory: null, debtId: null, archived: false,
  closingSummary: null, closedAt: null, createdAt: "2025-01-01", lines: [], contributions: [], daySpending: [], ...o });
const sline = (month: number, net: number, person = 0, kind = "normal") => ({ id: `${person}-${month}-${kind}`, month, person, kind, gross: net * 1.6, net, benefitsInKind: null, payslip: null, useEstimate: false });
const ledger = (lines: ReturnType<typeof sline>[], cats: { category: string; person: number }[] = [{ category: "Salaire", person: 0 }]): Ledger => ({ lines: lines as any, salaryCategories: cats, form28110: {}, pay: {}, categoryLinks: {} });

function raw(over: Partial<PlanInputRaw> = {}): PlanInputRaw {
  const entries: PlanInputRaw["entries"] = [];
  const balances: PlanInputRaw["balances"] = [];
  for (const y of [2025, 2026]) for (let m = 1; m <= (y === 2025 ? 12 : 11); m++) {
    entries!.push({ year: y, month: m, group: "variables", category: "Courses", amount: 400 + m });
    entries!.push({ year: y, month: m, group: "variables", category: "Sorties", amount: 120 });
    entries!.push({ year: y, month: m, group: "revenus", category: "Salaire", amount: 3000 });
    entries!.push({ year: y, month: m, group: "fixes", category: "Assurances", amount: 100 });
    if (y === 2026 && m === 3) entries!.push({ year: y, month: m, group: "variables", category: "Mariage", amount: 900, projectId: "wed" });
    balances!.push({ year: y, month: m, startBalance: 1000, endBalance: m === 8 && y === 2026 ? null : 1200 });
  }
  return {
    planYear: 2027, today: { year: 2026, month: 12 }, settings: { ...DEFAULT_PLAN_SETTINGS, horizon: 3 }, drivers: [{ type: "inflation", year: 2027, value: 2 }], events: [],
    entries, balances, categories: [{ name: "Courses", group: "variables", pillar: "essentiel" }, { name: "Sorties", group: "variables", pillar: "plaisir" }, { name: "Voyages", group: "variables", pillar: "plaisir" }],
    days: [], planned: [{ year: 2027, month: 7, group: "variables", category: "Voyages", amount: 1500, name: "Rome" }, { year: 2028, month: 5, group: "variables", category: "Mariage", amount: 8000, projectId: "wed" }],
    fixedCosts: [fc({ id: "ins" }), fc({ id: "loan", name: "Prêt auto", category: "Prêts", amount: 300, endDate: "2027-06-30" })],
    ledgers: { n1: ledger(Array.from({ length: 12 }, (_, i) => sline(i + 1, 2900))), n: ledger(Array.from({ length: 11 }, (_, i) => sline(i + 1, 3000))) },
    goals: [{ row: goal({ id: "wed", name: "Mariage", linkedCategory: "Courses" }), target: 10000, current: 2000 }, { row: goal({ id: "cap", type: "wealth", targetDate: "2035-01-01" }), target: 50000, current: 5000 }],
    dividends: [], rates: { EUR: 1 }, taxResults: { 2026: { value: -850, date: "2026-12-01" } }, version: null,
    assumptions: { assets: DEFAULT_ASSUMPTIONS, inflationPct: 2 }, portfolio: null, reserveNow: 6000, pension: { year: 2027, value: 1050 }, debts: [{ id: "d", remaining: 4000 }],
    partner: null, monteCarlo: null, ...over,
  };
}

describe("buildPlanInput", () => {
  it("dernier mois complet : mois précédent pour l'année en cours, décembre pour une année passée", () => {
    expect(asOfFor(2027, { year: 2026, month: 12 })).toEqual({ year: 2026, month: 11 });
    expect(asOfFor(2027, { year: 2027, month: 3 })).toEqual({ year: 2026, month: 12 });
    expect(asOfFor(2029, { year: 2026, month: 12 })).toBeNull();
  });
  const b = buildPlanInput(raw())!;
  const keys = b.input.lines.map((l) => l.key);
  it("lignes : salaire, charges fixes, catégories par pilier, projets, impôt ; salaire exclu des catégories de revenus", () => {
    expect(keys).toEqual(expect.arrayContaining(["rev:salary:0", "rev:salary:0:normal", "fix:fc:ins", "fix:fc:loan", "var:pillar:essentiel", "var:cat:Courses", "var:pillar:plaisir", "proj:goal:wed", TAX_LINE]));
    expect(keys).not.toContain("rev:cat:Salaire");
    expect(b.input.lines.find((l) => l.key === "var:cat:Courses")!.parent).toBe("var:pillar:essentiel");
    expect(b.input.asOf).toEqual({ year: 2026, month: 11 });
  });
  it("catégorie seulement prévue : ligne créée, mois saisis = 0 connu, ponctuel dans l'échéancier", () => {
    const a = b.input.actuals["var:cat:Voyages"];
    expect(a.find((x) => x.year === 2026 && x.month === 5)!.amount).toBe(0);
    expect(b.input.schedules["var:cat:Voyages"]).toEqual([{ year: 2027, month: 7, amount: 1500, kind: "one_off", label: "Rome" }]);
  });
  it("projet : dépenses étiquetées seulement (catégorie liée laissée à sa ligne : jamais deux fois)", () => {
    const p = b.input.actuals["proj:goal:wed"];
    expect(p.find((x) => x.year === 2026 && x.month === 3)!.amount).toBe(900);
    expect(p.find((x) => x.year === 2026 && x.month === 4)!.amount).toBe(0);
    expect(b.input.goals.find((g) => g.id === "wed")!.lineKey).toBe("proj:goal:wed");
    expect(b.input.goals.find((g) => g.id === "cap")!.lineKey).toBeNull();
  });
  it("impôt : hypothèse 2027 = résultat des revenus 2026 ; 2028 inconnue (jamais reconduite en silence)", () => {
    expect(b.input.drivers.filter((d) => d.type === "tax")).toEqual([expect.objectContaining({ year: 2027, value: -850, target: TAX_LINE })]);
    const r = computePlan(b.input);
    expect(r.lines[TAX_LINE].years[2027].value).toBe(-850);
    expect(r.lines[TAX_LINE].years[2028].value).toBeNull();
  });
  it("calcul complet : fin du prêt en juin 2027, pension de Fiscalité, réserve actuelle", () => {
    const r = computePlan(b.input);
    expect(r.lines["fix:fc:loan"].years[2027].value).toBe(1800);
    expect(r.lines["fix:fc:loan"].years[2028].value).toBe(0);
    expect(b.input.allocation).toEqual({ reserveNow: 6000, pensionTaxEfficient: { 2027: 1050 }, debts: [{ id: "d", remaining: 4000 }] });
  });
  it("source illisible : lignes absentes + drapeau, jamais 0", () => {
    const x = buildPlanInput(raw({ fixedCosts: null, ledgers: null, entries: null }))!;
    const ks = x.input.lines.map((l) => l.key);
    expect(ks.some((k) => k.startsWith("fix:fc:") || k.startsWith("rev:salary:") || k.startsWith("var:cat:"))).toBe(false);
    expect(x.flags.map((f) => f.code)).toEqual(expect.arrayContaining(["fixed_costs_unavailable", "salary_unavailable", "entries_unavailable"]));
  });
  it("version : modifications et méthodes reprises ; ligne disparue ignorée", () => {
    const x = buildPlanInput(raw({ version: { lines: [
      { key: "var:cat:Courses", method: "run_rate", methodOverridden: true, phasing: { kind: "even" }, cells: [{ year: 2027, refValue: 5000, userValue: 4800, overridden: true, note: "Moins", baseRefAtOverride: 5000 }, { year: 2028, refValue: 5100, userValue: null, overridden: false }] },
      { key: "var:cat:Ancienne", method: "run_rate", phasing: { kind: "even" }, cells: [{ year: 2027, refValue: 1, userValue: 2, overridden: true }] },
    ] } }))!;
    expect(x.input.overrides).toEqual([{ line: "var:cat:Courses", year: 2027, value: 4800, note: "Moins", baseRefAtOverride: 5000 }]);
    const l = x.input.lines.find((k) => k.key === "var:cat:Courses")!;
    expect([l.method, l.methodOverridden, l.phasing.kind]).toEqual(["run_rate", true, "even"]);
  });
  it("ménage : salaire planifié partagé en lecture seule ; ignoré si le registre contient déjà la personne 1", () => {
    const partner = { id: "m2", name: "Alex", plan: { baseYear: 2026, salary: [{ year: 2027, annual: 36000 }, { year: 2028, annual: null }] } };
    const x = buildPlanInput(raw({ partner }))!;
    expect(x.readOnly).toEqual([PARTNER_LINE]);
    const r = computePlan(x.input);
    expect(r.lines[PARTNER_LINE].years[2027].value).toBe(36000);
    expect(r.lines[PARTNER_LINE].years[2028].value).toBeNull();      // inconnu dans son plan : jamais 0
    expect(r.lines[PARTNER_LINE].years[2029].value).toBeNull();      // reconduit d'une valeur inconnue
    const withP1 = raw({ partner }); withP1.ledgers!.n!.lines.push(sline(1, 2000, 1) as any);
    const y = buildPlanInput(withP1)!;
    expect(y.input.lines.some((l) => l.key === PARTNER_LINE)).toBe(false);
    expect(y.flags.map((f) => f.code)).toContain("partner_in_ledger");
  });
});

describe("grille : saisie, actions groupées, lignes, version", async () => {
  const { applyCellInput, bulkApply, gridCols, gridRows, groupValue, move, setNote, versionPayload, checksForSave, nextVersionLabel } = await import("@/lib/plan/grid");
  const { fixture } = await import("./fplan/fixture");
  const t = { line: "var:cat:A", year: 2027, ref: 1000, nMinus1: 900 };
  it("saisie : « +3% », « ×1,02 », « =n-1 », montant ; « =ref » ou vide → retour à la référence ; erreur → rien ne change", () => {
    const a = applyCellInput([], t, "+3%"); expect(a).toEqual({ overrides: [{ line: "var:cat:A", year: 2027, value: 1030, note: null, baseRefAtOverride: 1000 }] });
    expect((applyCellInput([], t, "×1,02") as any).overrides[0].value).toBe(1020);
    expect((applyCellInput([], t, "=n-1") as any).overrides[0].value).toBe(900);
    expect((applyCellInput([], t, "1 250") as any).overrides[0].value).toBe(1250);
    const ov = (a as any).overrides;
    expect(applyCellInput(ov, t, "=ref")).toEqual({ overrides: [] });
    expect(applyCellInput(ov, t, "")).toEqual({ overrides: [] });
    expect(applyCellInput(ov, t, "abc")).toEqual({ error: "Saisie non reconnue" });
    expect(applyCellInput([], { ...t, ref: null }, "+3%")).toEqual({ error: "Référence inconnue" });
    expect(setNote(ov, t, "Hausse loyer")[0].note).toBe("Hausse loyer");
  });
  it("actions groupées : +x %, = référence, = N-1 ; base inconnue laissée telle quelle", () => {
    const ts = [t, { line: "var:cat:B", year: 2027, ref: 200, nMinus1: null }];
    const p = bulkApply([], ts, { kind: "pct", pct: -5 }); expect(p.overrides.map((o) => o.value)).toEqual([950, 190]);
    const n = bulkApply(p.overrides, ts, { kind: "n1" }); expect(n.overrides.map((o) => [o.line, o.value])).toEqual([["var:cat:B", 190], ["var:cat:A", 900]]); expect(n.skipped).toEqual(["var:cat:B"]);
    expect(bulkApply(n.overrides, ts, { kind: "ref" }).overrides).toEqual([]);
  });
  it("navigation clavier : flèches bornées, Tab passe à la ligne et sort en fin de grille", () => {
    expect(move({ row: 0, col: 0 }, "ArrowUp", false, 3, 4)).toEqual({ row: 0, col: 0 });
    expect(move({ row: 0, col: 3 }, "Tab", false, 3, 4)).toEqual({ row: 1, col: 0 });
    expect(move({ row: 2, col: 3 }, "Tab", false, 3, 4)).toBeNull();
    expect(move({ row: 1, col: 0 }, "Tab", true, 3, 4)).toEqual({ row: 0, col: 3 });
  });
  const input = fixture({ horizon: 4 }); const r = computePlan(input);
  it("lignes : groupes dans l'ordre, sous-lignes seulement si dépliées, capacité en dernier", () => {
    const rows = gridRows(r, new Set());
    expect(rows.filter((x) => x.kind === "group").map((x) => (x as any).group)).toEqual(["revenus", "fixes", "variables", "projets"]);
    expect(rows.some((x) => x.kind === "line" && x.key === "var:cat:Cat0")).toBe(false);
    expect(rows[rows.length - 1].kind).toBe("capacity");
    const open = gridRows(r, new Set(["var:pillar:essentiel", "rev:salary:0"]));
    expect(open.find((x) => x.kind === "line" && x.key === "var:cat:Cat0")).toMatchObject({ depth: 1 });
    expect(open.find((x) => x.kind === "line" && x.key === "rev:salary:0:gross")).toMatchObject({ depth: 1, memo: true });
  });
  it("sous-total capacité = capacité du calcul ; colonnes N-1 … N+X", () => {
    const cols = gridCols(r);
    expect(cols.map((c) => c.label)).toEqual(["Réel 2025", "Réel YTD", "Atterrissage 2026", "Référence 2027", "Plan 2027", "Δ référence", "Δ atterrissage", "Plan 2028", "Plan 2029", "Plan 2030"]);
    expect(groupValue(r, "capacity", cols.find((c) => c.key === "plan")!)).toBe(r.capacity[0].capacity);
  });
  it("version : année de plan = N+1, cellules N…N+X, regroupements avec leur somme, répartition = montant annuel", () => {
    const v = versionPayload(r, input, { label: nextVersionLabel([], 2027), type: "plan", activate: true });
    expect([v.label, v.baseYear, v.horizon, v.asOf]).toEqual(["Plan 2027 – v1", 2027, 4, { year: 2026, month: 9 }]);
    const sal = v.lines.find((l) => l.key === "rev:salary:0")!;
    expect(sal.cells.map((c) => c.year)).toEqual([2026, 2027, 2028, 2029, 2030]);
    expect(sal.cells[1].userValue).toBe(r.lines["rev:salary:0"].years[2027].value);
    const c = v.lines.find((l) => l.key === "var:cat:Cat2")!.cells[1];
    expect([c.overridden, c.userValue, c.note]).toEqual([true, 999, "Test"]);
    for (const l of v.lines) for (const cell of l.cells) if (cell.months && cell.userValue != null) expect(Math.round(cell.months.reduce((a: number, b) => a + (b ?? 0), 0) * 100)).toBe(Math.round(cell.userValue * 100));
    expect(checksForSave(r).length).toBeLessThanOrEqual(500);
    expect(nextVersionLabel([{ label: "x", baseYear: 2027, type: "plan" }], 2027)).toBe("Plan 2027 – v2");
  });
});

describe("Paramètres : inflation par catégorie", async () => {
  const { categoryTargets } = await import("@/components/settings/PlanDrivers");
  it("catégories enregistrées puis ajoutées, sans doublon", () => {
    expect(categoryTargets([{ type: "inflation_category", target: "Courses" }, { type: "inflation", target: null }, { type: "inflation_category", target: "Courses" }], ["Énergie", "Courses"])).toEqual(["Courses", "Énergie"]);
  });
});

describe("rendu (serveur) de la grille", async () => {
  const React = await import("react");
  const { renderToString } = await import("react-dom/server");
  const { default: PlanGrid } = await import("@/components/fplan/PlanGrid");
  const { fixture } = await import("./fplan/fixture");
  const input = fixture({ horizon: 3 }); const r = computePlan(input);
  it("grille : en-têtes, groupes, point « modifié » sur la cellule modifiée, capacité", () => {
    const html = renderToString(React.createElement(PlanGrid, { result: r, overrides: input.overrides, readOnly: false, readOnlyLines: [], busy: false, onOpen: () => {}, onInput: () => null, selected: new Set<string>(), onSelect: () => {} }));
    for (const s of ["Réel 2025", "Atterrissage 2026", "Référence 2027", "Plan 2027", "Plan 2029", "Revenus", "Charges fixes", "Capacité d&#x27;épargne"]) expect(html).toContain(s);
    expect(html).toContain('role="grid"');
  });
  it("vue simple : année en cours (réel + estimé) puis les 3 années du plan ; plan précédent en petit ; pas de regroupement par pilier", async () => {
    const { simpleCols } = await import("@/lib/plan/grid");
    const cols = simpleCols(r);
    expect(cols.map((c) => c.label)).toEqual(["2026 · réel + estimé", "Plan 2027", "Plan 2028", "Plan 2029"]);
    const key = "var:cat:Cat0";
    const html = renderToString(React.createElement(PlanGrid, { result: r, overrides: [], readOnly: false, readOnlyLines: [], busy: false, onOpen: () => {}, onInput: () => null,
      cols, flat: true, previous: new Map([[`${key}|2028`, 1234]]) }));
    expect(html).not.toContain("Réel 2025"); expect(html).not.toContain("Référence 2027");
    expect(html).toContain("préc."); expect(html).not.toContain('type="checkbox"');
  });
});

describe("buildPlanInput : projet clôturé", () => {
  it("dépenses d'un projet clôturé gardées dans les totaux (ligne de projet sans montant prévu)", () => {
    const x = raw(); x.goals = [{ row: goal({ id: "wed", name: "Mariage", status: "closed" }), target: 10000, current: 0 }];
    const b = buildPlanInput(x)!; const r = computePlan(b.input);
    expect(b.input.lines.find((l) => l.key === "proj:goal:wed")!.label).toBe("Mariage");
    expect(r.lines["proj:goal:wed"].landing.landing).toBe(900);
    expect(r.lines["proj:goal:wed"].years[2027].value).toBe(0);
    expect(b.input.goals).toEqual([]);
  });
});

describe("vue simple : une ligne par nom, lignes ajoutées, suivi plan / réel", () => {
  it("charge fixe et catégorie de même nom → une seule ligne (réel additionné, échéancier gardé, jamais compté deux fois)", () => {
    const x = raw({ fixedCosts: [fc({ id: "ins", name: "assurances " })] }); // même nom que la catégorie « Assurances » (casse, espaces)
    const b = buildPlanInput(x)!;
    expect(b.input.lines.filter((l) => l.group === "fixes" && l.label.trim().toLowerCase() === "assurances")).toHaveLength(1);
    expect(b.input.lines.some((l) => l.key === "fix:cat:Assurances")).toBe(false);
    expect(b.alias["fix:cat:Assurances"]).toBe("fix:fc:ins");
    const r = computePlan(b.input).lines["fix:fc:ins"];
    expect(r.landing.ytd).toBe(1100); // 11 mois × 100 saisis dans la catégorie
    expect(r.landing.landing).toBe(1200); // décembre : 100 de l'échéancier, pas 100 + 100
  });
  it("modification d'une version enregistrée sous l'ancienne clé → suit la ligne fusionnée", () => {
    const x = raw({ fixedCosts: [fc({ id: "ins", name: "Assurances" })],
      version: { lines: [{ key: "fix:cat:Assurances", method: "run_rate", phasing: { kind: "even" }, cells: [{ year: 2027, refValue: 1200, userValue: 1500, overridden: true }] }] } });
    const b = buildPlanInput(x)!;
    expect(b.input.overrides).toEqual([{ line: "fix:fc:ins", year: 2027, value: 1500, note: null, baseRefAtOverride: null }]);
  });
  it("ligne ajoutée pour une année future : reprise de la version, 0 avant son année, montant saisi ensuite", () => {
    const x = raw({ version: { lines: [{ key: "man:fixes:k1", label: "Crèche", group: "fixes", method: "manual", phasing: { kind: "even" },
      cells: [{ year: 2027, refValue: 0, userValue: 0, overridden: false }, { year: 2028, refValue: 0, userValue: 4800, overridden: true }] }] } });
    const b = buildPlanInput(x)!;
    expect(b.input.lines.find((l) => l.key === "man:fixes:k1")).toMatchObject({ label: "Crèche", group: "fixes", source: { kind: "manual" } });
    const r = computePlan(b.input).lines["man:fixes:k1"];
    expect(r.landing.landing).toBe(0);
    expect([r.years[2027].value, r.years[2028].value]).toEqual([0, 4800]);
    expect(r.years[2029].value).not.toBeNull();
  });
  it("suivi : plan à date = objectifs mensuels jusqu'au dernier mois complet ; écart = réel − plan ; ligne sans plan gardée", async () => {
    const { trackPlan } = await import("@/lib/plan/track");
    const x = raw(); const b = buildPlanInput(x)!; const r = computePlan(b.input); // année en cours 2026, réel jan–nov
    const months = Array.from({ length: 12 }, () => 400);
    const version = { baseYear: 2026, horizon: 3, lines: [
      { key: "var:cat:Courses", group: "variables", label: "Courses", method: "run_rate", phasing: { kind: "even" }, source: { kind: "category" }, cells: [{ year: 2026, refValue: null, userValue: 4800, overridden: true, months }, { year: 2027, refValue: null, userValue: 5000, overridden: true }] },
      { key: "fix:cat:Assurances", group: "fixes", label: "Assurances", method: "run_rate", phasing: { kind: "even" }, source: { kind: "category" }, cells: [{ year: 2026, refValue: null, userValue: 1200, overridden: false }] },
    ] } as any;
    const t = trackPlan(version, r);
    expect(t.month).toBe(11);
    const courses = t.rows.find((x) => x.key === "var:cat:Courses")!;
    expect(courses.planToDate).toBe(4400);
    expect(courses.actualToDate).toBe(r.lines["var:cat:Courses"].landing.ytd);
    expect(courses.gap).toBe(courses.actualToDate! - 4400);
    expect(courses.later[2027]).toBe(5000);
    const ins = t.rows.find((x) => x.key === "fix:cat:Assurances")!;
    expect(ins).toMatchObject({ planToDate: 1100, prorated: true });
    expect(t.rows.find((x) => x.key === "var:cat:Sorties")).toMatchObject({ plan: null, planToDate: null, gap: null });
  });
});
