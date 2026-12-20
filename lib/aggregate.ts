import { rateOf } from "./rates";
import { Group } from "./categories";
import { asAcq, EMPLOYER_ACQ, lotParts, type LotTx } from "./lots";

export type Entry = {
  year: number;
  month: number;
  group: Group;
  category: string;
  amount: number;
  tags?: string[];
};

export type MonthTotals = {
  year: number;
  month: number;
  revenus: number;
  fixes: number;
  variables: number;
  // Épargne — DÉFINITION UNIQUE : (solde fin − solde début) + montant net investi.
  // null quand les soldes du mois ne sont pas connus : jamais de valeur de remplacement.
  epargne: number | null;
  netInvested: number;  // part de l'épargne qui est partie en bourse ce mois-ci (achats - ventes)
  depenses: number; // fixes + variables
  net: number; // revenus - depenses (avant épargne investie)
  savingsRate: number | null; // epargne / revenus, en % (null si épargne inconnue)
  hasBalances: boolean; // soldes de début et de fin connus pour ce mois
  // Actions reçues de l'employeur ce mois-ci (valeur à l'acquisition) — JAMAIS comptées dans l'épargne
  employerEquity: number;
  employerEquityIncomplete: boolean; // un lot reçu n'a pas de valeur à l'acquisition
};

export type Balance = { year: number; month: number; startBalance: number | null; endBalance: number | null };
export type InvestmentTx = Omit<LotTx, "ticker" | "quantity"> & { currency: string; ticker?: string; quantity?: number };

export function monthKey(year: number, month: number) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

// Épargne d'un mois = ce qu'il reste en plus sur le compte (solde fin − solde début)
// + ce qui a été investi ce mois-là (achats − ventes). L'argent investi n'est pas
// dépensé : il change seulement de forme.
// Le solde de début manquant est repris du solde de fin du mois précédent.
// Sans soldes, l'épargne est INCONNUE (null) : elle est exclue des moyennes et des
// taux, et signalée comme telle — l'ancienne estimation par catégories « épargne »
// n'est plus utilisée, pour qu'une seule définition existe dans toute l'application.
export function computeMonthTotals(
  entries: Entry[],
  balances: Balance[] = [],
  transactions: InvestmentTx[] = [],
  rates: Record<string, number> = { EUR: 1 }
): MonthTotals[] {
  const groups = new Map<string, MonthTotals>();

  for (const e of entries) {
    const key = monthKey(e.year, e.month);
    if (!groups.has(key)) {
      groups.set(key, {
        year: e.year, month: e.month,
        revenus: 0, fixes: 0, variables: 0, epargne: null, netInvested: 0,
        depenses: 0, net: 0, savingsRate: null, hasBalances: false,
        employerEquity: 0, employerEquityIncomplete: false,
      });
    }
    const t = groups.get(key)!;
    if (e.group === "epargne") continue; // catégories « épargne » historiques : plus utilisées pour l'épargne
    t[e.group] += e.amount;
  }

  const balanceMap = new Map(balances.map((b) => [monthKey(b.year, b.month), b]));

  // Montant net investi (achats - ventes) par mois, converti en EUR
  // Seul l'argent propre compte : achats (y compris via le plan) − ventes. Les actions reçues de
  // l'employeur (prix payé 0) et les dividendes réinvestis ne passent pas par votre compte.
  const investedByMonth = new Map<string, number>();
  const employerByMonth = new Map<string, { value: number; incomplete: boolean }>();
  const nowMs = Date.now();
  for (const tx of transactions) {
    if (Date.parse(tx.date) > nowMs || tx.lotStatus === "forfeited") continue; // lots non encore acquis ou perdus
    const d = new Date(tx.date);
    const key = monthKey(d.getFullYear(), d.getMonth() + 1);
    const acq = asAcq(tx.acquisitionType);
    if (tx.type !== "vente" && EMPLOYER_ACQ.has(acq)) {
      const e = lotParts({ ...tx, ticker: tx.ticker ?? "", quantity: tx.quantity ?? 0 }).employer;
      const cur = employerByMonth.get(key) ?? { value: 0, incomplete: false };
      if (e == null) cur.incomplete = true; else cur.value += e * rateOf(rates, tx.currency);
      employerByMonth.set(key, cur);
    }
    if (tx.type !== "vente" && acq === "dividend_reinvest") continue;
    const signed = tx.type === "vente" ? -tx.amount : tx.amount;
    investedByMonth.set(key, (investedByMonth.get(key) ?? 0) + signed * rateOf(rates, tx.currency));
  }
  // S'assurer qu'un mois avec seulement des transactions (mais aucune ligne de saisie)
  // existe bien dans le résultat, sinon son épargne investie serait invisible
  for (const key of investedByMonth.keys()) {
    if (!groups.has(key)) {
      const [y, m] = key.split("-").map(Number);
      groups.set(key, { year: y, month: m, revenus: 0, fixes: 0, variables: 0, epargne: null, netInvested: 0, depenses: 0, net: 0, savingsRate: null, hasBalances: false, employerEquity: 0, employerEquityIncomplete: false });
    }
  }

  const result = Array.from(groups.values()).map((t) => {
    t.depenses = t.fixes + t.variables;
    t.net = t.revenus - t.depenses;
    t.netInvested = investedByMonth.get(monthKey(t.year, t.month)) ?? 0;
    const emp = employerByMonth.get(monthKey(t.year, t.month));
    t.employerEquity = emp?.value ?? 0;
    t.employerEquityIncomplete = emp?.incomplete ?? false;

    const b = balanceMap.get(monthKey(t.year, t.month));
    const prev = balanceMap.get(monthKey(t.month === 1 ? t.year - 1 : t.year, t.month === 1 ? 12 : t.month - 1));
    const start = b?.startBalance ?? prev?.endBalance ?? null;
    const end = b?.endBalance ?? null;
    t.hasBalances = start != null && end != null;
    t.epargne = t.hasBalances ? (end! - start!) + t.netInvested : null;
    t.savingsRate = t.epargne != null && t.revenus > 0 ? (t.epargne / t.revenus) * 100 : null;
    return t;
  });

  return result.sort((a, b) => a.year - b.year || a.month - b.month);
}

