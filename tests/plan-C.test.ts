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
const ledger = (lines: ReturnType<typeof sline>[], cats: { category: string; person: number }[] = [{ category: "Salaire", person: 0 }]): Ledger => ({ lines: lines as any, salaryCategories: cats, form28110: {}, categoryLinks: {} });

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
