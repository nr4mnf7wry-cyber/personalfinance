// Métriques patrimoniales — SOURCE UNIQUE (fonctions pures, testées).
// Toutes les pages (Vue d'ensemble, Patrimoine, Budget, Projeter, Saisie) passent par ici.
//
// Définitions :
//  • Capital investi  = valeur d'acquisition de ce qui est encore détenu, lot par lot (FIFO) :
//                       capital propre (prix payé + frais) + apport employeur + revenus réinvestis (lib/lots)
//  • Valeur de marché = quantité restante × dernier cours connu
//  • Patrimoine net   = actifs (liquidités + investissements + actifs saisis à la main) − dettes restantes
import { dayText } from "@/lib/couple/period";
import { assetValueAt, ownedAt } from "@/lib/finance/assets";
import { loanStateAt } from "@/lib/finance/loan";
import { buildLots, heldLots, type LotTx } from "@/lib/finance/lots";
import { rateOf, Rates } from "@/lib/fx/rates";

export type ValuationBasis = "cost" | "market";
export type Tx = LotTx;
// key = instrumentId (ou ticker pour l'historique non relié)
// cost = valeur d'acquisition (capital propre + apport employeur + revenus réinvestis) des lots détenus.
export type Position = {
  key: string; ticker: string; currency: string; quantity: number; avgPrice: number; cost: number;
  own?: number; employer?: number; reinvested?: number;
  /** false si un lot reçu de l'employeur n'a pas de valeur à l'acquisition (apport inconnu, exclu de `cost`) */
  acquisitionComplete?: boolean;
};

/**
 * Positions détenues (optionnellement à une date : opérations strictement avant `cutoff`).
 * Construites lot par lot (lib/lots) : les lots non encore acquis ou perdus sont exclus.
 */
export function holdings(transactions: Tx[], cutoff?: Date, methods?: Record<string, string | undefined>): Position[] {
  const { lots } = buildLots(transactions, { before: cutoff, methods });
  const by = new Map<string, Position>();
  for (const l of heldLots(lots)) {
    const share = l.remaining / l.quantity;
    const p = by.get(l.key) ?? { key: l.key, ticker: l.ticker, currency: l.currency, quantity: 0, avgPrice: 0, cost: 0, own: 0, employer: 0, reinvested: 0, acquisitionComplete: true };
    p.quantity += l.remaining;
    p.own = (p.own ?? 0) + l.own * share;
    p.reinvested = (p.reinvested ?? 0) + l.reinvested * share;
    if (l.employer == null) p.acquisitionComplete = false; else p.employer = (p.employer ?? 0) + l.employer * share;
    by.set(l.key, p);
  }
  const out: Position[] = [];
  by.forEach((p) => {
    if (p.quantity <= 1e-9) return;
    p.cost = (p.own ?? 0) + (p.employer ?? 0) + (p.reinvested ?? 0);
    p.avgPrice = p.cost / p.quantity;
    out.push(p);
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

export type PrivateInv = { name?: string | null; amountInvested: number; currency?: string | null; startDate?: string | null; closedAt?: string | null; valuations?: { date: string; estimatedValue: number }[];
  kind?: string | null; evolutionPct?: number | null; ownershipPct?: number | null;
  /** vue d'un prénom d'un compte à deux : part détenue avant la mise en commun, et premier jour (AAAA-MM-JJ) de la part actuelle */
  pastPct?: number | null; sharedFrom?: string | null };

/** Actifs saisis à la main (immobilier, véhicule, prêt accordé…) aujourd'hui, actifs clôturés exclus.
 *  Devise sans taux de change : actif exclu du total et listé dans `excluded` (jamais compté pour 0 en silence). */
export function privateValue(list: PrivateInv[], rates: Rates, now: Date = new Date()) {
  return sumPrivate(list.filter((i) => !i.closedAt), rates, now);
}

export type DebtLike = { amount: number; interestRatePct: number; durationMonths: number; monthlyPayment: number; startDate: string; prepayments?: { amount: number; date?: string | null }[];
  /** vue d'un prénom d'un compte à deux : multiplicateurs avant et après la mise en commun (sharedFrom, AAAA-MM-JJ) */
  sharedFrom?: string | null; pastFactor?: number; nowFactor?: number };

/** Actifs saisis à la main à une date : ceux détenus à cette date, valeur de lib/finance/assets.assetValueAt. */
export function privateValueAt(list: PrivateInv[], rates: Rates, at: Date) {
  return sumPrivate(list.filter((i) => ownedAt(i, at)), rates, at);
}

function sumPrivate(list: PrivateInv[], rates: Rates, at: Date) {
  let total = 0;
  const excluded: string[] = [];
  for (const i of list) {
    const r = rateOf(rates, i.currency);
    if (r === 0) { excluded.push(i.name ?? i.currency ?? "?"); continue; }
    total += assetValueAt(i, at) * r;
  }
  return { total, excluded };
}

/** Solde de fin de mois EXACT du mois demandé (pas de repli sur un mois antérieur). */
export function liquidBalanceOfMonth(balances: BalanceLike[], year: number, month: number): number | null {
  const b = balances.find((x) => x.year === year && x.month === month && x.endBalance != null);
  return b ? (b.endBalance as number) : null;
}

/** Capital restant dû à `asOf` : prêts déjà commencés à cette date ; remboursements anticipés datés au plus tard à `asOf` déduits. */
export function debtRemaining(debts: DebtLike[], asOf: Date = new Date()) {
  return debts.reduce((s, d) => s + (startedBy(d, asOf) ? loanStateAt(d, asOf).remainingBalance * debtShare(d, asOf) : 0), 0);
}
const debtShare = (d: DebtLike, at: Date) => (d.sharedFrom ? (dayText(at) < d.sharedFrom ? d.pastFactor ?? 1 : d.nowFactor ?? 1) : 1);
/** Solde de fin de mois à comparer au début du même mois : le mois de la mise en commun se mesure avec les comptes d'avant. */
export const flowEnd = (b: { endBalance: number | null; ownEnd?: number | null } | null | undefined): number | null => (!b ? null : b.ownEnd !== undefined ? b.ownEnd : b.endBalance);
/** Prêt commencé au plus tard ce jour-là (un prêt futur n'est pas encore dû). */
export const startedBy = (d: Pick<DebtLike, "startDate">, at: Date) => String(d.startDate).slice(0, 10) <= dayText(at);

export type BalanceLike = { year: number; month: number; endBalance: number | null; ownEnd?: number | null };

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