// Solde net cumulé mois par mois (proxy de "patrimoine dans le temps")
export function computeRunningBalance(monthTotals: MonthTotals[]) {
  let running = 0;
  return monthTotals.map((t) => {
    running += t.net;
    return { ...t, runningBalance: running };
  });
}

export function movingAverage(values: number[], window: number) {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - window + 1), i + 1);
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });
}

export function topExpenses(entries: Entry[], year: number, month: number, n = 5) {
  return entries
    .filter((e) => e.year === year && e.month === month && (e.group === "fixes" || e.group === "variables"))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, n);
}

export function expensesByCategory(entries: Entry[], year: number, month: number) {
  // une ligne par catégorie (plusieurs saisies d'une même catégorie sont additionnées)
  const by = new Map<string, Entry>();
  for (const e of entries) {
    if (e.year !== year || e.month !== month || (e.group !== "fixes" && e.group !== "variables")) continue;
    const k = `${e.group}:${e.category}`;
    const cur = by.get(k);
    by.set(k, cur ? { ...cur, amount: cur.amount + e.amount } : { ...e });
  }
  return Array.from(by.values());
}

/**
 * Répartition des dépenses d'un mois : une ligne par catégorie, triée du plus grand au plus petit,
 * avec la moyenne des 3 mois précédents (mois saisis uniquement ; null si aucun).
 * Les catégories connues sans dépense ce mois apparaissent à 0 (masquées par défaut à l'écran).
 */
export function spendingBreakdown(entries: Entry[], categoryNames: { name: string; group: string }[], year: number, month: number) {
  const isExp = (g: string) => g === "fixes" || g === "variables";
  const prev = [1, 2, 3].map((k) => { const d = new Date(year, month - 1 - k, 1); return { y: d.getFullYear(), m: d.getMonth() + 1 }; });
  const monthsWithData = prev.filter((p) => entries.some((e) => e.year === p.y && e.month === p.m && isExp(e.group)));
  const names = new Map<string, string>();
  for (const c of categoryNames) if (isExp(c.group)) names.set(c.name, c.group);
  for (const e of entries) if (isExp(e.group) && ((e.year === year && e.month === month) || monthsWithData.some((p) => p.y === e.year && p.m === e.month))) names.set(e.category, e.group);
  const total = entries.filter((e) => e.year === year && e.month === month && isExp(e.group)).reduce((a, e) => a + e.amount, 0);
  return Array.from(names.entries()).map(([category, group]) => {
    const amount = entries.filter((e) => e.year === year && e.month === month && e.category === category && isExp(e.group)).reduce((a, e) => a + e.amount, 0);
    const avg3 = monthsWithData.length
      ? monthsWithData.reduce((a, p) => a + entries.filter((e) => e.year === p.y && e.month === p.m && e.category === category && isExp(e.group)).reduce((x, e) => x + e.amount, 0), 0) / monthsWithData.length
      : null;
    return { category, group, amount, pct: total > 0 ? (amount / total) * 100 : 0, avg3 };
  }).sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category, "fr"));
}

