// Plan pluriannuel — calcul complet et incrémental (pur, testé : tests/fplan/computePlan.test.ts, banc < 150 ms).
//  Ordre : atterrissage N par ligne → référence N+1 → années N+1…N+X (modifications) → répartition mensuelle → totaux par
//  groupe → capacité d'épargne → allocation → objectifs → contrôles. Une seule entrée (PlanInput), un seul résultat (PlanResult).
//  Réel de N écrit à la main (modification dont l'année est N, colonne N de la grille) : remplace l'atterrissage calculé.
//  Méthode d'atterrissage : celle de la ligne si elle a été choisie (methodOverridden), sinon le défaut des réglages
//  (salaire : defaultMethod.salary ; sinon defaultMethod[groupe]).
//  Totaux : lignes feuilles uniquement (un regroupement = somme de ses sous-lignes, jamais compté deux fois ; une ligne
//  « …:gross » est un mémo hors totaux). Cellule inconnue : reste null ; le total additionne le connu et liste les lignes
//  manquantes (badge « Incomplet », contrôle « missing_value »).
//  Incrémental : computePlan(input, prev, { lines }) ne recalcule que ces lignes (atterrissage compris) ; { years } (hypothèses,
//  événements, modifications) recalcule références et années de toutes les lignes en gardant les atterrissages. Les étapes
//  globales (totaux, allocation, objectifs, contrôles) sont toujours refaites (rapides ; Monte Carlo mis en cache).
//  Le résultat est identique à un recalcul complet (test).
import type { AssetKey, Assumption } from "@/lib/finance/montecarlo";
import { allocate, savingsCapacity, type AllocationResult, type AllocGoalInput, type Capacity, type YearTotals } from "@/lib/fplan/allocate";
import { consistencyChecks, type Check } from "@/lib/fplan/consistencyChecks";
import { goalOutcomes, type GoalOutcome } from "@/lib/fplan/goalOutcomes";
import { landing, manualYear, type LandingResult } from "@/lib/fplan/landing";
import { phase, type Phasing } from "@/lib/fplan/phase";
import { aggregateParents, projectLine, type LineYears } from "@/lib/fplan/projectYears";
import { isMemo, isSalary, reference, type ReferenceResult } from "@/lib/fplan/reference";
import type { AsOf, Driver, Group, LandingMethod, LifeEvent, LineKey, MonthActual, Override, Pillar, PlanLine, PlanSettings, ScheduleItem } from "@/lib/fplan/types";
import type { GoalType } from "@/lib/goals/plan";
import { r2 } from "@/lib/num";
import { blendedReturn } from "@/lib/plan/assumptions";

export const GROUPS: Group[] = ["revenus", "fixes", "variables", "projets"];
export type PlanGoal = { id: string; name: string; priority: number; type: GoalType; target: number | null; current: number | null; targetYear: number | null;
  /** ligne de projet du plan (« proj:goal:<id> ») : l'année de dépense en est déduite */ lineKey?: LineKey | null };
export type PlanInput = {
  asOf: AsOf; settings: PlanSettings; lines: PlanLine[];
  /** réel par ligne, toutes années utiles (N-1 et N) */ actuals: Record<LineKey, MonthActual[]>;
  /** montants connus par ligne, toutes années */ schedules: Record<LineKey, ScheduleItem[]>;
  manualRemaining?: Record<LineKey, number | null>;
  drivers: Driver[]; events: LifeEvent[]; overrides: Override[];
  allocation: { reserveNow: number | null; pensionTaxEfficient: number | null | Record<number, number | null>; debts: { id: string; remaining: number | null }[] };
  goals: PlanGoal[];
  /** Hypothèses partagées (lib/plan/assumptions) et allocation actuelle du portefeuille (%, pour les objectifs d'investissement) */
  assumptions: { assets: Record<AssetKey, Assumption>; inflationPct: number; portfolio: Record<AssetKey, number> | null };
  monteCarlo?: { runs: number; seed: number } | null;
};
export type LineResult = {
  line: PlanLine; method: LandingMethod; isAggregate: boolean; isNew: boolean;
  actualN1: { value: number | null; incomplete: boolean };
  landing: LandingResult; reference: ReferenceResult; years: LineYears; phasing: Record<number, Phasing | null>;
};
export type GroupTotals = YearTotals & { missing: LineKey[] };
export type MonthlyTotals = Record<Group | "capacity", number[]>;
export type PlanResult = {
  baseYear: number; asOf: AsOf; years: number[]; order: LineKey[]; lines: Record<LineKey, LineResult>;
  totals: { actualN1: GroupTotals; landing: GroupTotals; reference: GroupTotals; plan: Record<number, GroupTotals>; refByYear: Record<number, GroupTotals> };
  monthly: Record<number, MonthlyTotals>; pillarTotals: Record<number, Partial<Record<Pillar | "none", number>>>;
  capacity: Capacity[]; allocation: AllocationResult; goals: GoalOutcome[]; goalInputs: AllocGoalInput[]; checks: Check[];
};
export type Changed = { lines?: LineKey[]; years?: number[] };

