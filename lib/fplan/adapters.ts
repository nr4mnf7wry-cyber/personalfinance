// Plan pluriannuel — adaptateurs d'entrée (pur) : données de l'application → lignes, réel mensuel, échéanciers.
//  Aucune règle recalculée ici : occurrences des charges fixes = lib/calendar/fixedCosts.occurrence (fréquence, jour, fin,
//  exceptions « ce mois seulement », archivées, non confirmées) ; mois complet = soldes de début et de fin connus
//  (lib/finance/aggregate.computeMonthTotals → hasBalances, définition unique de l'épargne) ; montants en devise → EUR par
//  lib/fx/historical.eurAmountOf (taux inconnu → montant inconnu, jamais 0) ; libellés du salaire = lib/tax/salary.
//  Mois sans aucune saisie → montant null (inconnu). Mois saisi sans montant pour une ligne → 0 (connu).
//  Pas de double compte :
//   • charges fixes payées (DayEntry.fixedCostId) → ligne « fix:fc:<id> » ; le reste de la catégorie → « fix:cat:<catégorie> » ;
//   • dépenses d'un projet (MonthEntry.projectId, ou DayEntry.projectId) → « proj:goal:<id> », retirées de leur catégorie ;
//   • catégories de revenus « salaire » (registre de salaire utilisé) → exclues des « rev:cat:* » (lignes « rev:salary:* »).
import { occurrence, type FixedCost } from "@/lib/calendar/fixedCosts";
import { computeMonthTotals, type Balance, type Entry } from "@/lib/finance/aggregate";
import type { AsOf, LineKey, MonthActual, Pillar, PlanLine, ScheduleItem } from "@/lib/fplan/types";
import { eurAmountOf } from "@/lib/fx/historical";
import type { Rates } from "@/lib/fx/rates";
import { monthKey } from "@/lib/month";
import { r2 } from "@/lib/num";
import { KIND_LABEL, type SalaryKind } from "@/lib/tax/salary";
import type { Ledger } from "@/lib/tax/salarySchema";

export type PlanParts = { lines: PlanLine[]; actuals: Record<LineKey, MonthActual[]>; schedules: Record<LineKey, ScheduleItem[]> };
const empty = (): PlanParts => ({ lines: [], actuals: {}, schedules: {} });
/** Mois de janvier N-1 au dernier mois complet (asOf). */
export function actualMonths(asOf: AsOf) { const out: { year: number; month: number }[] = []; for (let m = 1; m <= 12; m++) out.push({ year: asOf.year - 1, month: m }); for (let m = 1; m <= asOf.month; m++) out.push({ year: asOf.year, month: m }); return out; }
const push = <T>(rec: Record<string, T[]>, k: string, v: T) => { (rec[k] ??= []).push(v); };

/** Échéancier des charges fixes par ligne « fix:fc:<id> » pour les années données (une occurrence = un montant dû ce mois). */
export function fromFixedCosts(fixedCosts: FixedCost[], years: number[]): Record<LineKey, ScheduleItem[]> {
  const out: Record<LineKey, ScheduleItem[]> = {};
  for (const fc of fixedCosts) for (const y of years) for (let m = 1; m <= 12; m++) {
    const o = occurrence(fc, y, m);
    if (o) push(out, `fix:fc:${fc.id}`, { year: y, month: m, amount: o.amount, kind: "recurring", label: fc.name });
  }
  return out;
}
/** Lignes des charges fixes actives (confirmées, non archivées). */
export function fixedCostLines(fixedCosts: FixedCost[]): PlanLine[] {
  return fixedCosts.filter((f) => f.confirmed && !f.archived).map((f) => ({ key: `fix:fc:${f.id}`, group: "fixes", label: f.name, method: "schedule", phasing: { kind: "schedule" }, source: { kind: "fixed_cost", id: f.id } }));
}

export type EntryRow = Entry & { projectId?: string | null; subCategory?: string };
export type DayRow = { year: number; month: number; group: string; category: string; amount: number; fixedCostId?: string | null; projectId?: string | null };
export type CategoryRow = { name: string; group: string; pillar?: string | null; archived?: boolean; ownerId?: string | null };
const PILLARS = new Set(["essentiel", "plaisir", "culture", "imprevu"]);

