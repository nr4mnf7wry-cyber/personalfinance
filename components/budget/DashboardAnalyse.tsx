"use client";
// Analyse du budget : période et filtres, focus, vues mensuelle et annuelle, ratios.
// Les calculs dérivés et l'affichage sont découpés dans components/budget/analyse/*.

import Link from "next/link";
import { useMemo, useState } from "react";
import AnalyseFilters from "@/components/budget/analyse/AnalyseFilters";
import { CategoryFocus, ParentGroupFocus, TagFocus } from "@/components/budget/analyse/FocusSections";
import MonthView from "@/components/budget/analyse/MonthView";
import RatiosSection from "@/components/budget/analyse/RatiosSection";
import { ALL_MONTHS, CURRENT_MONTH, CURRENT_YEAR } from "@/components/budget/analyse/shared";
import { useFocusData } from "@/components/budget/analyse/useFocusData";
import { useRatioData } from "@/components/budget/analyse/useRatioData";
import YearView from "@/components/budget/analyse/YearView";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/budget/categories";
import { displayCategory } from "@/lib/budget/categoryNames";
import { yoyByCategory, spendingBreakdown, movingAverage, ytdCumulative, yearTotals } from "@/lib/finance/aggregate";
import { usePeriod } from "@/lib/hooks/usePeriod";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/budget";