/** Sources qui ont un échéancier (charges fixes, salaire, projets, fiscalité) : les autres ne peuvent pas suivre « schedule ». */
const SCHEDULED = new Set(["fixed_cost", "salary", "project", "tax"]);
export function effectiveMethod(line: PlanLine, settings: PlanSettings): LandingMethod {
  if (line.methodOverridden) return line.method;
  const m = settings.defaultMethod[isSalary(line) ? "salary" : line.group] ?? line.method;
  return m === "schedule" && !SCHEDULED.has(line.source.kind) ? "run_rate" : m;
}
const mcCache = new Map<string, number | null>();

/** Ligne ajoutée à la main dans le plan (charge ou revenu futur qui n'existe pas encore). */
export const isManualLine = (l: Pick<PlanLine, "key">) => l.key.startsWith("man:");

/** Lignes du plan + lignes créées par les événements de vie. */
function allLines(input: PlanInput) {
  const keys = new Set(input.lines.map((l) => l.key)); const out = [...input.lines];
  // Ligne ajoutée à la main pour les années futures (« man:… ») : aucun réel, 0 tant qu'aucun montant n'est saisi
  const created = new Set<LineKey>(input.lines.filter(isManualLine).map((l) => l.key));
  for (const e of input.events) for (const eff of e.effects) if (typeof eff.line !== "string" && !keys.has(eff.line.newLine.key)) { out.push(eff.line.newLine); keys.add(eff.line.newLine.key); created.add(eff.line.newLine.key); }
  return { lines: out, created };
}

function lineResult(line: PlanLine, input: PlanInput, isNew: boolean, isAggregate: boolean, keepLanding?: LineResult): LineResult {
  const N = input.asOf.year; const acts = input.actuals[line.key] ?? []; const sched = input.schedules[line.key] ?? [];
  const method = effectiveMethod(line, input.settings); const l = { ...line, method };
  let land: LandingResult; let actualN1 = keepLanding?.actualN1;
  if (keepLanding) land = keepLanding.landing;
  else if (isNew) land = { year: N, asOfMonth: input.asOf.month, method, ytd: 0, remaining: 0, landing: 0, oneOffs: 0, incomplete: false, explain: { steps: [{ label: "Nouvelle ligne (événement)", value: 0 }], monthsUsed: [], flags: [] } };
  else land = landing(l, acts.filter((a) => a.year === N - 1), acts.filter((a) => a.year === N), sched, input.asOf, input.settings, input.manualRemaining?.[line.key] ?? null);
  // Réel de l'année N écrit à la main (modification portant sur N) : il fait foi, l'estimation reste visible dans le détail
  const typed = keepLanding || isAggregate ? undefined : input.overrides.find((o) => o.line === line.key && o.year === N);
  if (typed) land = manualYear(land, typed.value, !isNew);
  if (!actualN1) {
    const n1 = acts.filter((a) => a.year === N - 1);
    const known = n1.filter((a) => a.amount != null);
    actualN1 = { value: known.length ? r2(known.reduce((s, a) => s + a.amount!, 0)) : null, incomplete: known.length < 12 || n1.some((a) => !a.complete) };
  }
  const ref = reference(l, land, input.drivers, input.events, sched, input.settings, { isNewLine: isNew });
  const years = isAggregate ? {} : projectLine(l, ref, input.drivers, input.events, sched, input.overrides, input.settings, { isNewLine: isNew });
  return { line: l, method, isAggregate, isNew, actualN1, landing: land, reference: ref, years, phasing: {} };
}

