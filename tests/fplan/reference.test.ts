// Référence N+1 = atterrissage × hypothèses (fins de contrat, événements), années suivantes, modifications persistantes.
import { describe, expect, it } from "vitest";
import type { LandingResult } from "@/lib/fplan/landing";
import { projectYears } from "@/lib/fplan/projectYears";
import { reference } from "@/lib/fplan/reference";
import type { Driver, LifeEvent, Override, PlanLine, ScheduleItem } from "@/lib/fplan/types";

const L = (landing: number | null, oneOffs = 0, asOfMonth = 6): LandingResult => ({ year: 2026, asOfMonth, method: "run_rate", ytd: null, remaining: null, landing, oneOffs, incomplete: false,
  explain: { steps: [], monthsUsed: [], flags: [] } });
const varLine: PlanLine = { key: "var:cat:Courses", group: "variables", label: "Courses", pillar: "essentiel", method: "run_rate", phasing: { kind: "even" }, source: { kind: "category", id: "Courses" } };
const salary: PlanLine = { key: "rev:salary:p0", group: "revenus", label: "Salaire net", person: "p0", method: "schedule", phasing: { kind: "even" }, source: { kind: "salary", id: "p0" } };
const loan: PlanLine = { key: "fix:fc:loan", group: "fixes", label: "Prêt auto", method: "schedule", phasing: { kind: "schedule" }, source: { kind: "fixed_cost", id: "loan" } };
const S = { roundTo: 0 };
const inf = (year: number, value: number | null, type: Driver["type"] = "inflation", target: string | null = null): Driver => ({ type, year, value, target });
const monthly = (year: number, amount: number, to = 12, from = 1): ScheduleItem[] => Array.from({ length: to - from + 1 }, (_, i) => ({ year, month: from + i, amount, kind: "recurring" }));

describe("reference — charges variables et inflation", () => {
  it("générale, pilier, catégorie (la plus précise l'emporte)", () => {
    expect(reference(varLine, L(12000), [inf(2027, 2)], [], [], S).value).toBe(12240);
    expect(reference(varLine, L(12000), [inf(2027, 2), inf(2027, 3, "inflation_pillar", "essentiel")], [], [], S).value).toBe(12360);
    expect(reference(varLine, L(12000), [inf(2027, 2), inf(2027, 3, "inflation_pillar", "essentiel"), inf(2027, 5, "inflation_category", "Courses")], [], [], S).value).toBe(12600);
  });
  it("inflation à compléter : aucun effet, signalé (jamais remplacée en silence)", () => {
    const r = reference(varLine, L(12000), [inf(2027, null)], [], [], S);
    expect(r.value).toBe(12000); expect(r.explain.flags).toContain("driver_missing:inflation:2027");
  });
  it("atterrissage inconnu → référence inconnue", () => {
    const r = reference(varLine, L(null), [inf(2027, 2)], [], [], S);
    expect(r.value).toBeNull(); expect(r.explain.flags).toContain("base_unknown");
  });
  it("ponctuels : ceux de N retirés, ceux de N+1 ajoutés (sans inflation)", () => {
    const r = reference(varLine, L(14000, 2000), [inf(2027, 2)], [], [{ year: 2027, month: 5, amount: 1500 }], S);
    expect(r.value).toBe(12240 + 1500);
    expect(r.explain.steps.map((s) => s.label)).toEqual(["Atterrissage 2026", "Hors ponctuels 2026", "Inflation +2 % (2027)", "Ponctuels prévus 2027 (en plus)", "Référence 2027"]);
  });
  it("arrondi des chiffres de plan (roundTo)", () => {
    expect(reference(varLine, L(12345.67), [inf(2027, 0)], [], [], { roundTo: 10 }).value).toBe(12350);
    expect(reference(varLine, L(12345.67), [inf(2027, 0)], [], [], { roundTo: 10 }).raw).toBe(12345.67);
  });
});

describe("reference — salaire (indexation, hausse, report)", () => {
  it("indexation en janvier les deux années : facteur plein", () => {
    const r = reference(salary, L(36000), [inf(2026, 2, "indexation"), { type: "indexation", year: 2027, value: 2, month: 1 }], [], [], S);
    expect(r.value).toBeCloseTo(36720, 2);
  });
  it("indexation de juillet N : report sur N+1 (année pleine)", () => {
    const r = reference(salary, L(36000), [{ type: "indexation", year: 2026, value: 2, month: 7 }, { type: "indexation", year: 2027, value: 2, month: 7 }], [], [], S);
    // P(2026) = 6×1 + 6×1,02 ; P(2027) = 6×1,02 + 6×1,02² → ratio = 1,02 × (6 + 6×1,02) / (6 + 6×1,02)
    const base = 36000 / (6 + 6 * 1.02); // niveau de janvier 2026
    expect(r.value).toBeCloseTo(base * (6 * 1.02 + 6 * 1.02 * 1.02), 1);
    expect(r.explain.steps.some((s) => s.label.startsWith("Report des hausses 2026"))).toBe(true);
  });
  it("hausse ciblée sur la personne + mois manquant signalé", () => {
    const r = reference(salary, L(36000), [inf(2026, 0, "indexation"), { type: "raise", year: 2027, value: 3, month: null, target: "p0" }], [], [], S);
    expect(r.value).toBeCloseTo(37080, 2);
    expect(r.explain.flags).toContain("driver_month_missing:raise:2027");
  });
  it("indexation N inconnue : report ignoré, signalé", () => {
    const r = reference(salary, L(36000), [{ type: "indexation", year: 2027, value: 2, month: 1 }], [], [], S);
    expect(r.explain.flags).toContain("carry_over_unknown:indexation:2026");
  });
});

