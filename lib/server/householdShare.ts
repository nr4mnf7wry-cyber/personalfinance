// Données qu'un membre partage avec son foyer : LISTES BLANCHES de champs, par module.
// Seul ce qu'affiche le patrimoine du foyer (components/wealth/HouseholdWealth.tsx) sort.
// Jamais : revenus (salaire), champs fiscaux ou de paie (avantage imposable, retenues, précompte,
// taxe Reynders, TOB détaillée), employeur ou plan, notes libres, répartition du salaire.

/** Saisie mensuelle : hors groupe « revenus » (salaire strictement personnel). */
export const SHARED_ENTRY_WHERE_GROUP = { not: "revenus" } as const;
export const SHARED_ENTRY_SELECT = { id: true, year: true, month: true, group: true, category: true, subCategory: true, amount: true } as const;
export const SHARED_BALANCE_SELECT = { year: true, month: true, endBalance: true } as const;
/** Lots : de quoi reconstruire le capital investi (lib/finance/lots), rien de fiscal. */
export const SHARED_TX_SELECT = {
  id: true, date: true, ticker: true, type: true, quantity: true, amount: true, currency: true, instrumentId: true,
  acquisitionType: true, fmvAtAcquisition: true, lotStatus: true,
} as const;
/** Frais lus pour le coût d'acquisition, renvoyés en une seule somme (`fees`) : pas de détail TOB / taxes. */
export const TX_COST_SELECT = { fees: true, tob: true, otherTaxes: true } as const;
export const SHARED_PRIVATE_SELECT = {
  id: true, name: true, amountInvested: true, currency: true, startDate: true, closedAt: true,
  valuations: { select: { date: true, estimatedValue: true } },
} as const;
export const SHARED_DEBT_SELECT = {
  id: true, name: true, type: true, startDate: true, amount: true, interestRatePct: true, durationMonths: true, monthlyPayment: true,
  prepayments: { select: { date: true, amount: true } },
} as const;
export const SHARED_ACCOUNT_SELECT = { id: true, name: true, balance: true } as const;
export const SHARED_GOAL_SELECT = { id: true, name: true, type: true, targetAmount: true, targetDate: true, status: true } as const;

type Costs = { fees?: number | null; tob?: number | null; otherTaxes?: number | null };
/** Regroupe frais + TOB + autres taxes en `fees` (même coût total pour lib/finance/lots). */
export function foldCosts<T extends Costs>(t: T): Omit<T, "fees" | "tob" | "otherTaxes"> & { fees: number } {
  const { fees, tob, otherTaxes, ...rest } = t;
  return { ...rest, fees: (fees ?? 0) + (tob ?? 0) + (otherTaxes ?? 0) };
}
