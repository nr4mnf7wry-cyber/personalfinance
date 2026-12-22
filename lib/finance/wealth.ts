import { holdings, investedCapital } from "@/lib/finance/metrics";
export type WealthPoint = { year: number; month: number; liquid: number; invested: number; total: number };

// Combine le solde de fin de mois (liquidités réelles) avec le capital investi net
// (coût d'acquisition de ce qui est encore détenu à cette date, converti en EUR au
// taux du jour — une approximation : pas de taux de change historique par mois).
export function computeWealthEvolution(
  balances: { year: number; month: number; endBalance: number | null }[],
  transactions: { date: string; amount: number; quantity: number; ticker: string; currency: string; type: string }[],
  rates: Record<string, number>
): WealthPoint[] {
  const known = balances
    .filter((b) => b.endBalance != null)
    .sort((a, b) => a.year - b.year || a.month - b.month);

  return known.map((b) => {
    // cutoff = 1er jour du mois suivant -> inclut toutes les transactions du mois b
    const cutoff = new Date(b.year, b.month, 1);

    const invested = investedCapital(holdings(transactions, cutoff), rates).total;

    const liquid = b.endBalance!;
    return { year: b.year, month: b.month, liquid, invested, total: liquid + invested };
  });
}
