// Adaptateurs d'entrée : occurrences des charges fixes (lib/calendar), mois complets (soldes), pas de double compte.
import { describe, expect, it } from "vitest";
import type { FixedCost } from "@/lib/calendar/fixedCosts";
import { actualsFromEntries, fixedCostLines, fromFixedCosts, investmentIncomeInputs, mergeParts, plannedOneOffs, projectInputs, salaryInputs } from "@/lib/fplan/adapters";
import { computePlan } from "@/lib/fplan/computePlan";
import { landing } from "@/lib/fplan/landing";
import { reference } from "@/lib/fplan/reference";
import { DEFAULT_PLAN_SETTINGS } from "@/lib/fplan/settings";
import type { Ledger } from "@/lib/tax/salarySchema";

const fc = (o: Partial<FixedCost> & { id: string }): FixedCost => ({ name: o.id, category: "Assurances", amount: 100, dayOfMonth: 15, frequency: "monthly", startYear: 2025, startMonth: 1,
  endDate: null, autoPaid: false, provision: false, overrides: null, confirmed: true, archived: false, ...o });

describe("fromFixedCosts — même logique que le calendrier", () => {
  const s = fromFixedCosts([
    fc({ id: "m", endDate: "2027-06-30" }),
    fc({ id: "q", frequency: "quarterly", startMonth: 2, amount: 300 }),
    fc({ id: "y", frequency: "yearly", startMonth: 9, amount: 600 }),
    fc({ id: "o", overrides: { "2027-03": { amount: 150 }, "2027-04": { skip: true } } }),
    fc({ id: "a", archived: true }), fc({ id: "u", confirmed: false }),
  ], [2027, 2028]);
  it("fin de contrat, fréquences, exceptions, archivées et non confirmées exclues", () => {
    expect(s["fix:fc:m"].filter((x) => x.year === 2027).map((x) => x.month)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(s["fix:fc:m"].some((x) => x.year === 2028)).toBe(false);
    expect(s["fix:fc:q"].filter((x) => x.year === 2027).map((x) => x.month)).toEqual([2, 5, 8, 11]);
    expect(s["fix:fc:y"].map((x) => `${x.year}-${x.month}`)).toEqual(["2027-9", "2028-9"]);
    const o = s["fix:fc:o"].filter((x) => x.year === 2027);
    expect(o.find((x) => x.month === 3)!.amount).toBe(150); expect(o.some((x) => x.month === 4)).toBe(false); expect(o).toHaveLength(11);
    expect(s["fix:fc:a"]).toBeUndefined(); expect(s["fix:fc:u"]).toBeUndefined();
    expect(s["fix:fc:m"].every((x) => x.kind === "recurring")).toBe(true);
  });
  it("référence N+1 d'un prêt depuis l'échéancier du calendrier", () => {
    const loan = fc({ id: "m", amount: 820, endDate: "2027-06-30" });
    const sched = fromFixedCosts([loan], [2025, 2026, 2027, 2028])["fix:fc:m"];
    const [line] = fixedCostLines([loan]);
    const l = landing(line, [], Array.from({ length: 6 }, (_, i) => ({ year: 2026, month: i + 1, amount: 820, complete: true })), sched, { year: 2026, month: 6 }, DEFAULT_PLAN_SETTINGS);
    expect(l.landing).toBe(9840);
    expect(reference(line, l, [], [], sched, { roundTo: 10 }).value).toBe(4920);
  });
});

describe("actualsFromEntries", () => {
  const asOf = { year: 2026, month: 3 };
  const entries = [
    { year: 2026, month: 1, group: "variables" as const, category: "Courses", amount: 400 },
    { year: 2026, month: 1, group: "fixes" as const, category: "Assurances", amount: 180 },
    { year: 2026, month: 1, group: "revenus" as const, category: "Salaire", amount: 3000 },
    { year: 2026, month: 1, group: "revenus" as const, category: "Loyer perçu", amount: 700 },
    { year: 2026, month: 1, group: "variables" as const, category: "Mariage", amount: 900, projectId: "wed" },
    { year: 2026, month: 2, group: "variables" as const, category: "Courses", amount: 380 },
    { year: 2026, month: 2, group: "epargne" as const, category: "Épargne", amount: 500 },
  ];
  const days = [{ year: 2026, month: 1, group: "fixes", category: "Assurances", amount: 100, fixedCostId: "auto" }, { year: 2026, month: 2, group: "variables", category: "Courses", amount: 80, projectId: "wed" }];
  const balances = [{ year: 2025, month: 12, startBalance: null, endBalance: 1000 }, { year: 2026, month: 1, startBalance: null, endBalance: 1500 }];
  const p = actualsFromEntries({ entries, dayEntries: days, balances, fixedCosts: [fc({ id: "auto" })], categories: [{ name: "Courses", group: "variables", pillar: "essentiel" }], asOf, excludeRevenueCategories: ["Salaire"] });
  const at = (k: string, y: number, m: number) => p.actuals[k]?.find((a) => a.year === y && a.month === m);
  it("mois rempli = mois saisi (soldes non exigés) ; mois sans saisie → null", () => {
    expect(at("var:cat:Courses", 2026, 1)).toEqual({ year: 2026, month: 1, amount: 400, complete: true });
    expect(at("var:cat:Courses", 2026, 2)!.complete).toBe(true); // saisi, soldes non confirmés : utilisable pour l'atterrissage
    expect(at("var:cat:Courses", 2026, 3)!.amount).toBeNull();
    expect(at("var:cat:Courses", 2025, 6)!.amount).toBeNull();
  });
  it("charge fixe payée → sa ligne ; reste de la catégorie → fix:cat ; projet retiré de sa catégorie", () => {
    expect(at("fix:fc:auto", 2026, 1)!.amount).toBe(100);
    expect(at("fix:cat:Assurances", 2026, 1)!.amount).toBe(80);
    expect(at("proj:goal:wed", 2026, 1)!.amount).toBe(900);
    expect(at("proj:goal:wed", 2026, 2)!.amount).toBe(80);
    expect(at("var:cat:Courses", 2026, 2)!.amount).toBe(300);
    expect(p.actuals["var:cat:Mariage"]).toBeUndefined();
  });
  it("salaire exclu des revenus par catégorie ; épargne ignorée ; pilier repris", () => {
    expect(p.actuals["rev:cat:Salaire"]).toBeUndefined();
    expect(at("rev:cat:Loyer perçu", 2026, 1)!.amount).toBe(700);
    expect(Object.keys(p.actuals).some((k) => k.includes("Épargne"))).toBe(false);
    expect(p.lines.find((l) => l.key === "var:cat:Courses")!.pillar).toBe("essentiel");
  });
});

describe("planificateur, projets, salaire, placements", () => {
  const asOf = { year: 2026, month: 6 };
  it("dépenses prévues : ponctuels de catégorie ou échéancier du projet", () => {
    const s = plannedOneOffs([{ year: 2026, month: 11, group: "variables", category: "Voyages", amount: 1200, name: "Rome" }, { year: 2027, month: 5, group: "variables", category: "Mariage", amount: 8000, projectId: "wed" }]);
    expect(s["var:cat:Voyages"]).toEqual([{ year: 2026, month: 11, amount: 1200, kind: "one_off", label: "Rome" }]);
    expect(s["proj:goal:wed"][0].amount).toBe(8000);
    const pr = projectInputs([{ id: "wed", name: "Mariage", type: "project", targetAmount: 20000, targetDate: "2027-09-01" }, { id: "car", name: "Voiture", type: "project", targetAmount: 15000, targetDate: "2028-03-01" }],
      s, { wed: [{ year: 2026, month: 2, amount: 500 }] }, asOf);
    expect(pr.schedules["proj:goal:wed"]).toHaveLength(1);
    expect(pr.schedules["proj:goal:car"]).toEqual([{ year: 2028, month: 3, amount: 15000, kind: "one_off", label: "Cible du projet" }]);
    expect(pr.actuals["proj:goal:wed"].find((a) => a.year === 2026 && a.month === 2)!.amount).toBe(500);
  });
  it("salaire : regroupement net + sous-lignes, mémo brut ; échéancier au dernier net connu ; pécule de N-1", () => {
    const line = (month: number, kind: string, gross: number, net: number, person = 0) => ({ id: `${month}-${kind}`, month, person, kind, gross, net, benefitsInKind: null, payslip: null, useEstimate: false });
    const n1: Ledger = { lines: [...Array.from({ length: 12 }, (_, i) => line(i + 1, "normal", 4000, 2600)), line(6, "pecule", 3600, 2100)] as any, salaryCategories: [], form28110: {}, pay: {}, categoryLinks: {} };
    const n: Ledger = { lines: Array.from({ length: 5 }, (_, i) => line(i + 1, "normal", 4080, 2650)) as any, salaryCategories: [], form28110: {}, pay: {}, categoryLinks: {} };
    const p = salaryInputs({ n1, n }, asOf, [{ index: 0, label: "Vous" }, { index: 1, label: "Partenaire" }]);
    expect(p.lines.map((l) => l.key)).toEqual(["rev:salary:0", "rev:salary:0:normal", "rev:salary:0:pecule", "rev:salary:0:gross"]);
    expect(p.schedules["rev:salary:0:normal"].map((s) => s.month)).toEqual([6, 7, 8, 9, 10, 11, 12]); // juin non saisi : estimé
    expect(p.schedules["rev:salary:0:pecule"]).toEqual([{ year: 2026, month: 6, amount: 2100, kind: "recurring", label: "Pécule de vacances" }]); // juin non saisi : repris de N-1
    expect(p.actuals["rev:salary:0:pecule"].find((a) => a.year === 2025 && a.month === 6)!.amount).toBe(2100);
    const r = computePlan({ asOf, settings: { ...DEFAULT_PLAN_SETTINGS, horizon: 1, roundTo: 0 }, lines: p.lines, actuals: p.actuals, schedules: p.schedules, drivers: [], events: [], overrides: [],
      allocation: { reserveNow: null, pensionTaxEfficient: null, debts: [] }, goals: [], assumptions: { assets: {} as any, inflationPct: 2, portfolio: null } });
    expect(r.lines["rev:salary:0:normal"].landing.landing).toBe(12 * 2650);
    expect(r.lines["rev:salary:0"].landing.landing).toBe(12 * 2650 + 2100);
    expect(r.totals.landing.revenus).toBe(12 * 2650 + 2100);         // brut = mémo, hors totaux
    expect(r.lines["rev:salary:0:gross"].landing.landing).toBe(12 * 4080 + 3600);
  });
  it("dividendes nets en EUR ; devise sans taux → mois inconnu", () => {
    const p = investmentIncomeInputs([{ date: "2026-03-10", gross: 100, withholdingTax: 30, currency: "EUR" }, { date: "2026-05-10", gross: 50, withholdingTax: 0, currency: "XYZ" }], { EUR: 1 }, asOf);
    const a = p.actuals["rev:inv:dividends"];
    expect(a.find((x) => x.year === 2026 && x.month === 3)!.amount).toBe(70);
    expect(a.find((x) => x.year === 2026 && x.month === 5)!.amount).toBeNull();
    expect(a.find((x) => x.year === 2026 && x.month === 4)!.amount).toBe(0);
  });
  it("mergeParts : clé unique, échéanciers additionnés", () => {
    const m = mergeParts({ lines: [{ key: "a" } as any], actuals: { a: [] }, schedules: { a: [{ year: 1, month: 1, amount: 1 }] } }, { lines: [{ key: "a" } as any], actuals: {}, schedules: { a: [{ year: 1, month: 2, amount: 2 }] } });
    expect(m.lines).toHaveLength(1); expect(m.schedules.a).toHaveLength(2);
  });
});

describe("revenus irréguliers (prime)", () => {
  // Salaire saisi chaque mois, prime en janvier seulement : la prime vaut 0 les autres mois (pas « non saisie »),
  // sinon l'atterrissage extrapole 14 000 € × 12.
  const asOf = { year: 2026, month: 11 };
  const entries = [] as any[];
  for (let m = 1; m <= 11; m++) if (m !== 8) entries.push({ year: 2026, month: m, group: "revenus", category: "Salaire", subCategory: "", amount: 3100 });
  entries.push({ year: 2026, month: 1, group: "revenus", category: "Prime", subCategory: "", amount: 14000 });
  entries.push({ year: 2026, month: 8, group: "variables", category: "Courses", subCategory: "", amount: 300 });
  const p = actualsFromEntries({ entries, balances: [], asOf });
  const at = (k: string, m: number) => p.actuals[k]?.find((a) => a.year === 2026 && a.month === m);
  it("prime absente d'un mois où un revenu est saisi → 0 ; mois sans aucun revenu saisi → null (estimé)", () => {
    expect(at("rev:cat:Prime", 1)!.amount).toBe(14000);
    expect(at("rev:cat:Prime", 2)).toEqual({ year: 2026, month: 2, amount: 0, complete: true });
    expect(at("rev:cat:Prime", 8)!.amount).toBeNull();
    expect(at("rev:cat:Salaire", 8)!.amount).toBeNull();
    expect(at("rev:cat:Salaire", 12)).toBeUndefined();
  });
  it("atterrissage de la prime = 14 000 € (jamais 14 000 × 12)", async () => {
    const { landing } = await import("@/lib/fplan/landing");
    const line = p.lines.find((l) => l.key === "rev:cat:Prime")!;
    const r = landing({ ...line, method: "seasonal" }, [], p.actuals["rev:cat:Prime"], [], asOf, { runRateMonths: 3, incompleteMonths: "exclude", seasonality: true });
    expect(r.landing).toBeLessThan(15000);
    expect(r.landing).toBeGreaterThanOrEqual(14000);
  });
});
