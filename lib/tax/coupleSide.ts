// Ce qui est à une personne dans les données du compte à deux : ses placements, ses dividendes, sa part des prêts. Mêmes
// règles que sa vue (lib/couple/viewRows) et mêmes calculs que la fiche d'une personne seule (lib/tax/appData).
import type { Member } from "@/lib/couple/names";
import { COMMON_SHARE, viewRow, type ViewContext } from "@/lib/couple/viewRows";
import { lotMethods } from "@/lib/finance/lots";
import { holdings, investedCapital } from "@/lib/finance/metrics";
import { portfolioAt } from "@/lib/finance/valuation";
import type { SnapshotLike } from "@/lib/tax/appData";

type All = Pick<SnapshotLike, "transactions" | "instruments" | "dividends" | "histories" | "rates" | "debts" | "entries" | "employer">;
export function sideOf(s: All, m: Member, from: string | null, now = new Date()): SnapshotLike {
  const none = new Map<string, null>(); const c: ViewContext = { owner: m.id, name: m.name, revenue: none, accounts: none, goals: none, from };
  const own = (model: string, rows: any[]) => rows.map((r) => viewRow(model, r, c)).filter((r) => r != null);
  const transactions = own("Transaction", s.transactions ?? []); const p = portfolioAt(transactions, s.instruments, s.histories, s.rates, now);
  return { ...s, transactions, dividends: own("Dividend", s.dividends ?? []), debts: own("Debt", s.debts ?? []), entries: (s.entries ?? []).filter((e) => e.group !== "revenus").map((e) => ({ ...e, amount: e.amount * COMMON_SHARE })),
    listedMarketValue: p.marketValue + p.costOfUnvalued, listedInvestedCapital: investedCapital(holdings(transactions, undefined, lotMethods(s.instruments)), s.rates).total };
}
