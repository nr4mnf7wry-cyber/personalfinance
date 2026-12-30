// Compte à deux : ce qu'un membre voit quand il regarde ses chiffres séparément (pur, testé : tests/couple.test.ts).
// UNE règle pour toutes les données : ce qui est à lui compte en entier, ce qui est au couple pour moitié, ce qui est à
// l'autre pas du tout. Les charges sont communes (moitié) ; les revenus suivent le propriétaire de leur catégorie.
// Même fonction pour l'affichage (lib/prisma.ts, lecture) et pour la séparation (lib/couple/dataset.ts) : après une
// séparation, chacun retrouve exactement les chiffres de sa vue.
//  • À partir du premier mois commun (`from`) seulement. Avant : chacun ses dépenses, telles qu'il les avait saisies, et ses
//    biens, prêts et comptes d'alors. La somme des deux vues reste le total à deux, avant comme après.
import { shortRevenue, type Owner } from "@/lib/couple/names";
import { openingDay, prevYm, ymKey } from "@/lib/couple/period";

export const COMMON_SHARE = 0.5;
export type ViewContext = {
  owner: string; name: string;
  /** catégorie de revenu → propriétaire */
  revenue: Map<string, Owner>;
  /** compte bancaire → propriétaire */
  accounts: Map<string, Owner>;
  /** objectif → propriétaire */
  goals: Map<string, Owner>;
  /** premier mois commun (AAAA-MM) ; absent = commun depuis toujours */
  from?: string | null;
  /** compte bancaire → à qui il était avant ce mois, s'il a changé */
  pastAccounts?: Map<string, string>;
  /** avant ce mois, charges datées d'une ligne (lineKey) : total de la personne et total des deux */
  dated?: Map<string, { mine: number; all: number }>;
  /** joint `common` (montant selon la règle d'après) et `other` (rien à cette personne) aux montants d'avant : le plan compare à règle égale */
  withCommon?: boolean;
  /** biens, prêts et comptes : part actuelle à toutes les dates (séparation) */
  constantStock?: boolean;
};
type Row = Record<string, any>;

export const shareOf = (owner: Owner | undefined, view: string) => (owner == null ? COMMON_SHARE : owner === view ? 1 : 0);

/** Avant le premier mois commun : à la personne à qui c'était, sinon même règle qu'après. */
const pastShare = (past: string | null | undefined, owner: Owner | undefined, view: string) => (past ? (past === view ? 1 : 0) : shareOf(owner, view));
const isBefore = (r: Row, c: ViewContext) => !!c.from && typeof r.year === "number" && ymKey(r as { year: number; month: number }) < c.from;
const r2 = (n: number) => Math.round(n * 100) / 100;
export const lineKey = (r: Row) => `${ymKey(r as { year: number; month: number })}|${r.group}|${r.category}|${r.subCategory ?? ""}`;
/** Charges datées d'avant le premier mois commun, par ligne : ce qui est à la personne, et le total. */
export function datedBefore(days: Row[], owner: string, from: string | null | undefined): Map<string, { mine: number; all: number }> {
  const m = new Map<string, { mine: number; all: number }>();
  if (from) for (const d of days) { if (d.group === "revenus" || ymKey(d as { year: number; month: number }) >= from) continue; const k = lineKey(d), x = m.get(k) ?? { mine: 0, all: 0 }; x.all += d.amount; x.mine += d.amount * pastShare(d.pastOwnerId, null, owner); m.set(k, x); }
  return m;
}

/** Multiplie les champs présents et connus ; absent reste absent, inconnu (null) reste inconnu. */
function scale(row: Row, fields: string[], f: number): Row {
  if (f === 1) return row;
  const out = { ...row };
  for (const k of fields) if (typeof out[k] === "number") out[k] = out[k] * f;
  return out;
}
const each = (rows: unknown, fields: string[], f: number) => (Array.isArray(rows) ? rows.map((r) => scale(r, fields, f)) : rows);

const TX = ["quantity", "amount", "fees", "tob", "otherTaxes", "reyndersTax", "cgtWithheld"];
const CAT = ["defaultAmount", "monthlyBudget", "softLimit", "archivedBudget"];

