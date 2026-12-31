// Plan pluriannuel — versions enregistrées : conversion d'un résultat en version, lecture des cibles mensuelles et annuelles
// d'une version (Ce mois, Vue d'ensemble), re-forecast et comparaison « Plan · Re-forecast · Réel » (pur, testé :
// tests/plan-D.test.ts). Aucun calcul du plan ici : les chiffres viennent de computePlan (lib/fplan) et sont relus tels quels.
//  • Valeur d'une cellule = chiffre de l'utilisateur s'il a modifié la cellule, sinon la référence.
//  • Totaux par groupe : lignes feuilles seulement (un regroupement = somme de ses sous-lignes, jamais compté deux fois ;
//    ligne « …:gross » = mémo hors totaux), comme computePlan. Ligne sans valeur (ou sans répartition mensuelle) : listée
//    dans `missing`, jamais comptée 0 ; groupe dont toutes les lignes manquent → null.
//  • Capacité d'épargne = revenus − fixes − variables − projets (lib/fplan/allocate.savingsCapacity : même définition).
import { actualsFromEntries, type DayRow, type EntryRow } from "@/lib/fplan/adapters";
import type { PlanResult } from "@/lib/fplan/computePlan";
import type { Group, LineKey, MonthActual, Override } from "@/lib/fplan/types";
import type { CheckItem, NewVersion, PlanCellDto, SavedLine, VersionFull, VersionSummary } from "@/lib/hooks/usePlanData";
import { r2 } from "@/lib/num";

export const PLAN_GROUPS: Group[] = ["revenus", "fixes", "variables", "projets"];
export type GroupAmounts = Record<Group, number | null> & { capacity: number | null; missing: LineKey[] };
type VersionLike = Pick<VersionFull, "baseYear" | "horizon" | "lines">;

export const cellValue = (c: Pick<PlanCellDto, "refValue" | "userValue" | "overridden">) => (c.overridden && c.userValue != null ? c.userValue : c.refValue);
const isMemoKey = (k: LineKey) => k.endsWith(":gross");

/** Lignes feuilles d'une version (ni regroupement, ni mémo). */
export function leafLines(v: Pick<VersionFull, "lines">): SavedLine[] {
  const parents = new Set(v.lines.map((l) => l.parent).filter((p): p is string => !!p));
  return v.lines.filter((l) => !parents.has(l.key) && !isMemoKey(l.key));
}

function totalsOf(v: Pick<VersionFull, "lines">, pick: (l: SavedLine) => number | null): GroupAmounts {
  const sums: Record<Group, number> = { revenus: 0, fixes: 0, variables: 0, projets: 0 };
  const seen: Record<Group, number> = { revenus: 0, fixes: 0, variables: 0, projets: 0 };
  const known: Record<Group, number> = { revenus: 0, fixes: 0, variables: 0, projets: 0 };
  const missing: LineKey[] = [];
  for (const l of leafLines(v)) {
    seen[l.group]++;
    const x = pick(l);
    if (x == null) { missing.push(l.key); continue; }
    sums[l.group] += x; known[l.group]++;
  }
  const g = (k: Group) => (seen[k] > 0 && known[k] === 0 ? null : r2(sums[k]));
  const out = { revenus: g("revenus"), fixes: g("fixes"), variables: g("variables"), projets: g("projets"), capacity: null as number | null, missing };
  out.capacity = PLAN_GROUPS.some((k) => out[k] == null) ? null : r2(out.revenus! - out.fixes! - out.variables! - out.projets!);
  return out;
}