describe("reference — charges fixes (échéancier, fin de contrat, changement de prix)", () => {
  it("prêt terminé en juin N+1 : 6 mensualités, fin tracée", () => {
    const sched = [...monthly(2026, 820), ...monthly(2027, 820, 6)];
    const r = reference(loan, L(9840), [inf(2027, 2)], [], sched, S);
    expect(r.value).toBe(4920);
    expect(r.explain.steps.map((s) => s.label)).toContain("Fin du contrat en juin 2027");
    expect(r.explain.steps[0]).toEqual({ label: "Atterrissage 2026", value: 9840 });
  });
  it("changement de prix +5 % dès juillet (ciblé), inflation générale non appliquée au contrat", () => {
    const sub: PlanLine = { ...loan, key: "fix:fc:sub", source: { kind: "fixed_cost", id: "sub" } };
    const r = reference(sub, L(240), [inf(2027, 2), { type: "contract_change", year: 2027, value: 5, month: 7, target: "fix:fc:sub" }], [], [...monthly(2027, 20), ...monthly(2028, 20)], S);
    expect(r.value).toBe(6 * 20 + 6 * 21);
  });
});

describe("reference — événements de vie", () => {
  const creche: PlanLine = { ...varLine, key: "var:cat:Crèche", label: "Crèche", source: { kind: "category", id: "Crèche" } };
  it("début en septembre N+1 : 4 mois ajoutés", () => {
    const ev: LifeEvent = { id: "e1", date: "2027-09", label: "Crèche", effects: [{ line: "var:cat:Crèche", kind: "start", amountPerMonth: 500 }] };
    const r = reference(creche, L(0), [inf(2027, 2)], [ev], [], S);
    expect(r.value).toBe(2000);
    expect(r.explain.steps.some((s) => s.label === "Crèche (sept. 2027)")).toBe(true);
  });
  it("arrêt en avril : 3 mois restent", () => {
    const other: PlanLine = { key: "rev:other:loc", group: "revenus", label: "Loyer perçu", method: "run_rate", phasing: { kind: "even" }, source: { kind: "manual", id: "loc" } };
    const ev: LifeEvent = { id: "e2", date: "2027-04", label: "Vente", effects: [{ line: "rev:other:loc", kind: "stop" }] };
    expect(reference(other, L(12000), [], [ev], [], S).value).toBe(3000);
  });
  it("événement déjà passé (≤ dernier mois complet) : dans le réel, non réappliqué", () => {
    const ev: LifeEvent = { id: "e3", date: "2026-03", label: "Crèche", effects: [{ line: "var:cat:Crèche", kind: "start", amountPerMonth: 500 }] };
    const r = reference(creche, L(6000), [inf(2027, 0)], [ev], [], S);
    expect(r.value).toBe(6000); expect(r.explain.flags).toContain("event_past:e3");
  });
  it("événement de changement en % ; fiscalité inconnue → null", () => {
    const ev: LifeEvent = { id: "e4", date: "2027-01", label: "Déménagement", effects: [{ line: "var:cat:Courses", kind: "change", pct: 10 }] };
    expect(reference(varLine, L(12000), [inf(2027, 0)], [ev], [], S).value).toBe(13200);
    const tax: PlanLine = { key: "fix:tax:ipp", group: "fixes", label: "Impôt", method: "manual", phasing: { kind: "months", months: [6] }, source: { kind: "tax", id: "ipp" } };
    expect(reference(tax, L(null), [], [], [], S).value).toBeNull();
    expect(reference(tax, L(null), [{ type: "tax", year: 2027, value: -850, target: "fix:tax:ipp" }], [], [], S).value).toBe(-850);
  });
});

