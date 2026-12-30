// Compte à deux : ce qu'un membre voit quand il regarde ses chiffres séparément (pur, testé : tests/couple.test.ts).
// UNE règle pour toutes les données : ce qui est à lui compte en entier, ce qui est au couple pour moitié, ce qui est à
// l'autre pas du tout. Les charges sont communes (moitié) ; les revenus suivent le propriétaire de leur catégorie.
// Même fonction pour l'affichage (lib/prisma.ts, lecture) et pour la séparation (lib/couple/dataset.ts) : après une
// séparation, chacun retrouve exactement les chiffres de sa vue.
import { shortRevenue, type Owner } from "@/lib/couple/names";

export const COMMON_SHARE = 0.5;
export type ViewContext = {
  owner: string; name: string;
  /** catégorie de revenu → propriétaire */
  revenue: Map<string, Owner>;
  /** compte bancaire → propriétaire */
  accounts: Map<string, Owner>;
  /** objectif → propriétaire */
  goals: Map<string, Owner>;
};
type Row = Record<string, any>;

export const shareOf = (owner: Owner | undefined, view: string) => (owner == null ? COMMON_SHARE : owner === view ? 1 : 0);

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
/** Montant d'une ligne de la saisie (mois, jour, prévu) */
function flow(fields: string[]) {
  return (row: Row, c: ViewContext): Row | null => {
    if (row.group !== "revenus") return scale(row, fields, COMMON_SHARE);
    const owner = c.revenue.get(row.category) ?? null;
    const f = shareOf(owner, c.owner); if (f === 0) return null;
    return { ...scale(row, fields, f), category: shortRevenue(row.category, owner ? c.name : null) };
  };
}
function fixedCost(row: Row): Row {
  const o = row.overrides as Record<string, { amount?: number }> | null | undefined;
  return { ...scale(row, ["amount"], COMMON_SHARE),
    ...(o ? { overrides: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v?.amount === "number" ? { ...v, amount: v.amount * COMMON_SHARE } : v])) } : {}) };
}
/** Solde d'un membre : ses comptes et la moitié des comptes communs, inconnu si le détail par compte manque. */
function balance(row: Row, c: ViewContext): Row {
  const ab = row.accountBalances as Record<string, number> | null | undefined;
  const mine: Record<string, number> = {}; let own = 0, sum = 0, all = 0;
  for (const [id, v] of Object.entries(ab ?? {})) {
    if (typeof v !== "number") continue; all += v;
    const owner = id.startsWith("legacy:") ? id.slice(7) : c.accounts.get(id) ?? null; const f = shareOf(owner, c.owner); if (f === 0) continue;
    mine[id] = v * f; sum += v * f; if (owner) own++;
  }
  const hasOwn = Array.from(c.accounts.values()).some((o) => o === c.owner);
  // Total saisi sans détail (ou détail d'un autre montant) : la part de chacun n'est pas connue
  const detailed = ab != null && Object.keys(mine).length > 0 && (row.endBalance == null || Math.abs(row.endBalance - all) < 0.01);
  const known = detailed && (own > 0 || !hasOwn);
  return { ...row, accountBalances: known ? mine : null, endBalance: known ? Math.round(sum * 100) / 100 : null, startBalance: null };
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
  Category: category, MonthEntry: flow(["amount", "undated"]), DayEntry: flow(["amount"]), PlannedItem: flow(["amount"]), FixedCost: fixedCost, MonthBalance: balance,
  // Revenus attendus, répartition et bilan du mois : saisis pour le couple, sans part connue par personne
  MonthFlow: (r) => ({ ...scale(r, ["fixedConfirmed", "savingsGoal"], COMMON_SHARE), expectedIncome: null, distribution: null, distributedAt: null, reflection: null }),
  Transaction: owned(TX), Dividend: owned(["gross", "withholdingTax", "net"]),
  // La part détenue s'applique déjà à la valeur (lib/finance/assets) : c'est elle qui est divisée
  PrivateInvestment: owned(["ownershipPct", "closedAmount"]),
  Debt: owned(["amount", "monthlyPayment"], (r, f) => ({ ...r, prepayments: each(r.prepayments, ["amount"], f) })),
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
