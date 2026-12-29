// Calcul complet du plan : rapprochements, incrémental = complet, contrôles, banc 10 ans × ~80 lignes < 150 ms.
import { describe, expect, it } from "vitest";
import { computePlan, type PlanInput } from "@/lib/fplan/computePlan";
import { fixture } from "./fixture";

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

describe("computePlan — rapprochements", () => {
  const input = fixture(); const r = computePlan(input);
  it("10 années, ~80 lignes, chaque ligne a atterrissage, référence et années avec traces", () => {
    expect(r.years).toEqual([2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035, 2036]);
    expect(r.order.length).toBeGreaterThanOrEqual(80);
    for (const k of r.order) {
      const l = r.lines[k];
      expect(l.landing.explain.steps.length).toBeGreaterThan(0);
      expect(l.reference.explain.steps.length).toBeGreaterThan(0);
      for (const y of r.years) expect(l.years[y].explain.steps.length).toBeGreaterThan(0);
    }
  });
  it("capacité = revenus − fixes − variables − projets ; allocation = capacité ; mois = annuel", () => {
    for (const y of r.years) {
      const t = r.totals.plan[y]; const c = r.capacity.find((x) => x.year === y)!;
      expect(c.capacity).toBeCloseTo(t.revenus! - t.fixes! - t.variables! - t.projets!, 2);
      const a = r.allocation.years.find((x) => x.year === y)!;
      if (c.capacity! > 0) expect(a.reserve! + a.pension! + a.goalsTotal! + a.prepayment! + a.investments!).toBeCloseTo(c.capacity!, 2);
      for (const g of ["revenus", "fixes", "variables", "projets"] as const) expect(r.monthly[y][g].reduce((s, v) => s + v, 0)).toBeCloseTo(t[g]!, 1);
      expect(r.monthly[y].capacity.reduce((s, v) => s + v, 0)).toBeCloseTo(c.capacity!, 1);
    }
  });
  it("regroupement = somme des sous-lignes, jamais compté deux fois ; brut hors totaux", () => {
    const y = 2027;
    const kids = r.order.filter((k) => r.lines[k].line.parent === "rev:salary:0");
    expect(r.lines["rev:salary:0"].years[y].value).toBeCloseTo(kids.reduce((s, k) => s + r.lines[k].years[y].value!, 0), 2);
    const rev = r.order.filter((k) => r.lines[k].line.group === "revenus" && !r.lines[k].isAggregate && !k.endsWith(":gross")).reduce((s, k) => s + r.lines[k].years[y].value!, 0);
    expect(r.totals.plan[y].revenus).toBeCloseTo(rev, 2);
  });
  it("ligne créée par un événement (crèche dès mars 2028) ; arrêt d'un revenu en 2030", () => {
    expect(r.lines["var:cat:Crèche"].isNew).toBe(true);
    expect(r.lines["var:cat:Crèche"].years[2027].value).toBe(0);
    expect(r.lines["var:cat:Crèche"].years[2028].value).toBe(4500); // 10 × 450, arrondi 10 €
    expect(r.lines["rev:cat:Autre3"].years[2030].value).toBe(0);
  });
  it("cellule inconnue : null + total incomplet listé (jamais 0)", () => {
    const inp = fixture(); inp.drivers = inp.drivers.filter((d) => !(d.type === "tax" && d.year === 2028));
    const x = computePlan(inp);
    expect(x.lines["fix:tax:ipp"].years[2028].value).toBeNull();
    expect(x.totals.plan[2028].missing).toContain("fix:tax:ipp");
    expect(x.checks.some((c) => c.code === "missing_value" && c.year === 2028 && c.line === "fix:tax:ipp")).toBe(true);
    expect(x.checks.some((c) => c.code === "tax_missing" && c.year === 2028)).toBe(true);
  });
  it("objectifs : versements = allocation ; projet lié à sa ligne (année de dépense)", () => {
    for (const g of r.goals) expect(g.fundedByYear).toEqual(r.allocation.fundedByGoal[g.id] ?? {});
    expect(r.goalInputs.find((g) => g.id === "g0")!.spendYear).toBe(2028);
    expect(r.goals.find((g) => g.id === "w")!.status).not.toBe("unknown");
  });
});