describe("projectYears — années suivantes et modifications", () => {
  const settings = { horizon: 4, roundTo: 0 };
  const drivers = (i27: number) => [inf(2027, i27), inf(2028, 2), inf(2029, 2), inf(2030, 2)];
  const run = (d: Driver[], ov: Override[], extra: { events?: LifeEvent[] } = {}) => {
    const lines = [varLine, loan];
    const sched = { [loan.key]: [...monthly(2026, 820), ...monthly(2027, 820), ...monthly(2028, 820, 6)] };
    const n1 = Object.fromEntries(lines.map((l) => [l.key, reference(l, L(l === loan ? 9840 : 12000), d, extra.events ?? [], sched[l.key as keyof typeof sched] ?? [], settings)]));
    return projectYears(lines, n1, d, extra.events ?? [], sched, ov, settings);
  };
  it("N+2… = plan de l'année précédente × hypothèses ; contrat terminé → 0", () => {
    const r = run(drivers(2), []);
    expect(Object.keys(r[varLine.key]).map(Number)).toEqual([2027, 2028, 2029, 2030]);
    expect(r[varLine.key][2028].ref).toBeCloseTo(12240 * 1.02, 2);
    expect(r[loan.key][2027].value).toBe(9840);
    expect(r[loan.key][2028].value).toBe(4920);
    expect(r[loan.key][2029].value).toBe(0);
    expect(r[loan.key][2029].explain.steps.map((s) => s.label)).toContain("Contrat terminé en 2028");
  });
  it("une modification N+1 se propage aux années suivantes", () => {
    const r = run(drivers(2), [{ line: varLine.key, year: 2027, value: 13000, baseRefAtOverride: 12240 }]);
    expect(r[varLine.key][2027]).toMatchObject({ value: 13000, ref: 12240, overridden: true, refChanged: false });
    expect(r[varLine.key][2028].ref).toBeCloseTo(13260, 2);
  });
  it("modification persistante après un changement d'hypothèse → « Référence modifiée »", () => {
    const before = run(drivers(2), []);
    const ov: Override = { line: varLine.key, year: 2029, value: 14000, note: "Rénovation", baseRefAtOverride: before[varLine.key][2029].ref };
    const same = run(drivers(2), [ov]);
    expect(same[varLine.key][2029]).toMatchObject({ value: 14000, overridden: true, refChanged: false, note: "Rénovation" });
    const after = run(drivers(4), [ov]);
    expect(after[varLine.key][2029]).toMatchObject({ value: 14000, overridden: true, refChanged: true });
    expect(after[varLine.key][2028].value).toBeCloseTo(12480 * 1.02, 2); // cellule non modifiée : recalculée
    expect(after[varLine.key][2030].ref).toBeCloseTo(14280, 2);           // suit la valeur modifiée
  });
  it("événement de 2028 : effet partiel en 2028, plein ensuite", () => {
    const ev: LifeEvent = { id: "b", date: "2028-07", label: "Naissance", effects: [{ line: varLine.key, kind: "change", amountPerMonth: 300 }] };
    const r = run([inf(2027, 0), inf(2028, 0), inf(2029, 0), inf(2030, 0)], [], { events: [ev] });
    expect(r[varLine.key][2028].value).toBe(12000 + 1800);
    expect(r[varLine.key][2029].value).toBe(12000 + 3600);
    expect(r[varLine.key][2030].value).toBe(12000 + 3600);
  });
  it("regroupement = somme des sous-lignes", () => {
    const parent: PlanLine = { key: "var:pillar:essentiel", group: "variables", label: "Essentiel", method: "run_rate", phasing: { kind: "even" }, source: { kind: "manual" } };
    const a = { ...varLine, parent: parent.key }, b = { ...varLine, key: "var:cat:Pharma", label: "Pharma", source: { kind: "category" as const, id: "Pharma" }, parent: parent.key };
    const n1 = Object.fromEntries([a, b].map((l) => [l.key, reference(l, L(1200), [inf(2027, 0)], [], [], settings)]));
    const r = projectYears([parent, a, b], n1, [inf(2027, 0)], [], {}, [{ line: parent.key, year: 2027, value: 1, baseRefAtOverride: null }], settings);
    expect(r[parent.key][2027].value).toBe(2400);
    expect(r[parent.key][2027].explain.flags).toContain("aggregate_override_ignored");
  });
});

describe("reference — cibles nommées des réglages", () => {
  it("« Pécule de vacances » (holiday_pay) vise la sous-ligne :pecule du salaire, pas les autres", () => {
    const pecule: PlanLine = { ...salary, key: "rev:salary:p0:pecule", label: "Pécule de vacances", parent: "rev:salary:p0" };
    const normal: PlanLine = { ...salary, key: "rev:salary:p0:normal", label: "Salaire", parent: "rev:salary:p0" };
    const d: Driver = { type: "bonus", year: 2027, value: 3000, target: "holiday_pay" };
    expect(reference(pecule, L(2500), [d], [], [], S).explain.steps.some((s) => s.value === 3000 || /3\s?000/.test(s.label))).toBe(true);
    expect(reference(normal, L(2500), [d], [], [], S).explain.steps.some((s) => s.value === 3000)).toBe(false);
  });
});
