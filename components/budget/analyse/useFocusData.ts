// Focus catégorie, tag et regroupement : tendance sur toute la période connue, total de la période
// sélectionnée et répartition par catégorie.
import { useMemo } from "react";
import type { Categories, Entries, MonthTotalsList, SelMonth } from "@/components/budget/analyse/shared";
import { MONTH_SHORT } from "@/lib/budget/categories";

export function useFocusData({ entries, categories, monthTotals, selYear, selMonth, isWholeYear, prevY, prevM, selCategory, selTag, selParentGroup }: {
  entries: Entries; categories: Categories; monthTotals: MonthTotalsList; selYear: number; selMonth: SelMonth; isWholeYear: boolean;
  prevY: number | undefined; prevM: number | undefined; selCategory: string; selTag: string; selParentGroup: string;
}) {
  // Catégories appartenant au regroupement sélectionné (ex: "Car" -> Carfuel, Carinsurance...)
  const categoriesInParentGroup = useMemo(() => {
    if (selParentGroup === "all") return [];
    return categories.filter((c) => c.parentGroup === selParentGroup).map((c) => c.name);
  }, [categories, selParentGroup]);

  // Focus catégorie : tendance de la catégorie sélectionnée sur toute la période connue
  const categoryTrend = useMemo(() => {
    if (selCategory === "all") return [];
    return monthTotals.map((t) => {
      const amt = entries.filter((e) => e.year === t.year && e.month === t.month && e.category === selCategory).reduce((s, e) => s + e.amount, 0);
      return { label: `${MONTH_SHORT[t.month - 1]} ${t.year}`, montant: amt };
    });
  }, [monthTotals, entries, selCategory]);
  const categoryThisPeriod = useMemo(() => {
    if (selCategory === "all") return 0;
    const rows = isWholeYear
      ? entries.filter((e) => e.year === selYear && e.category === selCategory)
      : entries.filter((e) => e.year === selYear && e.month === selMonth && e.category === selCategory);
    return rows.reduce((s, e) => s + e.amount, 0);
  }, [entries, selCategory, selYear, selMonth, isWholeYear]);
  const categoryLastPeriod = useMemo(() => {
    if (selCategory === "all") return 0;
    const rows = isWholeYear
      ? entries.filter((e) => e.year === selYear - 1 && e.category === selCategory)
      : entries.filter((e) => e.year === prevY && e.month === prevM && e.category === selCategory);
    return rows.reduce((s, e) => s + e.amount, 0);
  }, [entries, selCategory, selYear, isWholeYear, prevY, prevM]);

  // Focus tag : tendance du tag sélectionné sur toute la période connue
  const tagTrend = useMemo(() => {
    if (selTag === "all") return [];
    return monthTotals.map((t) => {
      const amt = entries.filter((e) => e.year === t.year && e.month === t.month && (e.tags ?? []).includes(selTag)).reduce((s, e) => s + e.amount, 0);
      return { label: `${MONTH_SHORT[t.month - 1]} ${t.year}`, montant: amt };
    });
  }, [monthTotals, entries, selTag]);
  const tagThisPeriod = useMemo(() => {
    if (selTag === "all") return 0;
    const rows = isWholeYear
      ? entries.filter((e) => e.year === selYear && (e.tags ?? []).includes(selTag))
      : entries.filter((e) => e.year === selYear && e.month === selMonth && (e.tags ?? []).includes(selTag));
    return rows.reduce((s, e) => s + e.amount, 0);
  }, [entries, selTag, selYear, selMonth, isWholeYear]);
  const tagBreakdown = useMemo(() => {
    if (selTag === "all") return [];
    const rows = isWholeYear
      ? entries.filter((e) => e.year === selYear && (e.tags ?? []).includes(selTag))
      : entries.filter((e) => e.year === selYear && e.month === selMonth && (e.tags ?? []).includes(selTag));
    const byCategory = new Map<string, number>();
    for (const r of rows) byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + r.amount);
    return Array.from(byCategory.entries()).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  }, [entries, selTag, selYear, selMonth, isWholeYear]);

  // Focus regroupement : tendance de toutes les catégories du regroupement sélectionné
  const parentGroupTrend = useMemo(() => {
    if (selParentGroup === "all") return [];
    return monthTotals.map((t) => {
      const amt = entries.filter((e) => e.year === t.year && e.month === t.month && categoriesInParentGroup.includes(e.category)).reduce((s, e) => s + e.amount, 0);
      return { label: `${MONTH_SHORT[t.month - 1]} ${t.year}`, montant: amt };
    });
  }, [monthTotals, entries, selParentGroup, categoriesInParentGroup]);
  const parentGroupThisPeriod = useMemo(() => {
    if (selParentGroup === "all") return 0;
    const rows = isWholeYear
      ? entries.filter((e) => e.year === selYear && categoriesInParentGroup.includes(e.category))
      : entries.filter((e) => e.year === selYear && e.month === selMonth && categoriesInParentGroup.includes(e.category));
    return rows.reduce((s, e) => s + e.amount, 0);
  }, [entries, selParentGroup, categoriesInParentGroup, selYear, selMonth, isWholeYear]);
  const parentGroupBreakdown = useMemo(() => {
    if (selParentGroup === "all") return [];
    const rows = isWholeYear
      ? entries.filter((e) => e.year === selYear && categoriesInParentGroup.includes(e.category))
      : entries.filter((e) => e.year === selYear && e.month === selMonth && categoriesInParentGroup.includes(e.category));
    const byCategory = new Map<string, number>();
    for (const r of rows) byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + r.amount);
    return Array.from(byCategory.entries()).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  }, [entries, selParentGroup, categoriesInParentGroup, selYear, selMonth, isWholeYear]);

  return { categoriesInParentGroup, categoryTrend, categoryThisPeriod, categoryLastPeriod, tagTrend, tagThisPeriod, tagBreakdown, parentGroupTrend, parentGroupThisPeriod, parentGroupBreakdown };
}