/** Totaux annuels d'une année de la version. */
export function planYearTotals(v: Pick<VersionFull, "lines">, year: number): GroupAmounts {
  return totalsOf(v, (l) => { const c = l.cells.find((x) => x.year === year); return c ? cellValue(c) : null; });
}
/** Cibles des mois donnés (1–12) d'une année : somme de la répartition mensuelle enregistrée de chaque ligne. */
export function planMonthsTotals(v: Pick<VersionFull, "lines">, year: number, months: number[]): GroupAmounts {
  return totalsOf(v, (l) => {
    const c = l.cells.find((x) => x.year === year); const ms = c?.months;
    if (!ms || ms.length !== 12) return null;
    let s = 0; for (const m of months) { const x = ms[m - 1]; if (x == null) return null; s += x; }
    return s;
  });
}
export const planMonth = (v: Pick<VersionFull, "lines">, year: number, month: number) => planMonthsTotals(v, year, [month]);
export const planYtd = (v: Pick<VersionFull, "lines">, year: number, upto: number) => planMonthsTotals(v, year, Array.from({ length: Math.max(0, Math.min(12, upto)) }, (_, i) => i + 1));

export type PlanVsActualRow = { key: Group | "capacity"; plan: number | null; actual: number | null; delta: number | null; /** écart défavorable (revenus sous le plan, charges au-dessus) */ adverse: boolean };
/** Plan, réel et écart (réel − plan) par groupe et pour la capacité d'épargne. */
export function planVsActual(plan: Pick<GroupAmounts, Group | "capacity">, actual: Pick<GroupAmounts, Group | "capacity">): PlanVsActualRow[] {
  return ([...PLAN_GROUPS, "capacity"] as (Group | "capacity")[]).map((key) => {
    const p = plan[key], a = actual[key]; const delta = p == null || a == null ? null : r2(a - p);
    const income = key === "revenus" || key === "capacity";
    return { key, plan: p, actual: a, delta, adverse: delta != null && (income ? delta < -0.5 : delta > 0.5) };
  });
}

/** Réel par groupe d'une liste de lignes (clé « rev:… », « fix:… », « var:… », « proj:… ») sur les mois donnés.
 *  Mois inconnu (aucune saisie) = null ; groupe sans aucun mois connu → null. */
export function actualGroups(actuals: Record<LineKey, MonthActual[]>, year: number, months: number[]): GroupAmounts {
  const groupOf = (k: LineKey): Group | null => (k.startsWith("rev:") ? "revenus" : k.startsWith("fix:") ? "fixes" : k.startsWith("var:") ? "variables" : k.startsWith("proj:") ? "projets" : null);
  const sums: Record<Group, number | null> = { revenus: null, fixes: null, variables: null, projets: null };
  for (const [k, xs] of Object.entries(actuals)) {
    const g = groupOf(k); if (!g || isMemoKey(k)) continue;
    for (const a of xs) if (a.year === year && months.includes(a.month) && a.amount != null) sums[g] = (sums[g] ?? 0) + a.amount;
  }
  const out = { revenus: sums.revenus == null ? null : r2(sums.revenus), fixes: sums.fixes == null ? null : r2(sums.fixes),
    variables: sums.variables == null ? null : r2(sums.variables), projets: sums.projets == null ? null : r2(sums.projets), capacity: null as number | null, missing: [] as LineKey[] };
  // un groupe sans saisie dans un mois saisi est connu (0) : le mois est connu dès qu'une ligne l'est
  const anyKnown = Object.values(actuals).some((xs) => xs.some((a) => a.year === year && months.includes(a.month) && a.amount != null));
  if (anyKnown) for (const g of PLAN_GROUPS) out[g] ??= 0;
  out.capacity = PLAN_GROUPS.some((k) => out[k] == null) ? null : r2(out.revenus! - out.fixes! - out.variables! - out.projets!);
  return out;
}

/** Réel par groupe des mois donnés d'une année, avec les MÊMES règles que le réel du plan (lib/fplan/adapters.actualsFromEntries :
 *  dépenses d'un projet → « Projets », retirées de leur catégorie ; jamais deux fois). Revenus : toutes les catégories saisies. */
export function entriesActualGroups(entries: EntryRow[], dayEntries: DayRow[], year: number, months: number[]): GroupAmounts {
  const upto = Math.max(...months, 1);
  const parts = actualsFromEntries({ entries: entries.filter((e) => e.year === year), dayEntries: dayEntries.filter((d) => d.year === year), balances: [], asOf: { year, month: upto } });
  return actualGroups(parts.actuals, year, months);
}

