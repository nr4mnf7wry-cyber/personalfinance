// Métriques patrimoniales — SOURCE UNIQUE (fonctions pures, testées).
// Toutes les pages (Vue d'ensemble, Patrimoine, Budget, Projeter, Saisie) passent par ici.
//
// Définitions :
//  • Capital investi  = coût d'acquisition de ce qui est encore détenu (prix moyen × quantité restante)
//  • Valeur de marché = quantité restante × dernier cours connu
//  • Patrimoine net   = liquidités + investissements (sur la base choisie) + non coté − dettes restantes
import { rateOf, Rates } from "./rates";
import { computeLoanState } from "./loan";

export type ValuationBasis = "cost" | "market";
export const VALUATION_LABEL: Record<ValuationBasis, string> = { cost: "au prix d'achat", market: "en valeur de marché" };

export type Tx = { date: string; ticker: string; type: string; quantity: number; amount: number; currency?: string | null; instrumentId?: string | null };
// key = instrumentId (ou ticker pour l'historique non relié)
export type Position = { key: string; ticker: string; currency: string; quantity: number; avgPrice: number; cost: number };

/** Positions détenues (optionnellement à une date : transactions strictement avant `cutoff`). */
export function holdings(transactions: Tx[], cutoff?: Date): Position[] {
  const by = new Map<string, { buyQty: number; buyAmount: number; sellQty: number; currency: string; ticker: string }>();
  for (const t of transactions) {
    if (cutoff && new Date(t.date) >= cutoff) continue;
    const key = t.instrumentId ?? t.ticker;
    const cur = by.get(key) ?? { buyQty: 0, buyAmount: 0, sellQty: 0, currency: (t.currency ?? "EUR").toUpperCase(), ticker: t.ticker };
    if (t.type === "vente") cur.sellQty += t.quantity;
    else { cur.buyQty += t.quantity; cur.buyAmount += t.amount; }
    by.set(key, cur);
  }
  const out: Position[] = [];
  by.forEach((v, key) => {
    const avgPrice = v.buyQty > 0 ? v.buyAmount / v.buyQty : 0;
    const quantity = Math.max(v.buyQty - v.sellQty, 0);
    // la base de coût ne devient jamais négative après une revente totale
    if (quantity > 1e-9) out.push({ key, ticker: v.ticker, currency: v.currency, quantity, avgPrice, cost: avgPrice * quantity });
  });
  return out.sort((a, b) => a.ticker.localeCompare(b.ticker));
}

/** Capital investi en EUR. Les positions dont la devise n'a pas de taux sont exclues et listées. */
export function investedCapital(positions: Position[], rates: Rates) {
  let total = 0;
  const excluded: string[] = [];
  for (const p of positions) {
    const r = rateOf(rates, p.currency);
    if (r === 0) { excluded.push(p.ticker); continue; }
    total += p.cost * r;
  }
  return { total, excluded };
}

/**
 * Valeur de marché en EUR. Une position sans cours est valorisée à son coût d'acquisition
 * et listée dans `unpriced` (pour avertissement) ; sans taux de change, elle est exclue.
 */
export function marketValue(positions: Position[], prices: Record<string, number | null | undefined>, rates: Rates) {
  let total = 0;
  const unpriced: string[] = [];
  const excluded: string[] = [];
  for (const p of positions) {
    const r = rateOf(rates, p.currency);
    if (r === 0) { excluded.push(p.ticker); continue; }
    const price = prices[p.ticker];
    if (typeof price === "number" && Number.isFinite(price) && price > 0) total += price * p.quantity * r;
    else { unpriced.push(p.ticker); total += p.cost * r; }
  }
  return { total, unpriced, excluded, complete: unpriced.length === 0 && excluded.length === 0 };
}

export type PrivateInv = { amountInvested: number; currency?: string | null; closedAt?: string | null; valuations?: { date: string; estimatedValue: number }[] };

/** Non coté : dernière valorisation connue (sinon montant investi), placements clôturés exclus. */
export function privateValue(list: PrivateInv[], rates: Rates) {
  return list.filter((i) => !i.closedAt).reduce((s, i) => {
    const last = [...(i.valuations ?? [])].sort((a, b) => a.date.localeCompare(b.date)).pop();
    return s + (last?.estimatedValue ?? i.amountInvested) * rateOf(rates, i.currency);
  }, 0);
}

export type DebtLike = { amount: number; interestRatePct: number; durationMonths: number; monthlyPayment: number; startDate: string; prepayments?: { amount: number }[] };

export function debtRemaining(debts: DebtLike[], asOf: Date = new Date()) {
  return debts.reduce((s, d) => {
    const prepaid = (d.prepayments ?? []).reduce((p, x) => p + x.amount, 0);
    return s + computeLoanState(d.amount, d.interestRatePct, d.durationMonths, d.monthlyPayment, new Date(d.startDate), prepaid, asOf).remainingBalance;
  }, 0);
}

export type BalanceLike = { year: number; month: number; endBalance: number | null };

/** Dernier solde de fin de mois connu, au plus tard au mois de `ref`. */
export function liquidBalanceAt(balances: BalanceLike[], ref: Date) {
  const ry = ref.getFullYear(), rm = ref.getMonth() + 1;
  const valid = balances
    .filter((b) => b.endBalance != null && (b.year < ry || (b.year === ry && b.month <= rm)))
    .sort((a, b) => a.year - b.year || a.month - b.month);
  const last = valid[valid.length - 1];
  return last ? { amount: last.endBalance as number, year: last.year, month: last.month } : null;
}

export function netWorth(parts: { liquid: number; listed: number; unlisted: number; debts: number }) {
  return parts.liquid + parts.listed + parts.unlisted - parts.debts;
}
