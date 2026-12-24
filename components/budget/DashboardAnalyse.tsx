"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { PieChart, Pie, Cell, Tooltip, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  LineChart, Line,
} from "recharts";
import { PeriodLine, SpendingBars, RatioRow, ThresholdEditor } from "@/components/budget/AnalyseParts";
import { RATIO_GROUPS } from "@/components/budget/RatioDefs";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import { Note } from "@/components/help/Help";
import Amount from "@/components/ui/Amount";
import { fieldBase } from "@/components/ui/Field";
import { KpiRow } from "@/components/ui/Kpi";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { MONTH_LABELS, MONTH_SHORT, GROUP_COLORS } from "@/lib/budget/categories";
import { displayCategory } from "@/lib/budget/categoryNames";
import {
  Entry, computeMonthTotals, topExpenses, expensesByCategory, yoyByCategory, spendingBreakdown,
  movingAverage, ytdCumulative, yearTotals, capToCurrentMonth, Balance, sum,
} from "@/lib/finance/aggregate";
import { computeRatios, computeIncomeAllocation, type Ratios } from "@/lib/finance/ratios";
import { num, formatPct } from "@/lib/format";
import { usePeriod } from "@/lib/hooks/usePeriod";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/budget";
import { CURSOR_FILL, TOOLTIP_STYLE , GOLD, VIZ, UNKNOWN, axisEuro, GRID, AXIS_TICK } from "@/lib/theme";