function category(row: Row, c: ViewContext): Row | null {
  if (row.group !== "revenus") return scale(row, CAT, COMMON_SHARE);
  const f = shareOf(row.ownerId, c.owner); if (f === 0) return null;
  return { ...scale(row, CAT, f), name: shortRevenue(row.name, row.ownerId ? c.name : null) };
}
/** Montant d'une ligne de la saisie (jour, prévu) */
function flow(fields: string[]) {
  return (row: Row, c: ViewContext): Row | null => {
    if (row.group !== "revenus") { const f = isBefore(row, c) ? pastShare(row.pastOwnerId, null, c.owner) : COMMON_SHARE; return f === 0 ? null : scale(row, fields, f); }
    const owner = c.revenue.get(row.category) ?? null;
    const f = shareOf(owner, c.owner); if (f === 0) return null;
    return { ...scale(row, fields, f), category: shortRevenue(row.category, owner ? c.name : null) };
  };
}
const income = flow(["amount", "undated"]);
/** Total d'un mois : avant le premier mois commun, sa part du montant sans date + ses lignes datées. */
function monthLine(row: Row, c: ViewContext): Row | null {
  if (row.group === "revenus" || !isBefore(row, c)) return income(row, c);
  const dated = c.dated?.get(lineKey(row)) ?? { mine: 0, all: 0 }; const undated = row.undated ?? Math.max(0, row.amount - dated.all);
  const share = row.pastShare as Record<string, number> | null | undefined; const mine = share ? r2(undated * (share[c.owner] ?? 0)) : undated * COMMON_SHARE; const amount = share ? r2(mine + dated.mine) : mine + dated.mine;
  const other = amount === 0 && row.amount !== 0; if (other && !c.withCommon) return null;
  return { ...row, amount, undated: row.undated == null ? null : mine, ...(c.withCommon ? { common: row.amount * COMMON_SHARE, ...(other ? { other: true } : {}) } : {}) };
}
/** Charges fixes d'un mois d'avant : celles de la personne en entier, pas la moitié de toutes (`rows` : déjà vues par la personne). */
export function fixedCostsOf<T extends Row>(rows: T[], owner: string, from: string | null | undefined, ym: string): T[] {
  if (!from || ym >= from) return rows;
  return rows.flatMap((r) => { const f = pastShare(r.pastOwnerId, null, owner); return f === 0 ? [] : f === COMMON_SHARE ? [r] : [scaleFixed(r, f / COMMON_SHARE) as T]; });
}
const fixedCost = (row: Row): Row => scaleFixed(row, COMMON_SHARE);
function scaleFixed(row: Row, f: number): Row {
  const o = row.overrides as Record<string, { amount?: number }> | null | undefined;
  return { ...scale(row, ["amount"], f),
    ...(o ? { overrides: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v?.amount === "number" ? { ...v, amount: v.amount * f } : v])) } : {}) };
}
/** Solde d'un membre : ses comptes et la moitié des comptes communs, inconnu si le détail par compte manque. */
function cashOf(row: Row, c: ViewContext, past: boolean): { mine: Record<string, number>; total: number | null } {
  const ab = row.accountBalances as Record<string, number> | null | undefined;
  const ownerOf = (id: string): Owner => (id.startsWith("legacy:") ? id.slice(7) : (past ? c.pastAccounts?.get(id) : undefined) ?? c.accounts.get(id) ?? null);
  const mine: Record<string, number> = {}; let own = 0, sum = 0, all = 0;
  for (const [id, v] of Object.entries(ab ?? {})) {
    if (typeof v !== "number") continue; all += v;
    const owner = ownerOf(id); const f = shareOf(owner, c.owner); if (f === 0) continue;
    mine[id] = v * f; sum += v * f; if (owner) own++;
  }
  const hasOwn = Array.from(c.accounts.keys()).some((id) => ownerOf(id) === c.owner);
  // Total saisi sans détail (ou détail d'un autre montant) : la part de chacun n'est pas connue
  const detailed = ab != null && Object.keys(mine).length > 0 && (row.endBalance == null || Math.abs(row.endBalance - all) < 0.01);
  return detailed && (own > 0 || !hasOwn) ? { mine, total: r2(sum) } : { mine, total: null };
}
function balance(row: Row, c: ViewContext): Row {
  const ym = ymKey(row as { year: number; month: number }); const opening = c.from && !c.constantStock ? prevYm(c.from) : null; // fin du dernier mois d'avant = ouverture du premier mois commun
  const x = cashOf(row, c, opening != null && ym < opening);
  const out = { ...row, accountBalances: x.total == null ? null : x.mine, endBalance: x.total, startBalance: null };
  // Épargne de ce dernier mois : mesurée avec ses comptes d'avant (ownEnd), pas avec la mise en commun
  if (ym === opening) { const o = cashOf(row, c, true).total; if (o !== x.total) return { ...out, ownEnd: o }; }
  return out;
}
/** Débuts de mois : ceux de la personne avant le premier mois commun ; ensuite la moitié, sans revenus attendus par personne. */
function monthFlow(r: Row, c: ViewContext): Row {
  const none = { distribution: null, distributedAt: null, reflection: null }; const own = isBefore(r, c) ? (r.past as Record<string, Row> | null | undefined)?.[c.owner] ?? (r.past ? {} : null) : null;
  return own ? { ...r, fixedConfirmed: own.fixedConfirmed ?? null, savingsGoal: own.savingsGoal ?? null, expectedIncome: own.expectedIncome ?? null, startConfirmedAt: own.startConfirmedAt ?? null, ...none }
    : { ...scale(r, ["fixedConfirmed", "savingsGoal"], COMMON_SHARE), expectedIncome: null, ...none };
}
const dayOf = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
/** Part d'un bien ou d'un prêt : avant et après la mise en commun. */
function shares(row: Row, c: ViewContext, start: unknown, end: unknown): { now: number; past: number; day: string | null } {
  const now = shareOf(row.ownerId, c.owner); const day = c.from && !c.constantStock ? openingDay(c.from) : null; if (!day) return { now, past: now, day };
  const past = pastShare(row.pastOwnerId, row.ownerId, c.owner);
  if (start && dayOf(start) >= day) return { now, past: now, day }; // acheté ensuite
  if (end && dayOf(end) < day) return { now: past, past, day }; // vendu avant
  return { now, past, day };
}
/** La part détenue s'applique déjà à la valeur (lib/finance/assets) : c'est elle qui est divisée. */
function asset(row: Row, c: ViewContext): Row | null {
  if (!("ownerId" in row)) return row;
  const { now, past, day } = shares(row, c, row.startDate, row.closedAt); if (now === 0 && past === 0) return null;
  const pct = row.ownershipPct ?? 100; const out = { ...row, ownershipPct: pct * now, closedAmount: typeof row.closedAmount === "number" ? row.closedAmount * now : row.closedAmount };
  return now === past ? out : { ...out, sharedFrom: day, pastPct: pct * past };
}
function loan(row: Row, c: ViewContext): Row | null {
  if (!("ownerId" in row)) return row;
  const { now, past, day } = shares(row, c, row.startDate, null); const f = now || past; if (f === 0) return null;
  const out = { ...scale(row, ["amount", "monthlyPayment"], f), ...(f !== 1 ? { prepayments: each(row.prepayments, ["amount"], f) } : {}) };
  return now === past ? out : { ...out, sharedFrom: day, pastFactor: past / f, nowFactor: now / f };
}
function owned(fields: string[], nested?: (row: Row, f: number) => Row) {
  return (row: Row, c: ViewContext): Row | null => {
    if (!("ownerId" in row)) return row;
    const f = shareOf(row.ownerId, c.owner); if (f === 0) return null;
    const r = scale(row, fields, f); return nested && f !== 1 ? nested(r, f) : r;
  };
}
const CELL = ["refValue", "userValue", "baseRefAtOverride"];
const cells = (rows: any, f: number) => (Array.isArray(rows) ? rows.map((x: Row) => ({ ...scale(x, CELL, f), ...(Array.isArray(x.months) ? { months: x.months.map((m: number | null) => (m == null ? null : m * f)) } : {}) })) : rows);
const REV = "rev:cat:";
export function planLineOwner(l: { group: string; key: string; person?: string | null; label?: string }, c: Pick<ViewContext, "revenue">, members?: Set<string>): Owner {
  if (l.group !== "revenus") return null;
  if (l.key.startsWith(REV)) return c.revenue.get(l.key.slice(REV.length)) ?? null;
  return l.person && (!members || members.has(l.person)) && l.person.length > 1 ? l.person : null;
}
function planVersion(row: Row, c: ViewContext): Row {
  if (!Array.isArray(row.lines)) return row;
  const lines = row.lines.flatMap((l: Row) => {
    const owner = planLineOwner(l as any, c); const f = shareOf(owner, c.owner); if (f === 0) return [];
    const rename = owner && l.key.startsWith(REV);
    return [{ ...l, ...(rename ? { key: REV + shortRevenue(l.key.slice(REV.length), c.name), label: shortRevenue(l.label, c.name) } : {}), cells: cells(l.cells, f) }];
  });
  return { ...row, lines };
}
const EUR_DRIVERS = new Set(["bonus", "tax", "investment_income"]);
function targetOf(target: string | null | undefined, c: ViewContext): { target: string | null; f: number } {
  if (!target?.startsWith(REV)) return { target: target ?? null, f: COMMON_SHARE };
  const name = target.slice(REV.length), owner = c.revenue.get(name) ?? null;
  return { target: REV + shortRevenue(name, owner ? c.name : null), f: shareOf(owner, c.owner) };
}
function planDriver(row: Row, c: ViewContext): Row | null {
  const t = targetOf(row.target, c); if (t.f === 0) return null;
  return { ...(EUR_DRIVERS.has(row.type) ? scale(row, ["value"], t.f) : row), target: t.target };
}
function lifeEvent(row: Row, c: ViewContext): Row {
  if (!Array.isArray(row.effects)) return row;
  return { ...row, effects: row.effects.flatMap((e: Row) => {
    if (typeof e.line !== "string") return [scale(e, ["amountPerMonth"], COMMON_SHARE)];
    const t = targetOf(e.line, c); return t.f === 0 ? [] : [{ ...scale(e, ["amountPerMonth"], t.f), line: t.target }];
  }) };
}

