// Plan annuel d'un compte neuf : lignes sans saisies, réel de l'année en cours écrit à la main, enregistré et repris.
import { describe, expect, it } from "vitest";
import { starterNames } from "@/lib/budget/starter";
import { DEFAULT_ASSUMPTIONS } from "@/lib/finance/montecarlo";
import { computePlan } from "@/lib/fplan/computePlan";
import { DEFAULT_PLAN_SETTINGS } from "@/lib/fplan/settings";
import type { Override } from "@/lib/fplan/types";
import { activeVersion } from "@/lib/hooks/usePlanData";
import { buildPlanInput, type PlanInputRaw } from "@/lib/plan/buildPlanInput";
import { applyCellInput, cellRef, groupValue, lineValue, simpleCols, versionPayload } from "@/lib/plan/grid";
import { versionLines } from "@/lib/plan/planVersions";
import { preparePlanYear } from "@/lib/plan/planYear";

const raw = (o: Partial<PlanInputRaw> = {}): PlanInputRaw => ({ planYear: 2027, today: { year: 2026, month: 12 }, settings: { ...DEFAULT_PLAN_SETTINGS }, drivers: [{ type: "inflation", year: 2027, value: 2 }], events: [],
  entries: [], balances: [], categories: [], days: [], planned: [], fixedCosts: [], ledgers: { n1: null, n: null }, goals: [], dividends: [], rates: { EUR: 1 }, taxResults: {}, version: null,
  assumptions: { assets: DEFAULT_ASSUMPTIONS, inflationPct: 2 }, portfolio: null, reserveNow: null, pension: null, debts: [], partner: null, monteCarlo: null, ...o });
const CATS = [{ name: "Salaire", group: "revenus" }, { name: "Loyer", group: "fixes" }, { name: "Courses", group: "variables", pillar: "essentiel" }, { name: "Ancienne", group: "fixes", archived: true }];
const S = "rev:cat:Salaire", L = "fix:cat:Loyer", V = "var:cat:Courses";
const typed = (line: string, value: number, year = 2026): Override => ({ line, year, value, note: null, baseRefAtOverride: null });
const planOf = (o: Partial<PlanInputRaw>, overrides: Override[] = []) => { const b = buildPlanInput(raw(o))!; const input = { ...b.input, overrides: [...b.input.overrides, ...overrides] }; return { b, input, r: computePlan(input) }; };

describe("compte neuf", () => {
  it("rien de saisi : tout est inconnu, jamais une capacité de 0 €", () => {
    const { r } = planOf({}); expect(r.order).toEqual([]);
    expect(r.totals.plan[2027].revenus).toBeNull(); expect(r.capacity[0].capacity).toBeNull(); expect(groupValue(r, "capacity", simpleCols(r)[0])).toBeNull();
  });
  it("ses catégories sont déjà des lignes, au montant inconnu", () => {
    const { r } = planOf({ categories: CATS });
    expect(r.order.filter((k) => !k.startsWith("var:pillar"))).toEqual([S, L, V]);
    for (const k of [S, L, V]) { expect(r.lines[k].landing.landing).toBeNull(); expect(r.lines[k].years[2027].value).toBeNull(); }
    // premier mois en cours : saisi, mais pas terminé, il ne fait pas encore une année
    expect(planOf({ categories: CATS, entries: [{ year: 2026, month: 12, group: "revenus", category: "Salaire", amount: 2400 }] }).r.order).toContain(L);
  });
  it("des charges sans aucun revenu : capacité inconnue, pas « moins les charges »", () => {
    const { r } = planOf({ categories: CATS.slice(1) }, [typed(L, 9600), typed(V, 4800)]);
    expect(r.totals.landing).toMatchObject({ fixes: 9600, variables: 4800, revenus: null }); expect(r.capacity[0].capacity).toBeNull();
  });
  it("réel 2026 écrit à la main : il sert de base aux années du plan, sans aucun mois inventé", () => {
    const { r, b } = planOf({ categories: CATS }, [typed(S, 36000), typed(L, 9600), typed(V, 4800)]); const base = simpleCols(r)[0];
    expect(base).toMatchObject({ key: "landing", label: "2026 · réel + estimé", year: 2026, editable: true });
    expect([S, L, V].map((k) => lineValue(r.lines[k], base))).toEqual([36000, 9600, 4800]);
    expect(r.lines[S].landing).toMatchObject({ manual: true, estimate: null, method: "manual", incomplete: false });
    expect(r.lines[S].years[2027].value).toBe(36000); expect(r.lines[L].years[2027].value).toBe(9790); // + 2 %, arrondi à 10 €
    expect(groupValue(r, "capacity", base)).toBe(36000 - 9600 - 4800);
    expect(r.capacity[0].capacity).toBe(36000 - 9790 - r.lines[V].years[2027].value!);
    expect(Object.values(b.input.actuals).flat().some((a) => a.amount != null)).toBe(false);
    expect(r.lines[S].landing.explain.steps.at(-1)).toEqual({ label: "2026, écrit à la main", value: 36000 });
    expect(Math.round(r.lines[V].phasing[2027]!.months.reduce((a, x) => a + x, 0))).toBe(r.lines[V].years[2027].value);
  });
  it("ligne ajoutée à la main : son montant 2026 donne ses années suivantes ; sans montant, 0 comme avant", () => {
    const version = { lines: [{ key: "man:fixes:x", label: "Crèche", group: "fixes" as const, method: "manual" as const, phasing: { kind: "even" as const }, cells: [] }] };
    const zero = planOf({ version }).r.lines["man:fixes:x"]; expect(zero.landing.landing).toBe(0); expect(cellRef(zero, { key: "landing", year: 2026 })).toBeNull();
    const r = planOf({ version }, [typed("man:fixes:x", 5000)]).r.lines["man:fixes:x"]; expect(r.landing.landing).toBe(5000); expect(r.years[2027].value).toBe(5100);
  });
  it("enregistré puis repris ; retiré : retour au montant calculé", () => {
    const { r, input } = planOf({ categories: CATS }, [typed(S, 36000)]); const v = versionPayload(r, input, { label: "Plan", type: "plan", activate: true });
    expect(v.lines.find((l) => l.key === S)!.cells[0]).toMatchObject({ year: 2026, refValue: null, userValue: 36000, overridden: true });
    expect(v.lines.find((l) => l.key === L)!.cells[0]).toMatchObject({ year: 2026, userValue: null, overridden: false });
    expect(versionLines(r, input.overrides).find((l) => l.key === S)!.cells[0]).toMatchObject({ userValue: 36000, overridden: true });
    expect(planOf({ categories: CATS, version: v }).r.lines[S].landing.landing).toBe(36000);
    expect(applyCellInput(input.overrides, { line: S, year: 2026, ref: null, nMinus1: null }, "")).toEqual({ overrides: [] });
  });
  it("recalcul incrémental = recalcul complet quand le réel de l'année change", () => {
    const { r, input } = planOf({ categories: CATS }, [typed(L, 9600)]); const next = { ...input, overrides: [typed(L, 9600), typed(S, 40000)] };
    expect(JSON.stringify(computePlan(next, r, { lines: [S] }))).toBe(JSON.stringify(computePlan(next)));
  });
});