export function yearTotals(monthTotals: MonthTotals[], year: number) {
  const months = monthTotals.filter((t) => t.year === year);
  return {
    year,
    revenus: sum(months.map((m) => m.revenus)),
    depenses: sum(months.map((m) => m.depenses)),
    ...savingsSummary(months),
    epargne: savingsSummary(months).totalSavings,
  };
}

export function sum(arr: number[]) {
  return arr.reduce((a, b) => a + b, 0);
}

// Exclut tout mois futur (au-delà du mois calendaire réel) — utilisé par toutes
// les pages dashboard pour ne jamais afficher de données "prédites" comme réelles
export function capToCurrentMonth(entries: Entry[]): Entry[] {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  return entries.filter((e) => e.year < y || (e.year === y && e.month <= m));
}

// Compare un mois à celui juste avant (et non l'année précédente), catégorie par
// catégorie — utile pour repérer les postes qui ont le plus bougé d'un mois à l'autre
export function momByCategory(entries: Entry[], year: number, month: number) {
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;

  const current = entries.filter((e) => e.year === year && e.month === month && (e.group === "fixes" || e.group === "variables"));
  const previous = entries.filter((e) => e.year === prevYear && e.month === prevMonth && (e.group === "fixes" || e.group === "variables"));

  const categories = Array.from(new Set([...current, ...previous].map((e) => e.category)));

  return categories
    .map((category) => {
      const cur = current.find((e) => e.category === category)?.amount ?? 0;
      const prev = previous.find((e) => e.category === category)?.amount ?? 0;
      return { category, current: cur, previous: prev, delta: cur - prev };
    })
    .filter((r) => r.current !== 0 || r.previous !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

// Compare un mois donné au même mois de l'année précédente, par catégorie
export function yoyByCategory(entries: Entry[], year: number, month: number) {
  // dépenses uniquement ; plusieurs saisies d'une même catégorie sont additionnées
  const isExp = (e: Entry) => e.group === "fixes" || e.group === "variables";
  const current = entries.filter((e) => e.year === year && e.month === month && isExp(e));
  const previous = entries.filter((e) => e.year === year - 1 && e.month === month && isExp(e));

  const categories = Array.from(new Set([...current, ...previous].map((e) => e.category)));
  const total = (list: Entry[], c: string) => list.filter((e) => e.category === c).reduce((a, e) => a + e.amount, 0);

  return categories
    .map((category) => {
      const cur = total(current, category);
      const prev = total(previous, category);
      const deltaPct = prev !== 0 ? ((cur - prev) / prev) * 100 : cur !== 0 ? 100 : 0;
      return { category, current: cur, previous: prev, deltaPct };
    })
    .filter((r) => r.current !== 0 || r.previous !== 0)
    .sort((a, b) => Math.max(b.current, b.previous) - Math.max(a.current, a.previous));
}

export function ytdCumulative(monthTotals: MonthTotals[], year: number, field: "net" | "epargne" = "net") {
  const months = monthTotals.filter((t) => t.year === year).sort((a, b) => a.month - b.month);
  let running = 0;
  // un mois d'épargne inconnue donne un trou dans la courbe (null), pas un zéro
  return months.map((m) => {
    const v = m[field];
    if (v == null) return { month: m.month, cumulative: null as number | null };
    running += v;
    return { month: m.month, cumulative: running as number | null };
  });
}

// Synthèse d'épargne sur un ensemble de mois — seule méthode utilisée pour les
// moyennes, taux et comparaisons : uniquement les mois dont l'épargne est connue,
// numérateur ET dénominateur (revenus) sur les mêmes mois.
export function savingsSummary(months: MonthTotals[]) {
  const known = months.filter((m) => m.epargne != null);
  const totalSavings = sum(known.map((m) => m.epargne as number));
  const incomeCovered = sum(known.map((m) => m.revenus));
  return {
    totalSavings,
    incomeCovered,
    savingsRate: incomeCovered > 0 ? (totalSavings / incomeCovered) * 100 : null,
    avgMonthlySavings: known.length > 0 ? totalSavings / known.length : null,
    monthsWithSavings: known.length,
    missingMonths: months.filter((m) => m.epargne == null).map((m) => ({ year: m.year, month: m.month })),
  };
}