/** Réel mensuel par ligne (catégories, charges fixes payées, projets) à partir des saisies et des soldes. */
export function actualsFromEntries(input: { entries: EntryRow[]; dayEntries?: DayRow[]; balances: Balance[]; fixedCosts?: FixedCost[]; categories?: CategoryRow[];
  asOf: AsOf; excludeRevenueCategories?: string[] }): PlanParts {
  const parts = empty(); const months = actualMonths(input.asOf);
  const totals = new Map(computeMonthTotals(input.entries, input.balances).map((t) => [monthKey(t.year, t.month), t]));
  const excluded = new Set(input.excludeRevenueCategories ?? []);
  const fcIds = new Set((input.fixedCosts ?? []).map((f) => f.id));
  const amounts = new Map<string, Map<string, number>>(); // clé de ligne → mois → montant
  const add = (k: LineKey, y: number, m: number, v: number) => { const mm = amounts.get(k) ?? new Map(); mm.set(monthKey(y, m), (mm.get(monthKey(y, m)) ?? 0) + v); amounts.set(k, mm); };
  const lineOf = new Map<LineKey, PlanLine>();
  const catLine = (group: string, category: string): LineKey | null => {
    if (group === "epargne" || (group === "revenus" && excluded.has(category))) return null;
    const prefix = group === "revenus" ? "rev" : group === "fixes" ? "fix" : group === "variables" ? "var" : null;
    if (!prefix) return null;
    const key = `${prefix}:cat:${category}`;
    if (!lineOf.has(key)) {
      const cat = input.categories?.find((c) => c.name === category && c.group === group);
      const pillar = group === "variables" && cat?.pillar && PILLARS.has(cat.pillar) ? (cat.pillar as Pillar) : group === "variables" ? null : undefined;
      lineOf.set(key, { key, group: prefix === "rev" ? "revenus" : prefix === "fix" ? "fixes" : "variables", label: category, ...(pillar !== undefined ? { pillar } : {}),
        method: "run_rate", phasing: { kind: group === "variables" ? "seasonal" : "even" }, source: { kind: "category", id: category } });
    }
    return key;
  };
  const inRange = (y: number, m: number) => months.some((x) => x.year === y && x.month === m);
  for (const e of input.entries) {
    if (!inRange(e.year, e.month)) continue;
    if (e.projectId && e.group !== "revenus") { add(`proj:goal:${e.projectId}`, e.year, e.month, e.amount); continue; }
    const k = catLine(e.group, e.category); if (k) add(k, e.year, e.month, e.amount);
  }
  for (const d of input.dayEntries ?? []) {
    if (!inRange(d.year, d.month)) continue;
    const projectLine = input.entries.some((e) => e.year === d.year && e.month === d.month && e.group === d.group && e.category === d.category && e.projectId);
    const k = catLine(d.group, d.category);
    if (d.fixedCostId && fcIds.has(d.fixedCostId) && !projectLine) { add(`fix:fc:${d.fixedCostId}`, d.year, d.month, d.amount); if (k) add(k, d.year, d.month, -d.amount); }
    else if (d.projectId && !projectLine && d.group !== "revenus") { add(`proj:goal:${d.projectId}`, d.year, d.month, d.amount); if (k) add(k, d.year, d.month, -d.amount); }
  }
  // Compte à deux : un mois est rempli personne par personne (le salaire de l'un saisi ne met pas celui de l'autre à 0)
  const ownerOf = new Map((input.categories ?? []).filter((c) => c.group === "revenus").map((c) => [c.name, c.ownerId ?? ""]));
  const revenueKey = (category: string, y: number, m: number) => `${ownerOf.get(category) ?? ""}|${monthKey(y, m)}`;
  const revenueMonths = new Set([...input.entries, ...(input.dayEntries ?? [])].filter((e) => e.group === "revenus" && e.amount !== 0).map((e) => revenueKey(e.category, e.year, e.month)));
  for (const f of input.fixedCosts ?? []) if (f.confirmed && !f.archived) amounts.set(`fix:fc:${f.id}`, amounts.get(`fix:fc:${f.id}`) ?? new Map());
  for (const [k, mm] of Array.from(amounts.entries())) {
    // reste d'une catégorie fixe entièrement couvert par ses charges fixes : pas de ligne « fix:cat »
    if (k.startsWith("fix:cat:") && Array.from(mm.values()).every((v) => Math.abs(v) < 0.005)) continue;
    // Mois « rempli » : pour un revenu, au moins un revenu (toute catégorie) est saisi ce mois-là — une catégorie absente
    // d'un mois où d'autres revenus sont saisis vaut 0 (ex. pas de prime ce mois-là), tandis qu'un mois sans aucun revenu
    // saisi n'est pas 0 : il est estimé. Pour une charge, le mois a des saisies (catégorie absente = 0 dépensé). Les soldes
    // de fin de mois ne sont pas exigés : ils servent à l'épargne, pas à l'atterrissage des revenus et des charges.
    const isRevenue = k.startsWith("rev:");
    parts.actuals[k] = months.map(({ year, month }) => {
      const t = totals.get(monthKey(year, month)); const v = mm.get(monthKey(year, month));
      const filled = isRevenue ? revenueMonths.has(revenueKey(k.slice("rev:cat:".length), year, month)) : !!t;
      return { year, month, amount: filled ? r2(v ?? 0) : null, complete: filled };
    });
    const l = lineOf.get(k); if (l) parts.lines.push(l);
  }
  return parts;
}

