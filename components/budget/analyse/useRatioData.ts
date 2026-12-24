// Ratios de la période sélectionnée, périodes de comparaison et répartition des revenus.
import { useMemo } from "react";
import type { Categories, Entries, MonthTotalsList, SelMonth, SnapshotRates, Transactions } from "@/components/budget/analyse/shared";
import { GROUP_COLORS } from "@/lib/budget/categories";
import { computeRatios, computeIncomeAllocation } from "@/lib/finance/ratios";
import { msg } from "@/lib/i18n/budget";
import { VIZ, UNKNOWN } from "@/lib/theme";

export function useRatioData({ entries, categories, transactions, rates, monthTotals, yearMonths, current, selYear, selMonth, isWholeYear, compareMode }: {
  entries: Entries; categories: Categories; transactions: Transactions; rates: SnapshotRates; monthTotals: MonthTotalsList;
  yearMonths: MonthTotalsList; current: MonthTotalsList[number] | undefined; selYear: number; selMonth: SelMonth; isWholeYear: boolean;
  compareMode: "lastYear" | "avg12";
}) {
  // Ratios sur la période sélectionnée — réagit au filtre mois, pas seulement à l'année
  // (sinon ces indicateurs restent figés sur l'année entière même quand on choisit un
  // mois précis, ce qui n'apporte rien de plus qu'une simple constante par an)
  const periodMonthTotals = useMemo(
    () => (isWholeYear ? yearMonths : (current ? [current] : [])),
    [isWholeYear, yearMonths, current]
  );
  const periodEntries = useMemo(
    () => isWholeYear
      ? entries.filter((e) => e.year === selYear)
      : entries.filter((e) => e.year === selYear && e.month === selMonth),
    [entries, selYear, selMonth, isWholeYear]
  );
  const ratios = useMemo(() => {
    const periodTransactions = transactions.filter((t: any) => {
      const d = new Date(t.date);
      return isWholeYear ? d.getFullYear() === selYear : (d.getFullYear() === selYear && d.getMonth() + 1 === selMonth);
    });
    return computeRatios(periodMonthTotals, periodEntries, categories, periodTransactions, rates);
  }, [periodMonthTotals, periodEntries, selYear, selMonth, isWholeYear, categories, transactions, rates]);

  // Comparaison : même mois l'année dernière si un mois est sélectionné, sinon année
  // dernière entière — toujours une comparaison à période égale
  const prevPeriodMonthTotals = useMemo(
    () => isWholeYear
      ? monthTotals.filter((t) => t.year === selYear - 1)
      : (() => { const p = monthTotals.find((t) => t.year === selYear - 1 && t.month === selMonth); return p ? [p] : []; })(),
    [monthTotals, selYear, selMonth, isWholeYear]
  );
  const prevYearRatios = useMemo(() => {
    if (prevPeriodMonthTotals.length === 0) return null;
    const prevEntries = isWholeYear
      ? entries.filter((e) => e.year === selYear - 1)
      : entries.filter((e) => e.year === selYear - 1 && e.month === selMonth);
    const prevTransactions = transactions.filter((t: any) => {
      const d = new Date(t.date);
      return isWholeYear ? d.getFullYear() === selYear - 1 : (d.getFullYear() === selYear - 1 && d.getMonth() + 1 === selMonth);
    });
    return computeRatios(prevPeriodMonthTotals, prevEntries, categories, prevTransactions, rates);
  }, [prevPeriodMonthTotals, entries, selYear, selMonth, isWholeYear, categories, transactions, rates]);

  // Comparaison « moyenne des 12 mois précédents » (mois saisis), même formule
  const avg12Ratios = useMemo(() => {
    const endIdx = isWholeYear ? selYear * 12 : selYear * 12 + (selMonth as number) - 1;
    const months = monthTotals.filter((t) => { const k = t.year * 12 + t.month - 1; return k < endIdx && k >= endIdx - 12; });
    if (!months.length) return null;
    const keys = new Set(months.map((t) => `${t.year}-${t.month}`));
    return computeRatios(months, entries.filter((e) => keys.has(`${e.year}-${e.month}`)), categories);
  }, [monthTotals, entries, categories, selYear, selMonth, isWholeYear]);
  const compareRatios = compareMode === "avg12" ? avg12Ratios : prevYearRatios;

  const incomeAllocation = useMemo(() => {
    const periodTransactions = transactions.filter((t: any) => {
      const d = new Date(t.date);
      return isWholeYear ? d.getFullYear() === selYear : (d.getFullYear() === selYear && d.getMonth() + 1 === selMonth);
    });
    return computeIncomeAllocation(periodMonthTotals, periodTransactions, rates);
  }, [periodMonthTotals, selYear, selMonth, isWholeYear, transactions, rates]);

  const allocationParts = [
    { label: msg("budget.dashboardAnalyse.charges_fixes"), pct: incomeAllocation.fixedPct, color: GROUP_COLORS.fixes },
    { label: msg("budget.dashboardAnalyse.charges_variables"), pct: incomeAllocation.variablePct, color: GROUP_COLORS.variables },
    { label: msg("budget.dashboardAnalyse.investi"), pct: incomeAllocation.investedPct, color: VIZ[7] },
    { label: msg("budget.dashboardAnalyse.epargne_sur_compte"), pct: incomeAllocation.cashSavingsPct, color: VIZ[2] },
    { label: msg("budget.dashboardAnalyse.ecart_non_explique"), pct: incomeAllocation.remainderPct, color: UNKNOWN },
  ].flatMap((x) => (x.pct == null ? [] : [{ ...x, pct: x.pct }])); // null = aucun revenu : la répartition n'est pas affichée

  return { ratios, compareRatios, incomeAllocation, allocationParts };
}