describe("computePlan — incrémental = recalcul complet", () => {
  const base = fixture();
  const prev = computePlan(base);
  it("modification d'une cellule (lignes)", () => {
    const next = clone(base) as PlanInput; next.overrides = [...next.overrides, { line: "var:cat:Cat7", year: 2030, value: 1234, baseRefAtOverride: 1000 }];
    expect(plain(computePlan(next, prev, { lines: ["var:cat:Cat7"] }))).toEqual(plain(computePlan(next)));
  });
  it("changement de méthode d'une ligne", () => {
    const next = clone(base) as PlanInput; const l = next.lines.find((x) => x.key === "var:cat:Cat3")!; l.method = "run_rate"; l.methodOverridden = true;
    expect(plain(computePlan(next, prev, { lines: ["var:cat:Cat3"] }))).toEqual(plain(computePlan(next)));
  });
  it("changement d'hypothèse (années)", () => {
    const next = clone(base) as PlanInput; next.drivers = next.drivers.map((d) => (d.type === "inflation" && d.year === 2029 ? { ...d, value: 4 } : d));
    const inc = computePlan(next, prev, { years: [2029] });
    expect(plain(inc)).toEqual(plain(computePlan(next)));
    expect(inc.lines["var:cat:Cat1"].years[2029].ref).not.toBe(prev.lines["var:cat:Cat1"].years[2029].ref);
  });
  it("modification persistante après changement d'hypothèse → refChanged", () => {
    const ref = prev.lines["var:cat:Cat1"].years[2030].ref;
    const a = clone(base) as PlanInput; a.overrides.push({ line: "var:cat:Cat1", year: 2030, value: 5000, baseRefAtOverride: ref });
    const ra = computePlan(a); expect(ra.lines["var:cat:Cat1"].years[2030]).toMatchObject({ value: 5000, refChanged: false });
    const b = clone(a); b.drivers = b.drivers.map((d) => (d.type === "inflation" && d.year === 2028 ? { ...d, value: 6 } : d));
    const rb = computePlan(b, ra, { years: [2028] });
    expect(rb.lines["var:cat:Cat1"].years[2030]).toMatchObject({ value: 5000, overridden: true, refChanged: true });
    expect(rb.checks.some((c) => c.code === "ref_changed" && c.line === "var:cat:Cat1")).toBe(true);
  });
});

describe("consistencyChecks — codes", () => {
  it("capacité négative, réserve sous le minimum, projet non couvert, net > brut, brut sans net", () => {
    const inp = fixture({ horizon: 3 });
    inp.schedules["proj:goal:g0"] = [{ year: 2028, month: 6, amount: 90000 }];
    inp.goals[0].target = 90000;
    inp.overrides.push({ line: "rev:salary:1:gross", year: 2027, value: 100, baseRefAtOverride: null });
    inp.lines.push({ key: "rev:salary:9:gross", group: "revenus", label: "Brut seul", method: "schedule", phasing: { kind: "even" }, source: { kind: "salary", id: "9" } });
    inp.allocation.reserveNow = 0;
    const codes = new Set(computePlan(inp).checks.map((c) => `${c.level}:${c.code}`));
    for (const c of ["warning:negative_capacity", "warning:reserve_below_min", "warning:project_uncovered", "error:net_exceeds_gross", "error:gross_without_net"]) expect(codes).toContain(c);
  });
  it("hypothèse à compléter (indexation null) → avertissement", () => {
    const inp = fixture({ horizon: 2 }); inp.drivers = inp.drivers.map((d) => (d.type === "indexation" && d.year === 2027 ? { ...d, value: null } : d));
    expect(computePlan(inp).checks.some((c) => c.code === "driver_missing" && c.message.includes("indexation 2027"))).toBe(true);
  });
});

describe("banc — 10 ans × ~80 lignes, recalcul complet < 150 ms (médiane de 5)", () => {
  it("durée", () => {
    const input = fixture();
    computePlan(input); // chauffe
    const t: number[] = [];
    for (let i = 0; i < 5; i++) { const t0 = performance.now(); computePlan(input); t.push(performance.now() - t0); }
    const median = [...t].sort((a, b) => a - b)[2];
    const inc: number[] = []; const prev = computePlan(input);
    for (let i = 0; i < 5; i++) { const next = { ...input, overrides: [...input.overrides, { line: "var:cat:Cat7", year: 2030, value: 1000 + i, baseRefAtOverride: null }] }; const t0 = performance.now(); computePlan(next, prev, { lines: ["var:cat:Cat7"] }); inc.push(performance.now() - t0); }
    const mInc = [...inc].sort((a, b) => a - b)[2];
    // eslint-disable-next-line no-console
    console.log(`BENCH computePlan ${input.lines.length} lignes × ${input.settings.horizon} ans : complet ${median.toFixed(1)} ms (médiane), incrémental ${mInc.toFixed(1)} ms`);
    if (!process.env.CI) expect(median).toBeLessThan(150);
  });
});

describe("totaux de groupe : inconnu ≠ 0", () => {
  it("réel N-1 sans aucune donnée de revenus → total « revenus » inconnu, pas 0", () => {
    const inp = fixture();
    for (const k of Object.keys(inp.actuals)) inp.actuals[k] = inp.actuals[k].map((a) => (a.year === inp.asOf.year - 1 ? { ...a, amount: null, complete: false } : a));
    const r = computePlan(inp);
    expect(r.totals.actualN1.revenus).toBeNull();
    expect(r.totals.actualN1.missing.length).toBeGreaterThan(0);
  });
});