/** Dépenses prévues du planificateur : ponctuels des lignes de catégorie (kind « one_off » : jamais moyennés) ;
 *  celles d'un projet vont à son échéancier (« proj:goal:<id> »). Payées comprises (leur montant est dans le réel). */
export function plannedOneOffs(planned: { year: number; month: number; group: string; category: string; amount: number; name?: string; projectId?: string | null }[]): Record<LineKey, ScheduleItem[]> {
  const out: Record<LineKey, ScheduleItem[]> = {};
  for (const p of planned) {
    const key = p.projectId ? `proj:goal:${p.projectId}` : `${p.group === "revenus" ? "rev" : p.group === "fixes" ? "fix" : "var"}:cat:${p.category}`;
    push(out, key, { year: p.year, month: p.month, amount: p.amount, kind: "one_off", label: p.name ?? p.category });
  }
  return out;
}

/** Projets (objectifs de type « project ») : une ligne « proj:goal:<id> » ; échéancier = dépenses prévues du projet, sinon
 *  la cible restante au mois de la date cible (signalé « Cible du projet »). Réel = dépenses du projet (lib/goals/current.projectSpending). */
export function projectInputs(goals: { id: string; name: string; type: string; targetAmount: number | null; targetDate: string | null; archived?: boolean; status?: string }[],
  plannedByProject: Record<LineKey, ScheduleItem[]>, spending: Record<string, { year: number; month: number; amount: number }[]>, asOf: AsOf, completeMonths?: Set<string>): PlanParts {
  const parts = empty(); const months = actualMonths(asOf);
  for (const g of goals) {
    if (g.type !== "project" || g.archived || g.status === "closed") continue;
    const key = `proj:goal:${g.id}`;
    parts.lines.push({ key, group: "projets", label: g.name, method: "schedule", phasing: { kind: "schedule" }, source: { kind: "project", id: g.id } });
    const sp = spending[g.id] ?? [];
    const spent = r2(sp.reduce((a, s) => a + s.amount, 0));
    parts.actuals[key] = months.map(({ year, month }) => ({ year, month, amount: r2(sp.filter((s) => s.year === year && s.month === month).reduce((a, s) => a + s.amount, 0)),
      complete: completeMonths ? completeMonths.has(monthKey(year, month)) : true }));
    const sched = (plannedByProject[key] ?? []).map((s) => ({ ...s }));
    const future = sched.some((s) => s.year * 12 + s.month > asOf.year * 12 + asOf.month);
    if (!future && g.targetAmount != null && g.targetDate) {
      const [y, m] = g.targetDate.slice(0, 7).split("-").map(Number);
      const rest = r2(g.targetAmount - spent);
      if (y * 12 + m > asOf.year * 12 + asOf.month && rest > 0) sched.push({ year: y, month: m, amount: rest, kind: "one_off", label: "Cible du projet" });
    }
    parts.schedules[key] = sched;
  }
  return parts;
}