describe("compte avec des saisies", () => {
  const months = (group: "revenus" | "fixes", category: string, amount: number) => Array.from({ length: 11 }, (_, i) => ({ year: 2026, month: i + 1, group, category, amount }));
  const o = { categories: CATS, entries: [...months("revenus", "Salaire", 3000), ...months("fixes", "Loyer", 800)] };
  it("rien d'écrit à la main : mêmes chiffres qu'avant ; les catégories sans saisie n'ajoutent pas de ligne", () => {
    const { r } = planOf(o); expect(r.lines[S].landing).toMatchObject({ landing: 36000 }); expect(r.lines[S].landing.manual).toBeUndefined(); expect(r.lines[V]).toBeUndefined();
    expect(cellRef(r.lines[S], simpleCols(r)[0])).toBe(36000);
  });
  it("montant écrit à la main : il fait foi, celui des saisies reste visible", () => {
    const l = planOf(o, [typed(S, 41000)]).r.lines[S];
    expect(l.landing).toMatchObject({ landing: 41000, estimate: 36000, ytd: 33000, remaining: 8000 }); expect(cellRef(l, { key: "landing", year: 2026 })).toBe(36000); expect(l.years[2027].value).toBe(41000);
  });
  it("à deux avec une personne qui commence : son revenu est une ligne à écrire, le total est signalé incomplet, jamais compté 0", () => {
    const duo = { ...o, categories: [{ name: "Salaire", group: "revenus", ownerId: "camille" }, { name: "Salaire Léa", group: "revenus", ownerId: "lea" }, ...CATS.slice(1)] }; const K = "rev:cat:Salaire Léa";
    const { r } = planOf({ ...duo, entries: [...o.entries, { year: 2026, month: 12, group: "revenus", category: "Salaire Léa", amount: 2100 }] });
    expect(r.lines[K].landing.landing).toBeNull(); expect(r.totals.landing).toMatchObject({ revenus: 36000 }); expect(r.totals.landing.missing).toContain(K);
    expect(planOf(duo, [typed(K, 25200)]).r.totals.plan[2027].revenus).toBe(61200);
    expect(planOf({ ...duo, entries: [...o.entries, ...months("revenus", "Salaire Léa", 2000)] }).r.lines[K].landing.landing).toBe(24000);
  });
  it("une ligne du plan retrouve ses saisies : même nom, une seule ligne, montant écrit conservé", () => {
    const version = { lines: [{ key: "man:fixes:x", label: "loyer ", group: "fixes" as const, method: "manual" as const, phasing: { kind: "even" as const }, cells: [{ year: 2027, refValue: 0, userValue: 9900, overridden: true }] }] };
    const { r } = planOf({ ...o, version }); expect(r.order.filter((k) => r.lines[k].line.label.trim().toLowerCase() === "loyer")).toEqual([L]); expect(r.lines[L].years[2027].value).toBe(9900);
  });
});

it("début d'année sans plan : celui de l'année en cours peut encore être préparé", () => {
  const v = (baseYear: number) => ({ id: "v", label: "", type: "plan" as const, status: "active" as const, baseYear, horizon: 3, asOf: { year: baseYear - 1, month: 12 }, createdAt: "2026-12-01", checks: [] });
  expect(preparePlanYear([], { year: 2027, month: 1 }, 10)).toBe(2027); expect(preparePlanYear([v(2027)], { year: 2027, month: 1 }, 10)).toBeNull(); expect(activeVersion([v(2027)], 2027)).not.toBeNull();
  const r = computePlan(buildPlanInput(raw({ today: { year: 2027, month: 1 } }))!.input); expect(simpleCols(r).map((c) => c.label)).toEqual(["Réel 2026", "Plan 2027", "Plan 2028", "Plan 2029"]);
});
it("noms proposés : seulement au démarrage, jamais un nom déjà pris", () => {
  expect(starterNames("revenus", ["salaire"])).not.toContain("Salaire"); expect(starterNames("fixes", ["a", "b", "c", "d"])).toEqual([]); expect(starterNames("revenus", ["Salaire", "Prime"])).toEqual([]); expect(starterNames("epargne", [])).toEqual([]);
});