const now = new Date();
const CURRENT_YEAR = now.getFullYear();
const CURRENT_MONTH = now.getMonth() + 1;
const ALL_MONTHS = "all";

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

  // Catégories appartenant au regroupement sélectionné (ex: "Car" -> Carfuel, Carinsurance...)
  const categoriesInParentGroup = useMemo(() => {
    if (selParentGroup === "all") return [];
    return categories.filter((c) => c.parentGroup === selParentGroup).map((c) => c.name);
  }, [categories, selParentGroup]);

  const isWholeYear = selMonth === ALL_MONTHS;
  const current = !isWholeYear ? monthTotals.find((t) => t.year === selYear && t.month === selMonth) : undefined;
  const prevM = !isWholeYear ? (selMonth === 1 ? 12 : (selMonth as number) - 1) : undefined;
  const prevY = !isWholeYear ? (selMonth === 1 ? selYear - 1 : selYear) : undefined;
  const previous = !isWholeYear ? monthTotals.find((t) => t.year === prevY && t.month === prevM) : undefined;

  const breakdown = useMemo(() => isWholeYear ? [] : spendingBreakdown(entries, categories, selYear, selMonth as number), [entries, categories, selYear, selMonth, isWholeYear]);

  const top5 = useMemo(() => isWholeYear ? [] : topExpenses(entries, selYear, selMonth as number, 5), [entries, selYear, selMonth, isWholeYear]);
  const yoyData = useMemo(() => isWholeYear ? [] : yoyByCategory(entries, selYear, selMonth as number), [entries, selYear, selMonth, isWholeYear]);
  const yoyTop = useMemo(() => yoyData.slice(0, 8).map((r) => ({ ...r, label: displayCategory(r.category) })), [yoyData]);

  // Vue annuelle
  const yearMonths = useMemo(() => monthTotals.filter((t) => t.year === selYear).sort((a, b) => a.month - b.month), [monthTotals, selYear]);
  const yearSummary = useMemo(() => yearTotals(monthTotals, selYear), [monthTotals, selYear]);
  const avgSavingsRateYear = yearSummary.savingsRate ?? 0;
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

  if (loading) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={refresh} />;
  if (entries.length === 0) {
    return <p className="text-gray-500">{msg("budget.dashboardAnalyse.aucune_donnee_pour_le")}<Link href="/input" className="text-accent-strong">{msg("budget.dashboardAnalyse.saisie_mensuelle")}</Link>.</p>;
  }

  return (
    <div className="space-y-10">
      {/* Filtres */}
      <div className="flex flex-wrap gap-3 items-center card p-4">
        <span className="text-sm text-gray-400">Filtrer :</span>
        <select aria-label={msg("budget.dashboardAnalyse.annee")} value={selYear} onChange={(e) => setSelYear(Number(e.target.value))} className={`${fieldBase} px-3 py-2`}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select aria-label={msg("budget.patrimoineEnsemble.mois")} value={selMonth} onChange={(e) => setSelMonth(e.target.value === ALL_MONTHS ? ALL_MONTHS : Number(e.target.value))} className={`${fieldBase} px-3 py-2`}>
          <option value={ALL_MONTHS}>{msg("budget.dashboardAnalyse.toute_l_annee")}</option>
          {monthOptions.map((m, i) => <option key={m} value={i + 1}>{m}{selYear === CURRENT_YEAR && i + 1 === CURRENT_MONTH ? " (en cours)" : ""}</option>)}
        </select>
        <select aria-label={msg("budget.budgetClient.categorie")} value={selCategory} onChange={(e) => setSelCategory(e.target.value)} className={`${fieldBase} px-3 py-2`}>
          <option value="all">{msg("budget.dashboardAnalyse.toutes_categories")}</option>
          {categoryOptions.map((c) => <option key={c} value={c}>{displayCategory(c)}</option>)}
        </select>
        {tagOptions.length > 0 && (
          <select aria-label={msg("budget.dashboardAnalyse.tag")} value={selTag} onChange={(e) => setSelTag(e.target.value)} className={`${fieldBase} px-3 py-2`}>
            <option value="all">{msg("budget.dashboardAnalyse.tous_les_tags")}</option>
            {tagOptions.map((t) => <option key={t} value={t}>#{t}</option>)}
          </select>
        )}
        {parentGroupOptions.length > 0 && (
          <select aria-label={msg("budget.categoriesManager.regroupement")} value={selParentGroup} onChange={(e) => setSelParentGroup(e.target.value)} className={`${fieldBase} px-3 py-2`}>
            <option value="all">{msg("budget.dashboardAnalyse.tous_les_regroupements")}</option>
            {parentGroupOptions.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        )}
      </div>

      {/* Focus catégorie */}
      {selCategory !== "all" && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Focus — {displayCategory(selCategory)}</h2>
          <KpiRow items={[
            { label: isWholeYear ? `${selYear}` : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`, value: categoryThisPeriod },
            { label: isWholeYear ? `${selYear - 1}` : "Même mois, année précédente", value: categoryLastPeriod },
          ]} />
          <div className="card p-4 overflow-hidden">
            <p className="text-sm text-gray-500 mb-2">Évolution de {displayCategory(selCategory)} dans le temps</p>
            <LazyChart width="100%" height={220}>
              <LineChart data={categoryTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis dataKey="label" tick={AXIS_TICK} />
                <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
                <Tooltip content={<MoneyTooltip />} />
                <Line isAnimationActive={false} type="linear" dataKey="montant" stroke={GOLD} strokeWidth={2} dot={false} />
              </LineChart>
            </LazyChart>
          </div>
        </section>
      )}

      {/* Focus tag */}
      {selTag !== "all" && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Focus — #{selTag}</h2>
          <KpiRow items={[{ label: isWholeYear ? `Total ${selYear}` : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`, value: tagThisPeriod }]} />
          <div className="grid md:grid-cols-2 gap-6">
            <div className="card p-4 overflow-hidden">
              <p className="text-sm text-gray-500 mb-2">Évolution de "#{selTag}" dans le temps</p>
              <LazyChart width="100%" height={220}>
                <LineChart data={tagTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="label" tick={AXIS_TICK} />
                  <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
                  <Tooltip content={<MoneyTooltip />} />
                  <Line isAnimationActive={false} type="linear" dataKey="montant" stroke={GOLD} strokeWidth={2} dot={false} />
                </LineChart>
              </LazyChart>
            </div>
            <div className="card p-4 overflow-hidden">
              <p className="text-sm text-gray-500 mb-2">{msg("budget.dashboardAnalyse.repartition_par_categorie")}</p>
              <ul className="space-y-2">
                {tagBreakdown.map((r) => (
                  <li key={r.category} className="flex justify-between text-sm border-b border-gray-100 pb-2">
                    <span>{r.category}</span>
                    <Amount value={r.amount} />
                  </li>
                ))}
                {tagBreakdown.length === 0 && <li className="text-gray-400 text-sm">{msg("budget.dashboardAnalyse.aucune_depense_avec_ce")}</li>}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Focus regroupement */}
      {selParentGroup !== "all" && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Focus — {selParentGroup} ({categoriesInParentGroup.join(", ")})</h2>
          <KpiRow items={[{ label: isWholeYear ? `Total ${selYear}` : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`, value: parentGroupThisPeriod }]} />
          <div className="grid md:grid-cols-2 gap-6">
            <div className="card p-4 overflow-hidden">
              <p className="text-sm text-gray-500 mb-2">Évolution de "{selParentGroup}" dans le temps</p>
              <LazyChart width="100%" height={220}>
                <LineChart data={parentGroupTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="label" tick={AXIS_TICK} />
                  <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
                  <Tooltip content={<MoneyTooltip />} />
                  <Line isAnimationActive={false} type="linear" dataKey="montant" stroke={GOLD} strokeWidth={2} dot={false} />
                </LineChart>
              </LazyChart>
            </div>
            <div className="card p-4 overflow-hidden">
              <p className="text-sm text-gray-500 mb-2">{msg("budget.dashboardAnalyse.repartition_par_categorie")}</p>
              <ul className="space-y-2">
                {parentGroupBreakdown.map((r) => (
                  <li key={r.category} className="flex justify-between text-sm border-b border-gray-100 pb-2">
                    <span>{r.category}</span>
                    <Amount value={r.amount} />
                  </li>
                ))}
                {parentGroupBreakdown.length === 0 && <li className="text-gray-400 text-sm">{msg("budget.dashboardAnalyse.aucune_depense_dans_ce")}</li>}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Vue mensuelle */}
      {!isWholeYear && (
        <>
          <section aria-label={msg("budget.dashboardAnalyse.le_mois_en_chiffres")}>
            <PeriodLine label={`${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`} showingCurrent={selYear === CURRENT_YEAR && selMonth === CURRENT_MONTH} onShowCurrent={showCurrentMonth} />
            <KpiRow items={[
              { label: msg("budget.taxSheet.revenus"), value: current ? current.revenus : null, note: current ? undefined : "mois non saisi" },
              { label: msg("budget.dashboardAnalyse.depenses"), value: current ? current.depenses : null },
              { label: msg("budget.dashboardAnalyse.solde_net"), value: current ? current.net : null, tone: current && current.net < 0 ? "negative" : undefined },
              { label: msg("budget.analyseParts.taux_d_epargne"), value: current?.savingsRate ?? null, isPct: true, note: current && current.savingsRate == null ? (current.revenus <= 0 ? "aucun revenu saisi" : "soldes manquants") : undefined },
            ]} />
            {current && (current.employerEquity > 0 || current.employerEquityIncomplete) && (
              <p className="text-small text-muted mt-3">
                Actions reçues de l'employeur ce mois : <Amount value={current.employerEquity} />{current.employerEquityIncomplete && " au moins (valeur à l'acquisition manquante)"} — affichées à part, hors épargne.
              </p>
            )}
          </section>

          <SpendingBars rows={breakdown} />

          <section className="space-y-3">
            <h2 className="text-h2 text-ink">Comparaison avec {MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} {selYear - 1}</h2>
            <div className="card p-4 overflow-hidden">
              {yoyData.length > 0 ? (
                <ChartFrame title={msg("budget.dashboardAnalyse.depenses_par_categorie_d")} question={`Les 8 postes principaux, ${MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} ${selYear - 1} et ${selYear}`}
                  summary={`${yoyData.filter((r) => r.current > r.previous).length} poste(s) en hausse, ${yoyData.filter((r) => r.current < r.previous).length} en baisse.`}
                  table={{ columns: [{ label: msg("budget.budgetClient.categorie") }, { label: `${selYear - 1}`, numeric: true }, { label: `${selYear}`, numeric: true }], rows: yoyData.map((r) => [displayCategory(r.category), r.previous, r.current]) }}>
                  <LazyChart width="100%" height={Math.max(240, yoyTop.length * 40)}>
                    <BarChart data={yoyTop} layout="vertical" margin={{ left: 10 }} barGap={2}>
                      <CartesianGrid strokeDasharray="3 3" stroke={GRID} horizontal={false} />
                      <XAxis className={MONEY_AXIS} type="number" tick={AXIS_TICK} tickFormatter={axisEuro} />
                      <YAxis type="category" dataKey="label" tick={AXIS_TICK} width={130} />
                      <Tooltip content={<MoneyTooltip />} cursor={{ fill: CURSOR_FILL }} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar isAnimationActive={false} dataKey="previous" name={`${selYear - 1}`} fill={VIZ[3]} radius={[0, 3, 3, 0]} />
                      <Bar isAnimationActive={false} dataKey="current" name={`${selYear}`} fill={VIZ[1]} radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </LazyChart>
                </ChartFrame>
              ) : <p className="text-sm text-muted py-6 text-center">Pas de dépenses à comparer pour {MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} {selYear - 1}.</p>}
            </div>
          </section>
        </>
      )}

      {/* Vue annuelle */}
      {isWholeYear && (
        <>
          <section aria-label={msg("budget.dashboardAnalyse.l_annee_en_chiffres")}>
            <PeriodLine label={`Année ${selYear}`} />
            <KpiRow items={[
              { label: msg("budget.dashboardAnalyse.epargne_de_l_annee"), value: yearSummary.epargne, note: yearSummary.missingMonths.length ? `sur ${yearSummary.monthsWithSavings} mois avec soldes` : undefined },
              { label: msg("budget.dashboardAnalyse.taux_d_epargne_moyen"), value: yearSummary.savingsRate, isPct: true },
              { label: msg("budget.dashboardAnalyse.revenus_de_l_annee"), value: yearSummary.revenus },
              { label: msg("budget.dashboardAnalyse.depenses_de_l_annee"), value: yearSummary.depenses },
            ]} />
          </section>

          <section className="space-y-3">
            <h2 className="text-h2 text-ink">Évolution mensuelle — {selYear}</h2>
            <div className="card p-4 overflow-hidden">
              <ChartFrame title={msg("budget.analyseParts.taux_d_epargne")} question={msg("budget.dashboardAnalyse.mois_par_mois_et")} summary={msg("budget.dashboardAnalyse.les_mois_sans_soldes")}
                table={{ columns: [{ label: msg("budget.patrimoineEnsemble.mois") }, { label: msg("budget.debtsClient.taux"), numeric: true, pct: true }, { label: msg("budget.dashboardAnalyse.moyenne_3_mois"), numeric: true, pct: true }], rows: savingsRateSeries.map((r) => [r.label, r.rate, r.ma3]) }}>
                <LazyChart width="100%" height={240}>
                  <LineChart data={savingsRateSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={AXIS_TICK} />
                    <YAxis tick={AXIS_TICK} tickFormatter={(v: number) => `${num(v, 0)} %`} width={48} />
                    <Tooltip content={<MoneyTooltip pctKeys={["rate", "ma3"]} />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line isAnimationActive={false} type="linear" dataKey="rate" stroke={VIZ[3]} dot={{ r: 2 }} name="Taux mensuel" />
                    <Line isAnimationActive={false} type="linear" dataKey="ma3" stroke={VIZ[1]} strokeWidth={2} dot={false} name="Moyenne mobile 3 mois" />
                  </LineChart>
                </LazyChart>
              </ChartFrame>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-h2 text-ink">Épargne cumulée — {selYear} et {selYear - 1}</h2>
            <div className="card p-4 overflow-hidden">
              <ChartFrame title={msg("budget.dashboardAnalyse.epargne_cumulee_depuis_janvier")} question={`${selYear} (trait plein) et ${selYear - 1} (pointillés)`} summary={msg("budget.dashboardAnalyse.un_mois_sans_soldes")}
                table={{ columns: [{ label: msg("budget.patrimoineEnsemble.mois") }, { label: `${selYear}`, numeric: true }, { label: `${selYear - 1}`, numeric: true }], rows: ytdCombined.map((r: any) => [r.label, r[`${selYear}`], r[`${selYear - 1}`]]) }}>
                <LazyChart width="100%" height={260}>
                  <LineChart data={ytdCombined}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={AXIS_TICK} />
                    <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
                    <Tooltip content={<MoneyTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line isAnimationActive={false} type="linear" dataKey={`${selYear}`} stroke={VIZ[0]} strokeWidth={2} dot={false} />
                    <Line isAnimationActive={false} type="linear" dataKey={`${selYear - 1}`} stroke={VIZ[3]} strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
                  </LineChart>
                </LazyChart>
              </ChartFrame>
            </div>
          </section>
        </>
      )}

      {/* Ratios & indicateurs */}
      <section className="space-y-5" aria-labelledby="h-ratios">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="h-ratios" className="text-h2 text-ink">Ratios — {isWholeYear ? selYear : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`}</h2>
            <Note>{msg("budget.dashboardAnalyse.une_variation_est_verte")}</Note>
          </div>
          <label className="text-small text-muted flex flex-wrap items-center gap-2">{msg("budget.dashboardAnalyse.comparer_avec")}
            <select className={`${fieldBase} max-w-full px-2.5 py-1.5`} value={compareMode} onChange={(e) => setCompareMode(e.target.value as any)}>
              <option value="lastYear">{isWholeYear ? `l'année ${selYear - 1}` : `${MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} ${selYear - 1}`}</option>
              <option value="avg12">{msg("budget.dashboardAnalyse.la_moyenne_des_12")}</option>
            </select>
          </label>
        </div>

        {incomeAllocation.totalRevenus > 0 && (
          <div>
            <p className="text-small text-muted mb-1.5">{msg("budget.dashboardAnalyse.ou_va_chaque_euro")}</p>
            <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-gray-100" aria-hidden="true">
              {allocationParts.filter((x) => x.pct > 0.3).map((x) => <div key={x.label} style={{ width: `${Math.min(x.pct, 100)}%`, backgroundColor: x.color }} />)}
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-caption text-gray-600">
              {allocationParts.filter((x) => Math.abs(x.pct) > 0.3 || x.label !== "Écart non expliqué").map((x) => (
                <li key={x.label} className="flex items-center gap-1.5"><span aria-hidden="true" className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: x.color }} />{x.label} {formatPct(x.pct, 1)}</li>
              ))}
            </ul>
          </div>
        )}
        {incomeAllocation.totalRevenus <= 0 && <p className="text-small text-muted">{msg("budget.dashboardAnalyse.aucun_revenu_saisi_sur")}</p>}

        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
          {RATIO_GROUPS.map((g) => (
            <div key={g.title}>
              <h3 className="text-h3 text-ink border-b border-line pb-2">{g.title}</h3>
              <dl className="divide-y divide-line">
                {g.items.map((r) => <RatioRow key={r.key} def={r} value={ratios[r.key] as number | null} compare={compareRatios ? (compareRatios[r.key] as number | null) : null}
                  compareLabel={compareMode === "avg12" ? "vs moyenne 12 mois" : `vs ${isWholeYear ? selYear - 1 : `${MONTH_SHORT[(selMonth as number) - 1]} ${selYear - 1}`}`}
                  housingApplicable={ratios.housingApplicable} hasIncome={incomeAllocation.totalRevenus > 0} overrides={prefs.ratioThresholds} />)}
              </dl>
            </div>
          ))}
        </div>
        <ThresholdEditor prefs={prefs} update={updatePrefs} />
      </section>
    </div>
  );
}