const SPECIAL: SalaryKind[] = ["pecule", "treizieme", "prime", "arrieres"];
const SUB: Record<SalaryKind, string> = { normal: "normal", pecule: "pecule", treizieme: "treizieme", prime: "bonus", arrieres: "arrieres" };
/** Salaire par personne depuis le registre mensuel (lib/tax/salary) : regroupement « rev:salary:<p> » (net) avec sous-lignes
 *  par nature (salaire, pécule, 13e mois, prime « :bonus », arriérés) et mémo « rev:salary:<p>:gross » (brut, hors totaux).
 *  Échéancier de N (mois à venir ou non saisis) : dernier net (brut) normal connu de N ; mois particuliers → mêmes mois de N-1.
 *  Aucune base connue → pas d'échéancier (atterrissage inconnu, jamais 0). Strictement personnel : jamais partagé. */
export function salaryInputs(ledgers: { n1: Ledger | null; n: Ledger | null }, asOf: AsOf, persons: { index: number; label: string }[]): PlanParts {
  const parts = empty(); const N = asOf.year; const months = actualMonths(asOf);
  const linesOf = (y: number) => (y === N ? ledgers.n : y === N - 1 ? ledgers.n1 : null)?.lines ?? [];
  for (const p of persons) {
    const parent = `rev:salary:${p.index}`;
    const any = [...linesOf(N - 1), ...linesOf(N)].some((l) => l.person === p.index);
    if (!any) continue;
    parts.lines.push({ key: parent, group: "revenus", label: `Salaire net · ${p.label}`, person: String(p.index), method: "schedule", phasing: { kind: "even" }, source: { kind: "salary", id: String(p.index) } });
    const entered = (y: number, m: number) => linesOf(y).some((l) => l.person === p.index && l.month === m);
    const build = (key: string, label: string, kinds: SalaryKind[], field: "net" | "gross", extra: Partial<PlanLine>) => {
      const val = (y: number, m: number) => { const ls = linesOf(y).filter((l) => l.person === p.index && l.month === m && kinds.includes(l.kind as SalaryKind));
        if (!entered(y, m)) return null; if (ls.some((l) => l[field] == null)) return null; return r2(ls.reduce((a, l) => a + (l[field] as number), 0)); };
      const actuals = months.map(({ year, month }) => { const v = val(year, month); return { year, month, amount: v, complete: v != null }; });
      const known = actuals.some((a) => a.amount != null && a.amount !== 0);
      const sched: ScheduleItem[] = [];
      if (kinds.includes("normal")) {
        const last = [...linesOf(N)].filter((l) => l.person === p.index && l.kind === "normal" && l[field] != null && l.month <= asOf.month).sort((a, b) => b.month - a.month)[0];
        if (last) for (let m = 1; m <= 12; m++) if (m > asOf.month || val(N, m) == null) sched.push({ year: N, month: m, amount: last[field] as number, kind: "recurring", label: KIND_LABEL.normal });
      }
      for (const k of kinds.filter((x) => SPECIAL.includes(x))) for (const l of linesOf(N - 1).filter((x) => x.person === p.index && x.kind === k && x[field] != null))
        if ((l.month > asOf.month || !entered(N, l.month)) && !linesOf(N).some((x) => x.person === p.index && x.kind === k && x.month === l.month)) sched.push({ year: N, month: l.month, amount: l[field] as number, kind: "recurring", label: KIND_LABEL[k] });
      if (!known && !sched.length) return;
      parts.lines.push({ key, group: "revenus", label, person: String(p.index), method: "schedule", phasing: kinds.includes("normal") ? { kind: "even" } : { kind: "seasonal" }, source: { kind: "salary", id: String(p.index) }, ...extra });
      parts.actuals[key] = actuals; if (sched.length) parts.schedules[key] = sched;
    };
    for (const k of ["normal", ...SPECIAL] as SalaryKind[]) build(`${parent}:${SUB[k]}`, KIND_LABEL[k], [k], "net", { parent });
    build(`${parent}:gross`, `Salaire brut · ${p.label}`, ["normal", ...SPECIAL], "gross", {});
  }
  return parts;
}

