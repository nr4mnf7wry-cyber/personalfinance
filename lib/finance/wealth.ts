// Patrimoine net à une date — SOURCE UNIQUE pour le chiffre principal (Vue d'ensemble, Patrimoine), sa variation,
// l'évolution mensuelle et le foyer. Règle : UNE date de valeur pour toutes les composantes (liquidités, placements,
// non coté, dettes). Le chiffre principal est daté du dernier solde de fin de mois connu (jamais un mélange entre un
// solde de fin de mois et des positions ou des dettes « à aujourd'hui », qui compterait deux fois l'argent investi
// depuis). Montants en devise convertis au taux du jour — une approximation : pas de taux de change historique.
import { concentrationPct, employerEquitySummary } from "@/lib/finance/employerEquity";
import { lotMethods } from "@/lib/finance/lots";
import {
  debtRemaining, holdings, investedCapital, liquidBalanceAt, liquidBalanceOfMonth, netWorth, privateValueAt,
  type BalanceLike, type DebtLike, type PrivateInv, type Tx, type ValuationBasis,
} from "@/lib/finance/metrics";
import { portfolioAt, type InstrumentLike, type PricePoint } from "@/lib/finance/valuation";
import type { Rates } from "@/lib/fx/rates";

export type WealthData = {
  balances: BalanceLike[]; transactions: Tx[]; instruments: (InstrumentLike & { isEmployer?: boolean })[];
  histories: Record<string, PricePoint[]>; rates: Rates; privateInvestments: PrivateInv[]; debts: DebtLike[];
};

export type WealthAt = {
  asOf: Date;                 // date de valeur unique de toutes les composantes
  liquid: number | null;      // null = solde non saisi (compté 0 dans les totaux, signalé par l'interface)
  portfolio: ReturnType<typeof portfolioAt>;
  listedCost: number; costExcluded: string[];
  listedMarket: number;       // base « marché » : positions sans prix comptées à leur coût (signalées)
  unlisted: number; unlistedExcluded: string[];
  debts: number;
  netWorthCost: number; netWorthMarket: number;
};

/** Fin de journée locale du dernier jour d'un mois (même convention que l'historique). */
export const monthEnd = (year: number, month: number) => new Date(year, month, 0, 23, 59, 59);

/** Toutes les composantes du patrimoine valorisées à `asOf`, avec le solde de liquidités donné. */
export function wealthAt(d: WealthData, asOf: Date, liquid: number | null): WealthAt {
  const portfolio = portfolioAt(d.transactions, d.instruments, d.histories, d.rates, asOf);
  const cost = investedCapital(holdings(d.transactions, asOf, lotMethods(d.instruments)), d.rates);
  const priv = privateValueAt(d.privateInvestments, d.rates, asOf);
  const debts = debtRemaining(d.debts, asOf);
  const listedMarket = portfolio.marketValue + portfolio.costOfUnvalued;
  const base = { liquid: liquid ?? 0, unlisted: priv.total, debts };
  return {
    asOf, liquid, portfolio, listedCost: cost.total, costExcluded: cost.excluded, listedMarket,
    unlisted: priv.total, unlistedExcluded: priv.excluded, debts,
    netWorthCost: netWorth({ ...base, listed: cost.total }), netWorthMarket: netWorth({ ...base, listed: listedMarket }),
  };
}

export type HeadlineWealth = WealthAt & {
  liquidAsOf: { year: number; month: number } | null;
  employerVested: number | null;  // actions de l'employeur acquises, à la même date (concentration)
  unvested: number;               // lots non acquis à la même date (valeur indicative, option d'affichage)
};

/**
 * Chiffre principal : dernier solde de fin de mois connu au plus tard au mois de `ref`, et toutes les autres
 * composantes à la fin de ce même mois. Sans aucun solde : composantes à `now`, liquidités null (à signaler).
 */
export function headlineWealth(d: WealthData, ref: Date, now: Date = new Date()): HeadlineWealth {
  const liq = liquidBalanceAt(d.balances, ref);
  const asOf = liq ? valueDate(liq.year, liq.month, now) : now;
  const w = wealthAt(d, asOf, liq?.amount ?? null);
  const emp = employerEquitySummary({ transactions: d.transactions, instruments: d.instruments, histories: d.histories, rates: d.rates, at: asOf });
  return { ...w, liquidAsOf: liq ? { year: liq.year, month: liq.month } : null, employerVested: emp.vestedValue, unvested: emp.unvestedValue };
}