/** Ligne de regroupement : coquille remplie par la somme de ses sous-lignes (jamais d'atterrissage ni de référence propres). */
function aggregateShell(line: PlanLine, input: PlanInput): LineResult {
  const N = input.asOf.year; const ex = () => ({ steps: [], monthsUsed: [], flags: [] });
  return { line, method: line.method, isAggregate: true, isNew: false, actualN1: { value: null, incomplete: false },
    landing: { year: N, asOfMonth: input.asOf.month, method: line.method, ytd: null, remaining: null, landing: null, oneOffs: 0, incomplete: false, explain: ex() },
    reference: { year: N + 1, value: null, raw: null, underlying: null, asOf: input.asOf, explain: ex() }, years: {}, phasing: {} };
}

function phasingOf(r: LineResult, input: PlanInput) {
  const refYear = input.settings.seasonalityRefYear ?? input.asOf.year - 1;
  const acts = input.actuals[r.line.key] ?? [];
  const lastYear = Array.from({ length: 12 }, (_, i) => acts.find((a) => a.year === refYear && a.month === i + 1)?.amount ?? null);
  const rule = r.line.phasing.kind === "seasonal" && !input.settings.seasonality ? { kind: "even" as const } : r.line.phasing;
  const out: Record<number, Phasing | null> = {};
  for (const [y, c] of Object.entries(r.years)) out[+y] = phase(c.value, rule, lastYear, input.schedules[r.line.key] ?? [], +y);
  return out;
}

function groupTotals(year: number, leaves: LineResult[], pick: (r: LineResult) => number | null): GroupTotals {
  const t: GroupTotals = { year, revenus: 0, fixes: 0, variables: 0, projets: 0, missing: [] };
  const known: Record<string, number> = {}, unknown: Record<string, number> = {};
  for (const r of leaves) {
    const v = pick(r);
    if (v == null) { t.missing.push(r.line.key); unknown[r.line.group] = (unknown[r.line.group] ?? 0) + 1; continue; }
    known[r.line.group] = (known[r.line.group] ?? 0) + 1; t[r.line.group] = (t[r.line.group] as number) + v;
  }
  // Groupe dont toutes les lignes sont inconnues : total inconnu (« — »), jamais 0 ; un groupe sans ligne vaut bien 0,
  // sauf les revenus : sans aucun revenu dans le plan, la capacité d'épargne n'est pas « moins les charges », elle est inconnue
  if (!known.revenus) unknown.revenus = Math.max(1, unknown.revenus ?? 0);
  for (const g of GROUPS) t[g] = !known[g] && unknown[g] ? null : r2(t[g] as number);
  return t;
}