/** Lignes et cellules d'une version à partir d'un résultat : atterrissage N (année de base − 1) puis N+1…N+X, avec la
 *  répartition mensuelle de chaque année (somme = annuel, au centime). `overrides` : références au moment de la modification. */
export function versionLines(result: PlanResult, overrides: Override[] = []): SavedLine[] {
  return result.order.map((k, order) => {
    const r = result.lines[k]; const N = result.baseYear;
    const typed = overrides.find((o) => o.line === k && o.year === N); // réel de N écrit à la main : gardé comme tel
    const cells: PlanCellDto[] = [{ year: N, refValue: r.landing.manual ? r.landing.estimate ?? null : r.landing.landing, userValue: r.landing.manual ? r.landing.landing : null, overridden: !!r.landing.manual, note: typed?.note ?? null, baseRefAtOverride: typed?.baseRefAtOverride ?? null, months: null }];
    for (const y of result.years) {
      const c = r.years[y]; if (!c) continue;
      const ov = overrides.find((o) => o.line === k && o.year === y);
      cells.push({ year: y, refValue: c.ref, userValue: c.overridden ? c.value : null, overridden: c.overridden, note: c.note ?? null,
        baseRefAtOverride: c.overridden ? ov?.baseRefAtOverride ?? c.ref : null, months: r.phasing[y]?.months ?? null });
    }
    return { ...r.line, method: r.method, order, cells };
  });
}

/** Version à enregistrer (type « plan » ou « reforecast ») à partir d'un résultat : année de base = N+1. */
export function versionFromResult(result: PlanResult, o: { label: string; type?: NewVersion["type"]; settingsSnapshot: Record<string, unknown>; overrides?: Override[]; activate?: boolean; acknowledge?: boolean }): NewVersion {
  return { label: o.label, type: o.type ?? "plan", baseYear: result.baseYear + 1, horizon: result.years.length, asOf: result.asOf, settingsSnapshot: o.settingsSnapshot,
    checks: result.checks.map((c): CheckItem => ({ level: c.level, code: c.code, message: c.message, line: c.line ?? null, year: c.year ?? null })),
    lines: versionLines(result, o.overrides), activate: o.activate, acknowledge: o.acknowledge };
}

/**
 * Re-forecast d'un plan actif (année de base Y) : `result` = computePlan relancé avec le réel de Y à ce jour (asOf.year = Y),
 * donc l'atterrissage de Y (réel YTD + reste estimé) puis Y+1… La version produite est de type « reforecast », même année
 * de base et même horizon que le plan (cellules Y…Y+X−1) : le plan d'origine n'est ni modifié ni archivé (l'API n'archive
 * que l'ancienne version active du MÊME type). null si le résultat ne porte pas sur l'année du plan.
 */
export function reforecastVersion(result: PlanResult, plan: Pick<VersionSummary, "baseYear" | "horizon">, o: { settingsSnapshot: Record<string, unknown>; overrides?: Override[]; label?: string }): NewVersion | null {
  if (result.baseYear !== plan.baseYear) return null;
  const last = plan.baseYear + plan.horizon - 1;
  const v = versionFromResult(result, { label: o.label ?? `Re-forecast ${String(result.asOf.month).padStart(2, "0")}/${result.asOf.year}`, type: "reforecast",
    settingsSnapshot: o.settingsSnapshot, overrides: o.overrides, activate: true, acknowledge: true });
  return { ...v, baseYear: plan.baseYear, horizon: plan.horizon,
    lines: v.lines.map((l) => ({ ...l, cells: l.cells.filter((c) => c.year >= plan.baseYear && c.year <= last) })),
    checks: v.checks.filter((c) => c.year == null || (c.year >= plan.baseYear && c.year <= last)) };
}