const RULES: Record<string, (row: Row, c: ViewContext) => Row | null> = {
  Category: category, MonthEntry: monthLine, DayEntry: flow(["amount"]), PlannedItem: flow(["amount"]), FixedCost: fixedCost, MonthBalance: balance, MonthFlow: monthFlow,
  Transaction: owned(TX), Dividend: owned(["gross", "withholdingTax", "net"]),
  PrivateInvestment: asset, Debt: loan,
  BankAccount: owned(["balance", "monthlyBudget"]),
  Goal: owned(["targetAmount", "currentAmount", "monthlyPlanned"], (r, f) => ({ ...r, lines: each(r.lines, ["budget"], f), contributions: each(r.contributions, ["amount"], f) })),
  GoalContribution: (r, c) => { const f = shareOf(c.goals.get(r.goalId) ?? null, c.owner); return f === 0 ? null : scale(r, ["amount"], f); },
  PlanVersion: planVersion, PlanDriver: planDriver, LifeEvent: lifeEvent,
};
export const hasView = (model: string) => model in RULES;

/** Ligne vue par un membre ; null si elle est à l'autre. */
export function viewRow<T>(model: string, row: T, c: ViewContext): T | null {
  const rule = RULES[model] as (typeof RULES)[string] | undefined; return rule && row ? (rule(row as Row, c) as T | null) : row;
}
/** Résultat d'une lecture (ligne, liste ou rien) vu par un membre. */
export function viewResult(model: string, result: unknown, c: ViewContext): unknown {
  if (Array.isArray(result)) return result.map((r) => viewRow(model, r, c)).filter((r) => r != null);
  return result && typeof result === "object" ? viewRow(model, result, c) : result;
}