export function computePlan(input: PlanInput, prev?: PlanResult | null, changed?: Changed | null): PlanResult {
  const N = input.asOf.year; const H = Math.max(1, Math.min(10, input.settings.horizon));
  const years = Array.from({ length: H }, (_, i) => N + 1 + i);
  const { lines, created } = allLines(input);
  const parents = new Set(lines.map((l) => l.parent).filter((p): p is string => !!p));
  const incremental = !!prev && !!changed && prev.years.join() === years.join();
  const changedLines = new Set(changed?.lines ?? []);
  const res: Record<LineKey, LineResult> = {};
  for (const l of lines) {
    const p = incremental ? prev!.lines[l.key] : undefined;
    const lineChanged = changedLines.has(l.key) || !p;
    if (p && !lineChanged && !changed!.years?.length && !parents.has(l.key)) { res[l.key] = p; continue; }
    if (parents.has(l.key)) { res[l.key] = aggregateShell(l, input); continue; }
    const r = lineResult(l, input, created.has(l.key), false, p && !lineChanged ? p : undefined);
    r.phasing = phasingOf(r, input);
    res[l.key] = r;
  }
  // regroupements : années = somme des sous-lignes ; atterrissage/référence/réel = somme aussi
  const yearsMap: Record<LineKey, LineYears> = {};
  for (const l of lines) if (!parents.has(l.key)) yearsMap[l.key] = res[l.key].years;
  aggregateParents(lines, yearsMap, input.overrides);
  const childrenOf = (k: string) => lines.filter((x) => x.parent === k).map((x) => res[x.key]);
  const sumOrNull = (xs: (number | null)[]) => (xs.some((x) => x == null) ? null : r2(xs.reduce((a: number, b) => a + (b as number), 0)));
  const leavesUnder = (k: string): LineResult[] => childrenOf(k).flatMap((c) => (parents.has(c.line.key) ? leavesUnder(c.line.key) : [c]));
  for (const k of Array.from(parents)) {
    const r = res[k]; if (!r) continue; const kids = leavesUnder(k);
    r.years = yearsMap[k] ?? {};
    r.actualN1 = { value: sumOrNull(kids.map((c) => c.actualN1.value)), incomplete: kids.some((c) => c.actualN1.incomplete) };
    const land = sumOrNull(kids.map((c) => c.landing.landing)), ref = sumOrNull(kids.map((c) => c.reference.value));
    r.landing.ytd = sumOrNull(kids.map((c) => c.landing.ytd)); r.landing.remaining = sumOrNull(kids.map((c) => c.landing.remaining)); r.landing.landing = land;
    r.landing.oneOffs = r2(kids.reduce((a, c) => a + c.landing.oneOffs, 0)); r.landing.incomplete = kids.some((c) => c.landing.incomplete);
    r.landing.explain.steps.push({ label: `Somme des sous-lignes · atterrissage ${N}`, value: land });
    r.reference.value = ref; r.reference.raw = sumOrNull(kids.map((c) => c.reference.raw));
    r.reference.explain.steps.push({ label: `Somme des sous-lignes · référence ${N + 1}`, value: ref });
  }
  const leaves = lines.filter((l) => !parents.has(l.key) && !isMemo(l)).map((l) => res[l.key]);

  const totals = {
    actualN1: groupTotals(N - 1, leaves, (r) => r.actualN1.value), landing: groupTotals(N, leaves, (r) => r.landing.landing),
    reference: groupTotals(N + 1, leaves, (r) => r.reference.value),
    plan: Object.fromEntries(years.map((y) => [y, groupTotals(y, leaves, (r) => r.years[y]?.value ?? null)])) as Record<number, GroupTotals>,
    refByYear: Object.fromEntries(years.map((y) => [y, groupTotals(y, leaves, (r) => r.years[y]?.ref ?? null)])) as Record<number, GroupTotals>,
  };
  const monthly: Record<number, MonthlyTotals> = {};
  const pillarTotals: PlanResult["pillarTotals"] = {};
  for (const y of years) {
    const m: MonthlyTotals = { revenus: new Array(12).fill(0), fixes: new Array(12).fill(0), variables: new Array(12).fill(0), projets: new Array(12).fill(0), capacity: new Array(12).fill(0) };
    const pt: Partial<Record<Pillar | "none", number>> = {};
    for (const r of leaves) {
      const ph = r.phasing[y]; if (ph) ph.months.forEach((v, i) => { m[r.line.group][i] += v; });
      const v = r.years[y]?.value;
      if (r.line.group === "variables" && v != null) { const p = r.line.pillar ?? "none"; pt[p] = r2((pt[p] ?? 0) + v); }
    }
    for (const g of GROUPS) m[g] = m[g].map(r2);
    m.capacity = m.revenus.map((v, i) => r2(v - m.fixes[i] - m.variables[i] - m.projets[i]));
    monthly[y] = m; pillarTotals[y] = pt;
  }
  const capacity = savingsCapacity(years.map((y) => totals.plan[y]));
  const ret = input.assumptions.portfolio ? blendedReturn(input.assumptions.assets, input.assumptions.portfolio) : null;
  const goalInputs: AllocGoalInput[] = input.goals.map((g) => {
    const sched = g.lineKey ? res[g.lineKey]?.years : undefined;
    const spendYear = sched ? years.find((y) => (sched[y]?.value ?? 0) > 0) ?? null : null;
    return { id: g.id, name: g.name, priority: g.priority, type: g.type, target: g.target, current: g.current, targetYear: spendYear ?? g.targetYear, spendYear, annualReturnPct: g.type === "wealth" ? ret : null };
  });
  const fixedMonthly = Object.fromEntries(years.map((y) => [y, totals.plan[y].fixes == null ? null : r2((totals.plan[y].fixes as number) / 12)]));
  const allocation = allocate(capacity, input.settings.allocation, { fixedMonthly, reserveNow: input.allocation.reserveNow, pensionTaxEfficient: input.allocation.pensionTaxEfficient, goals: goalInputs, debts: input.allocation.debts });
  const goals = goalOutcomes(goalInputs, allocation, { assumptions: input.assumptions, portfolio: input.assumptions.portfolio, pillarTotals, monteCarlo: input.monteCarlo ?? null, mcCache });
  const result: PlanResult = { baseYear: N, asOf: input.asOf, years, order: lines.map((l) => l.key), lines: res, totals, monthly, pillarTotals, capacity, allocation, goals, goalInputs, checks: [] };
  result.checks = consistencyChecks(result);
  return result;
}