export default function DashboardAnalyse() {
  // Données et calculs : source unique partagée avec les autres pages
  const { loading, error, refresh, entries, categories, transactions, rates, monthTotals } = useWealthSnapshot();

  // Année / mois : période partagée avec les autres pages ; « toute l'année » reste local
  const period = usePeriod();
  const { prefs, update: updatePrefs } = usePreferences();
  // Mois en cours incomplet : l'analyse porte par défaut sur le dernier mois complet (bascule « mois en cours »)
  const [showCurrent, setShowCurrent] = useState(false);
  const onCurrent = period.year === CURRENT_YEAR && period.month === CURRENT_MONTH && !showCurrent;
  const effDate = onCurrent ? new Date(CURRENT_YEAR, CURRENT_MONTH - 2, 1) : new Date(period.year, period.month - 1, 1);
  const selYear = effDate.getFullYear();
  const [wholeYear, setWholeYear] = useState(false);
  const selMonth: number | "all" = wholeYear ? "all" : effDate.getMonth() + 1;
  const setSelYear = (y: number) => period.setPeriod(y, effDate.getMonth() + 1);
  const setSelMonth = (m: number | "all") => {
    if (m === "all") { setWholeYear(true); return; }
    setWholeYear(false); if (selYear === CURRENT_YEAR && m === CURRENT_MONTH) setShowCurrent(true);
    period.setPeriod(selYear, m);
  };
  const showCurrentMonth = () => { setShowCurrent(true); setWholeYear(false); period.setPeriod(CURRENT_YEAR, CURRENT_MONTH); };
  const [compareMode, setCompareMode] = useState<"lastYear" | "avg12">("lastYear");
  const [selCategory, setSelCategory] = useState<string>("all");
  const [selTag, setSelTag] = useState<string>("all");
  const [selParentGroup, setSelParentGroup] = useState<string>("all");

  const years = Array.from(new Set(monthTotals.map((t) => t.year))).sort();
  const monthOptions = MONTH_LABELS.filter((_, i) => selYear < CURRENT_YEAR || i + 1 <= CURRENT_MONTH);

  // Liste des catégories (dépenses) disponibles pour le filtre — dérivée des entrées
  // réelles, pour inclure celles qui ont depuis été renommées/arrêtées
  const categoryOptions = useMemo(() => {
    const names = new Set(entries.filter((e) => e.group === "fixes" || e.group === "variables").map((e) => e.category));
    return Array.from(names).sort();
  }, [entries]);

  const tagOptions = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) for (const t of e.tags ?? []) set.add(t);
    return Array.from(set).sort();
  }, [entries]);

  const parentGroupOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of categories) if (c.parentGroup) set.add(c.parentGroup);
    return Array.from(set).sort();
  }, [categories]);

  const isWholeYear = selMonth === ALL_MONTHS;
  const current = !isWholeYear ? monthTotals.find((t) => t.year === selYear && t.month === selMonth) : undefined;
  const prevM = !isWholeYear ? (selMonth === 1 ? 12 : (selMonth as number) - 1) : undefined;
  const prevY = !isWholeYear ? (selMonth === 1 ? selYear - 1 : selYear) : undefined;

  const breakdown = useMemo(() => isWholeYear ? [] : spendingBreakdown(entries, categories, selYear, selMonth as number), [entries, categories, selYear, selMonth, isWholeYear]);

  const yoyData = useMemo(() => isWholeYear ? [] : yoyByCategory(entries, selYear, selMonth as number), [entries, selYear, selMonth, isWholeYear]);
  const yoyTop = useMemo(() => yoyData.slice(0, 8).map((r) => ({ ...r, label: displayCategory(r.category) })), [yoyData]);

  // Vue annuelle
  const yearMonths = useMemo(() => monthTotals.filter((t) => t.year === selYear).sort((a, b) => a.month - b.month), [monthTotals, selYear]);
  const yearSummary = useMemo(() => yearTotals(monthTotals, selYear), [monthTotals, selYear]);
  const savingsRateSeries = useMemo(() => {
    // moyenne mobile calculée sur les mois connus uniquement ; mois sans soldes = trou
    const known = yearMonths.filter((t) => t.savingsRate != null);
    const ma = movingAverage(known.map((t) => t.savingsRate as number), 3);
    return yearMonths.map((t) => {
      const k = known.indexOf(t);
      return {
        label: MONTH_SHORT[t.month - 1],
        rate: t.savingsRate != null ? Number(t.savingsRate.toFixed(1)) : null,
        ma3: k >= 0 ? Number(ma[k].toFixed(1)) : null,
      };
    });
  }, [yearMonths]);
  const ytdCurrent = useMemo(() => ytdCumulative(monthTotals, selYear, "epargne"), [monthTotals, selYear]);
  const ytdPrevious = useMemo(() => ytdCumulative(monthTotals, selYear - 1, "epargne"), [monthTotals, selYear]);
  const ytdCombined = MONTH_LABELS.map((label, i) => ({
    label: label.slice(0, 3),
    [`${selYear}`]: ytdCurrent.find((y) => y.month === i + 1)?.cumulative ?? null,
    [`${selYear - 1}`]: ytdPrevious.find((y) => y.month === i + 1)?.cumulative ?? null,
  }));

  const { categoriesInParentGroup, categoryTrend, categoryThisPeriod, categoryLastPeriod, tagTrend, tagThisPeriod, tagBreakdown, parentGroupTrend, parentGroupThisPeriod, parentGroupBreakdown } =
    useFocusData({ entries, categories, monthTotals, selYear, selMonth, isWholeYear, prevY, prevM, selCategory, selTag, selParentGroup });

  const { ratios, compareRatios, incomeAllocation, allocationParts } =
    useRatioData({ entries, categories, transactions, rates, monthTotals, yearMonths, current, selYear, selMonth, isWholeYear, compareMode });

  if (loading) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={refresh} />;
  if (entries.length === 0) {
    return <p className="text-gray-500">{msg("budget.dashboardAnalyse.aucune_donnee_pour_le")}<Link href="/input" className="text-accent-strong">{msg("budget.dashboardAnalyse.saisie_mensuelle")}</Link>.</p>;
  }

  return (
    <div className="space-y-10">
      {/* Filtres */}
      <AnalyseFilters years={years} selYear={selYear} setSelYear={setSelYear} selMonth={selMonth} setSelMonth={setSelMonth} monthOptions={monthOptions}
        selCategory={selCategory} setSelCategory={setSelCategory} categoryOptions={categoryOptions} selTag={selTag} setSelTag={setSelTag} tagOptions={tagOptions}
        selParentGroup={selParentGroup} setSelParentGroup={setSelParentGroup} parentGroupOptions={parentGroupOptions} />

      {/* Focus catégorie */}
      {selCategory !== "all" && (
        <CategoryFocus selCategory={selCategory} isWholeYear={isWholeYear} selYear={selYear} selMonth={selMonth}
          categoryThisPeriod={categoryThisPeriod} categoryLastPeriod={categoryLastPeriod} categoryTrend={categoryTrend} />
      )}

      {/* Focus tag */}
      {selTag !== "all" && (
        <TagFocus selTag={selTag} isWholeYear={isWholeYear} selYear={selYear} selMonth={selMonth} tagThisPeriod={tagThisPeriod} tagTrend={tagTrend} tagBreakdown={tagBreakdown} />
      )}

      {/* Focus regroupement */}
      {selParentGroup !== "all" && (
        <ParentGroupFocus selParentGroup={selParentGroup} categoriesInParentGroup={categoriesInParentGroup} isWholeYear={isWholeYear} selYear={selYear} selMonth={selMonth}
          parentGroupThisPeriod={parentGroupThisPeriod} parentGroupTrend={parentGroupTrend} parentGroupBreakdown={parentGroupBreakdown} />
      )}

      {/* Vue mensuelle */}
      {!isWholeYear && (
        <MonthView selYear={selYear} selMonth={selMonth} current={current} showCurrentMonth={showCurrentMonth} breakdown={breakdown} yoyData={yoyData} yoyTop={yoyTop} />
      )}

      {/* Vue annuelle */}
      {isWholeYear && <YearView selYear={selYear} yearSummary={yearSummary} savingsRateSeries={savingsRateSeries} ytdCombined={ytdCombined} />}

      {/* Ratios & indicateurs */}
      <RatiosSection isWholeYear={isWholeYear} selYear={selYear} selMonth={selMonth} compareMode={compareMode} setCompareMode={setCompareMode}
        ratios={ratios} compareRatios={compareRatios} incomeAllocation={incomeAllocation} allocationParts={allocationParts} prefs={prefs} updatePrefs={updatePrefs} />
    </div>
  );
}