/** Revenus de placements (dividendes nets de retenue, en EUR) : ligne « rev:inv:dividends ». Devise sans taux → mois inconnu. */
export function investmentIncomeInputs(dividends: { date: string; gross: number; withholdingTax: number; currency: string; fxRateToEur?: number | null }[], rates: Rates, asOf: AsOf): PlanParts {
  const parts = empty(); if (!dividends.length) return parts;
  const key = "rev:inv:dividends";
  const by = new Map<string, number | null>();
  for (const d of dividends) {
    const k = d.date.slice(0, 7); const v = eurAmountOf({ amount: d.gross - d.withholdingTax, currency: d.currency, fxRateToEur: d.fxRateToEur }, rates).value;
    const cur = by.has(k) ? by.get(k)! : 0;
    by.set(k, v == null || cur == null ? null : cur + v);
  }
  parts.lines.push({ key, group: "revenus", label: "Dividendes nets", method: "last_year", phasing: { kind: "seasonal" }, source: { kind: "investment_income", id: "dividends" } });
  parts.actuals[key] = actualMonths(asOf).map(({ year, month }) => { const v = by.has(monthKey(year, month)) ? by.get(monthKey(year, month))! : 0; return { year, month, amount: v == null ? null : r2(v), complete: v != null }; });
  return parts;
}

/** Réunit plusieurs adaptateurs (une clé de ligne n'apparaît qu'une fois ; les échéanciers d'une même clé s'additionnent). */
export function mergeParts(...ps: PlanParts[]): PlanParts {
  const out = empty(); const seen = new Set<string>();
  for (const p of ps) {
    for (const l of p.lines) if (!seen.has(l.key)) { seen.add(l.key); out.lines.push(l); }
    Object.assign(out.actuals, Object.fromEntries(Object.entries(p.actuals).filter(([k]) => !out.actuals[k])));
    for (const [k, v] of Object.entries(p.schedules)) out.schedules[k] = [...(out.schedules[k] ?? []), ...v];
  }
  return out;
}

/** Nom comparable : casse, accents et espaces ignorés (« Loyer », « loyer  », « Loyér » = même charge). */
export const sameNameKey = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Une seule ligne par nom : une charge fixe et une catégorie (ou deux charges fixes) de même nom deviennent une ligne.
 *  • Revenus entre eux ; charges fixes et variables entre elles (la charge fixe garde la ligne : son échéancier sert aux
 *    mois à venir). Salaire, impôt, projets et sous-lignes ne sont jamais fusionnés.
 *  • Réel du mois = somme des réels connus (null seulement si tous sont inconnus) ; échéanciers réunis.
 *  • `alias` : ancienne clé → clé gardée (les modifications d'une version enregistrée suivent la ligne fusionnée).
 */
export function mergeSameName(parts: PlanParts): PlanParts & { alias: Record<LineKey, LineKey> } {
  const family = (l: PlanLine) => (l.parent || ["salary", "tax", "project", "manual"].includes(l.source.kind) || l.group === "projets" ? null : l.group === "revenus" ? "rev" : "charge");
  const buckets = new Map<string, PlanLine[]>();
  for (const l of parts.lines) { const f = family(l); if (!f) continue; const k = `${f}|${sameNameKey(l.label)}`; buckets.set(k, [...(buckets.get(k) ?? []), l]); }
  const alias: Record<LineKey, LineKey> = {};
  const out: PlanParts = { lines: [], actuals: { ...parts.actuals }, schedules: { ...parts.schedules } };
  const dropped = new Set<LineKey>();
  for (const group of Array.from(buckets.values())) {
    if (group.length < 2) continue;
    const keep = group.find((l) => l.source.kind === "fixed_cost") ?? group[0];
    const others = group.filter((l) => l !== keep);
    const series = group.map((l) => parts.actuals[l.key]).filter((a): a is MonthActual[] => !!a);
    if (series.length) {
      const months = new Map<string, { year: number; month: number; parts: MonthActual[] }>();
      for (const s of series) for (const a of s) { const k = monthKey(a.year, a.month); const m = months.get(k) ?? { year: a.year, month: a.month, parts: [] }; m.parts.push(a); months.set(k, m); }
      out.actuals[keep.key] = Array.from(months.values()).sort((a, b) => a.year - b.year || a.month - b.month).map((m) => {
        const known = m.parts.filter((p) => p.amount != null);
        return { year: m.year, month: m.month, amount: known.length ? r2(known.reduce((s, p) => s + (p.amount as number), 0)) : null, complete: known.length > 0 && known.every((p) => p.complete) };
      });
    }
    out.schedules[keep.key] = group.flatMap((l) => parts.schedules[l.key] ?? []);
    for (const o of others) { alias[o.key] = keep.key; dropped.add(o.key); delete out.actuals[o.key]; delete out.schedules[o.key]; }
  }
  out.lines = parts.lines.filter((l) => !dropped.has(l.key));
  return { ...out, alias };
}