/** Date de valeur d'un solde de fin de mois : la fin du mois, ou aujourd'hui pour le mois en cours (solde saisi avant
 *  la fin du mois : placements et dettes valorisés au jour, jamais à une date future). */
export function valueDate(year: number, month: number, now: Date): Date {
  const end = monthEnd(year, month);
  return end.getTime() > now.getTime() ? now : end;
}

export const netWorthOn = (w: WealthAt, basis: ValuationBasis) => (basis === "market" ? w.netWorthMarket : w.netWorthCost);

export type MonthNetWorth = { value: number | null; complete: boolean; reason: string | null; wealth: WealthAt | null };

/** Patrimoine net en fin de mois — MÊME définition que le chiffre principal. null si le solde de ce mois manque. */
export function netWorthOfMonth(d: WealthData, basis: ValuationBasis, year: number, month: number): MonthNetWorth {
  const liquid = liquidBalanceOfMonth(d.balances, year, month);
  if (liquid == null) return { value: null, complete: false, reason: "solde du mois non saisi", wealth: null };
  const w = wealthAt(d, valueDate(year, month, new Date()), liquid);
  const pricesOk = basis !== "market" || w.portfolio.complete;
  const fxOk = w.unlistedExcluded.length === 0 && (basis === "market" || w.costExcluded.length === 0);
  const reason = !pricesOk ? "prix manquants à cette date" : !fxOk ? "taux de change manquant" : null;
  return { value: netWorthOn(w, basis), complete: pricesOk && fxOk, reason, wealth: w };
}

export type WealthPoint = { year: number; month: number; liquid: number | null; invested: number | null; unlisted: number | null; debts: number | null; total: number | null; status?: string };

/**
 * Évolution mensuelle du patrimoine net, du premier solde connu jusqu'au mois de `ref` : chaque point est
 * netWorthOfMonth (même définition que le chiffre principal). Mois sans solde = trou (null), jamais 0.
 */
export function computeWealthEvolution(d: WealthData, basis: ValuationBasis, ref: Date): WealthPoint[] {
  const known = d.balances.filter((b) => b.endBalance != null).sort((a, b) => a.year - b.year || a.month - b.month);
  if (!known.length) return [];
  const start = known[0].year * 12 + known[0].month - 1, end = ref.getFullYear() * 12 + ref.getMonth();
  const out: WealthPoint[] = [];
  for (let k = start; k <= end; k++) {
    const year = Math.floor(k / 12), month = (k % 12) + 1;
    const m = netWorthOfMonth(d, basis, year, month);
    const w = m.wealth;
    out.push({
      year, month, liquid: w?.liquid ?? null, invested: w ? (basis === "market" ? w.listedMarket : w.listedCost) : null,
      unlisted: w?.unlisted ?? null, debts: w?.debts ?? null, total: m.value,
      status: !w ? "Solde de fin de mois manquant" : m.reason === "prix manquants à cette date" ? "Prix manquants : positions comptées à leur prix d'acquisition" : m.reason ?? undefined,
    });
  }
  // Mois en cours sans solde saisi : pas de trou en bout de courbe (il n'est pas encore « manquant »)
  const last = out[out.length - 1];
  if (last && last.total == null && last.year === ref.getFullYear() && last.month === ref.getMonth() + 1) out.pop();
  return out;
}

/**
 * Membre du foyer : même définition et même mois de référence que l'utilisateur (headlineWealth). Base commune du
 * foyer : prix d'acquisition (les cours ne sont pas lus pour les autres membres). Lots vendus : FIFO, la méthode par
 * instrument n'étant pas partagée par l'API du foyer.
 */
export function memberWealth(data: { balances?: BalanceLike[]; transactions?: Tx[]; privateInvestments?: PrivateInv[]; debts?: DebtLike[] } | null | undefined, rates: Rates, ref: Date) {
  const w = headlineWealth({ balances: data?.balances ?? [], transactions: data?.transactions ?? [], instruments: [], histories: {}, rates,
    privateInvestments: data?.privateInvestments ?? [], debts: data?.debts ?? [] }, ref);
  return { liquid: w.liquid, asOf: w.liquidAsOf ? w.asOf : null, invested: w.listedCost + w.unlisted, debtRemaining: w.debts, wealth: w.netWorthCost,
    excluded: [...w.costExcluded, ...w.unlistedExcluded] };
}

/** Part (en %) des actions de l'employeur acquises dans le patrimoine net en valeur de marché (hors lots non acquis),
 *  les deux à la même date — indépendante de la base de valorisation choisie. */
export const employerShareOfNetWorth = (h: HeadlineWealth) => concentrationPct(h.employerVested, h.netWorthMarket);