/** Réel connu par ligne et par année (somme des mois connus ; aucune donnée → null, jamais 0). */
export function actualsByYear(actuals: Record<LineKey, MonthActual[]>): Record<LineKey, Record<number, number | null>> {
  const out: Record<LineKey, Record<number, number | null>> = {};
  for (const [k, xs] of Object.entries(actuals)) {
    const o: Record<number, number | null> = {};
    for (const a of xs) { if (!(a.year in o)) o[a.year] = null; if (a.amount != null) o[a.year] = r2((o[a.year] ?? 0) + a.amount); }
    out[k] = o;
  }
  return out;
}

export type CompareCell = { year: number; plan: number | null; reforecast: number | null; actual: number | null;
  /** re-forecast − plan */ delta: number | null; /** réel − plan */ deltaActual: number | null };
export type CompareRow = { key: LineKey; label: string; group: Group; parent: LineKey | null; isGroup: boolean; years: CompareCell[] };

/**
 * Comparaison « Plan v1 · Re-forecast · Réel » par ligne et par année (années du plan, à partir de son année de base),
 * puis une ligne par groupe (« group:<groupe> », lignes feuilles) et la capacité d'épargne (« capacity »).
 * Réel : `actuals` par ligne et par année (actualsByYear) — l'année en cours est un réel à date (YTD).
 */
export function compareVersions(plan: VersionLike, reforecast: VersionLike | null, actuals: Record<LineKey, Record<number, number | null>>): CompareRow[] {
  const years = Array.from({ length: plan.horizon }, (_, i) => plan.baseYear + i);
  const keys: LineKey[] = []; const meta = new Map<LineKey, SavedLine>();
  for (const l of [...plan.lines, ...(reforecast?.lines ?? [])]) if (!meta.has(l.key)) { meta.set(l.key, l); keys.push(l.key); }
  const valueIn = (v: VersionLike | null, k: LineKey, y: number) => { const c = v?.lines.find((l) => l.key === k)?.cells.find((x) => x.year === y); return c ? cellValue(c) : null; };
  const d = (a: number | null, b: number | null) => (a == null || b == null ? null : r2(a - b));
  const cell = (y: number, p: number | null, f: number | null, a: number | null): CompareCell => ({ year: y, plan: p, reforecast: f, actual: a, delta: d(f, p), deltaActual: d(a, p) });
  const rows: CompareRow[] = keys.map((k) => { const l = meta.get(k)!; return { key: k, label: l.label, group: l.group, parent: l.parent ?? null, isGroup: false,
    years: years.map((y) => cell(y, valueIn(plan, k, y), valueIn(reforecast, k, y), actuals[k]?.[y] ?? null)) }; });
  // totaux par groupe et capacité : feuilles du plan (et du re-forecast), réel des mêmes lignes
  const actualTotals = (y: number): GroupAmounts => {
    const leaves = new Set([...leafLines(plan), ...(reforecast ? leafLines(reforecast) : [])].map((l) => l.key));
    const acts: Record<LineKey, MonthActual[]> = {};
    for (const k of Array.from(leaves)) { const v = actuals[k]?.[y]; acts[k] = [{ year: y, month: 1, amount: v ?? null, complete: true }]; }
    return actualGroups(acts, y, [1]);
  };
  const totals = years.map((y) => ({ y, p: planYearTotals(plan, y), f: reforecast ? planYearTotals(reforecast, y) : null, a: actualTotals(y) }));
  for (const g of [...PLAN_GROUPS, "capacity"] as (Group | "capacity")[]) {
    rows.push({ key: g === "capacity" ? "capacity" : `group:${g}`, label: g === "capacity" ? "Capacité d'épargne" : GROUP_LABEL[g], group: g === "capacity" ? "revenus" : g, parent: null, isGroup: true,
      years: totals.map((t) => cell(t.y, t.p[g], t.f ? t.f[g] : null, t.a[g])) });
  }
  return rows;
}
export const GROUP_LABEL: Record<Group, string> = { revenus: "Revenus", fixes: "Charges fixes", variables: "Charges variables", projets: "Projets" };
