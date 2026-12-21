// Calculs du suivi budgétaire et de la détection de charges récurrentes.
// Fonctions pures (aucun accès réseau/DB) pour pouvoir les vérifier facilement.
import { Entry } from "@/lib/finance/aggregate";

export type BudgetCategory = {
  id: string;
  name: string;
  group: string;
  monthlyBudget?: number | null;
  expiresAt?: string | null;
};

export type BudgetStatus = "none" | "ok" | "warn" | "over";

export type BudgetRow = {
  id: string;
  name: string;
  group: "fixes" | "variables";
  budget: number | null;
  actual: number;
  diff: number | null; // budget - réel (positif = il reste, négatif = dépassement)
  pct: number | null;  // réel / budget en %
  status: BudgetStatus;
};

const idx = (y: number, m: number) => y * 12 + (m - 1);

export function budgetStatus(actual: number, budget: number | null): BudgetStatus {
  if (budget == null || budget <= 0) return "none";
  const p = actual / budget;
  if (p > 1.0000001) return "over";
  if (p >= 0.9) return "warn";
  return "ok";
}

function sumFor(entries: Entry[], group: string, name: string, year: number, month: number) {
  let s = 0;
  for (const e of entries) {
    if (e.year === year && e.month === month && e.group === group && e.category === name) s += e.amount;
  }
  return s;
}

export function computeBudgetRows(entries: Entry[], categories: BudgetCategory[], year: number, month: number): BudgetRow[] {
  const rows: BudgetRow[] = [];
  for (const c of categories) {
    if (c.group !== "fixes" && c.group !== "variables") continue;
    const actual = sumFor(entries, c.group, c.name, year, month);
    const expired = c.expiresAt ? new Date(c.expiresAt) < new Date(year, month - 1, 1) : false;
    const budget = c.monthlyBudget ?? null;
    // on masque les catégories expirées sans dépense ni budget pour ce mois
    if (expired && actual === 0) continue;
    rows.push({
      id: c.id, name: c.name, group: c.group as "fixes" | "variables",
      budget, actual,
      diff: budget != null ? budget - actual : null,
      pct: budget != null && budget > 0 ? (actual / budget) * 100 : null,
      status: budgetStatus(actual, budget),
    });
  }
  return rows.sort((a, b) => a.group.localeCompare(b.group) || b.actual - a.actual || a.name.localeCompare(b.name));
}

export function budgetTotals(rows: BudgetRow[]) {
  // Totaux comparables : on ne compare le réel qu'aux catégories qui ont un budget,
  // sinon "reste à dépenser" serait faussé par des dépenses non budgétées.
  const budgeted = rows.filter((r) => r.budget != null);
  const totalBudget = budgeted.reduce((s, r) => s + (r.budget ?? 0), 0);
  const actualBudgeted = budgeted.reduce((s, r) => s + r.actual, 0);
  const actualUnbudgeted = rows.filter((r) => r.budget == null).reduce((s, r) => s + r.actual, 0);
  return {
    totalBudget,
    actualBudgeted,
    actualUnbudgeted,
    actualTotal: actualBudgeted + actualUnbudgeted,
    remaining: totalBudget - actualBudgeted,
    overCount: budgeted.filter((r) => r.status === "over").length,
  };
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Budget suggéré = médiane des montants non nuls des N mois PRÉCÉDENT le mois visé.
export function suggestBudget(entries: Entry[], cat: BudgetCategory, year: number, month: number, n = 3): number | null {
  const target = idx(year, month);
  const vals: number[] = [];
  for (let k = 1; k <= n; k++) {
    const i = target - k;
    const y = Math.floor(i / 12), m = (i % 12) + 1;
    const v = sumFor(entries, cat.group, cat.name, y, m);
    if (v > 0) vals.push(v);
  }
  return vals.length >= 2 ? Math.round(median(vals)) : null;
}

export type RecurringItem = {
  name: string;
  group: string;
  presence: boolean[];        // 12 mois de la fenêtre, du plus ancien au plus récent
  lastIndex: { year: number; month: number };   // dernier mois avec ce montant
  previousAmount: number | null;                // montant du mois précédant le dernier (null si absent)
  nextExpected: { year: number; month: number }; // mois suivant le dernier vu (rythme mensuel)
  typical: number;     // médiane
  lastAmount: number;
  monthsSeen: number;
  span: number;        // mois couverts par la fenêtre analysée
  variation: number;   // écart-type / moyenne
  changePct: number;   // dernier montant vs médiane, en %
  annual: number;      // médiane × 12
};

// Détecte les dépenses qui reviennent chaque mois à un montant stable.
// NB : l'app n'a pas de transactions bancaires, la détection se fait donc sur les
// lignes mensuelles de la saisie (catégorie × mois).
export function detectRecurring(entries: Entry[], asOfYear: number, asOfMonth: number, windowMonths = 12): RecurringItem[] {
  const end = idx(asOfYear, asOfMonth);
  const start = end - windowMonths + 1;
  const byCat = new Map<string, Map<number, number>>();
  for (const e of entries) {
    if (e.group !== "fixes" && e.group !== "variables") continue;
    const i = idx(e.year, e.month);
    if (i < start || i > end || e.amount <= 0) continue;
    const key = `${e.group}::${e.category}`;
    const m = byCat.get(key) ?? new Map<number, number>();
    m.set(i, (m.get(i) ?? 0) + e.amount);
    byCat.set(key, m);
  }
  const out: RecurringItem[] = [];
  byCat.forEach((months, key) => {
    const idxs = Array.from(months.keys()).sort((a, b) => a - b);
    if (idxs.length < 3) return;
    const first = idxs[0], last = idxs[idxs.length - 1];
    if (end - last > 2) return; // plus de trace récente -> plus récurrente
    const span = end - first + 1;
    if (idxs.length / span < 0.7) return; // trop de trous
    const vals = idxs.map((i) => months.get(i)!);
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length);
    const variation = mean > 0 ? sd / mean : 0;
    const isFixed = key.startsWith("fixes::");
    // fixes : 3 mois et ≤ 15 % d'écart ; variables : bien plus strict (6 mois, ≤ 8 %),
    // sinon des courses ou sorties "à peu près stables" seraient prises pour des abonnements
    if (!isFixed && idxs.length < 6) return;
    if (variation > (isFixed ? 0.15 : 0.08)) return;
    const med = median(vals);
    const lastAmount = months.get(last)!;
    const [group, name] = key.split("::");
    const ym = (i: number) => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });
    out.push({
      name, group,
      presence: Array.from({ length: windowMonths }, (_, k) => months.has(start + k)),
      lastIndex: ym(last), previousAmount: months.get(last - 1) ?? null, nextExpected: ym(last + 1),
      typical: med, lastAmount, monthsSeen: idxs.length, span, variation,
      changePct: med > 0 ? ((lastAmount - med) / med) * 100 : 0,
      annual: med * 12,
    });
  });
  return out.sort((a, b) => b.annual - a.annual);
}
