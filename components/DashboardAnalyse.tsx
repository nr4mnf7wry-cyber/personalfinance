"use client";

import { num } from "@/lib/format";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";

import { useEffect, useMemo, useState } from "react";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePeriod } from "@/lib/usePeriod";
import {
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  LineChart, Line,
} from "recharts";
import Link from "next/link";
import StatTile from "@/components/StatTile";
import { Money } from "@/components/BlurToggle";
import { MONTH_LABELS, MONTH_SHORT, GROUP_COLORS } from "@/lib/categories";
import {
  Entry, computeMonthTotals, topExpenses, expensesByCategory, yoyByCategory, spendingBreakdown,
  movingAverage, ytdCumulative, yearTotals, capToCurrentMonth, Balance, sum,
} from "@/lib/aggregate";
import { computeRatios, judgeRatio, benchmarkOf, computeIncomeAllocation, type Ratios } from "@/lib/ratios";
import { KpiRow } from "@/components/ui/Kpi";
import InfoTip from "@/components/ui/InfoTip";
import { usePreferences, type Preferences } from "@/lib/usePreferences";
import { displayCategory } from "@/lib/categoryNames";
import { formatPct, formatPt } from "@/lib/format";
import { EMPLOYER, CURSOR_FILL } from "@/lib/theme";
import { CATEGORICAL_PALETTE, SLATE, GOLD, POSITIVE, NEGATIVE, INK, VIZ, UNKNOWN, axisEuro, GRID, AXIS_TICK } from "@/lib/theme";

const TOOLTIP_STYLE = { fontSize: 13, borderRadius: 8, border: "1px solid var(--border)", boxShadow: "0 4px 16px rgba(18,35,63,0.08)" };
const now = new Date();
const CURRENT_YEAR = now.getFullYear();
const CURRENT_MONTH = now.getMonth() + 1;
const ALL_MONTHS = "all";

type RatioKey = Exclude<keyof Ratios, "housingApplicable">;
type RatioDef = { key: RatioKey; label: string; isPct: boolean; higherIsBetter: boolean; help: string };
const RATIO_GROUPS: { title: string; items: RatioDef[] }[] = [
  { title: "Épargne et investissement", items: [
    { key: "savingsRate", label: "Taux d'épargne", isPct: true, higherIsBetter: true, help: "Épargne (variation des soldes + argent investi) ÷ revenus." },
    { key: "investmentRate", label: "Taux d'investissement", isPct: true, higherIsBetter: true, help: "Votre argent investi net (achats − ventes) ÷ revenus. Les actions reçues de l'employeur n'y sont pas." },
    { key: "avgSavings", label: "Épargne moyenne par mois", isPct: false, higherIsBetter: true, help: "Moyenne sur les mois dont les soldes sont saisis." },
  ] },
  { title: "Structure des dépenses", items: [
    { key: "fixedToIncome", label: "Charges fixes / revenus", isPct: true, higherIsBetter: false, help: "Dépenses fixes ÷ revenus." },
    { key: "variableToIncome", label: "Charges variables / revenus", isPct: true, higherIsBetter: false, help: "Dépenses variables ÷ revenus." },
    { key: "housingRatio", label: "Ratio logement", isPct: true, higherIsBetter: false, help: "Loyer ou prêt hypothécaire ÷ revenus (catégories dont le nom contient loyer, hypothèque, logement…)." },
    { key: "avgCostOfLiving", label: "Coût de la vie par mois", isPct: false, higherIsBetter: false, help: "Dépenses fixes + variables, en moyenne par mois." },
  ] },
];

const JUDGMENT_STYLE: Record<string, { label: string; className: string }> = {
  good: { label: "Sain", className: "bg-positive-soft text-positive" },
  neutral: { label: "À surveiller", className: "bg-warning-soft text-warning" },
  warning: { label: "Critique", className: "bg-negative-soft text-negative" },
};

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
    { label: "Charges fixes", pct: incomeAllocation.fixedPct, color: GROUP_COLORS.fixes },
    { label: "Charges variables", pct: incomeAllocation.variablePct, color: GROUP_COLORS.variables },
    { label: "Investi", pct: incomeAllocation.investedPct, color: VIZ[7] },
    { label: "Épargne sur compte", pct: incomeAllocation.cashSavingsPct, color: VIZ[2] },
    { label: "Écart non expliqué", pct: incomeAllocation.remainderPct, color: UNKNOWN },
  ];

  if (loading) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={refresh} />;
  if (entries.length === 0) {
    return <p className="text-gray-500">Aucune donnée pour le moment. Commence par une <Link href="/input" className="text-accent-strong">saisie mensuelle</Link>.</p>;
  }

  return (
    <div className="space-y-10">
      {/* Filtres */}
      <div className="flex flex-wrap gap-3 items-center card p-4">
        <span className="text-sm text-gray-400">Filtrer :</span>
        <select aria-label="Année" value={selYear} onChange={(e) => setSelYear(Number(e.target.value))} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select aria-label="Mois" value={selMonth} onChange={(e) => setSelMonth(e.target.value === ALL_MONTHS ? ALL_MONTHS : Number(e.target.value))} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
          <option value={ALL_MONTHS}>Toute l'année</option>
          {monthOptions.map((m, i) => <option key={m} value={i + 1}>{m}{selYear === CURRENT_YEAR && i + 1 === CURRENT_MONTH ? " (en cours)" : ""}</option>)}
        </select>
        <select aria-label="Catégorie" value={selCategory} onChange={(e) => setSelCategory(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
          <option value="all">Toutes catégories</option>
          {categoryOptions.map((c) => <option key={c} value={c}>{displayCategory(c)}</option>)}
        </select>
        {tagOptions.length > 0 && (
          <select aria-label="Tag" value={selTag} onChange={(e) => setSelTag(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
            <option value="all">Tous les tags</option>
            {tagOptions.map((t) => <option key={t} value={t}>#{t}</option>)}
          </select>
        )}
        {parentGroupOptions.length > 0 && (
          <select aria-label="Regroupement" value={selParentGroup} onChange={(e) => setSelParentGroup(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
            <option value="all">Tous les regroupements</option>
            {parentGroupOptions.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        )}
      </div>

      {/* Focus catégorie */}
      {selCategory !== "all" && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Focus — {displayCategory(selCategory)}</h2>
          <div className="grid grid-cols-2 gap-4">
            <StatTile label={isWholeYear ? `${selYear}` : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`} value={categoryThisPeriod} />
            <StatTile label={isWholeYear ? `${selYear - 1}` : "Même mois, année précédente"} value={categoryLastPeriod} />
          </div>
          <div className="card p-4 overflow-hidden">
            <p className="text-sm text-gray-500 mb-2">Évolution de {displayCategory(selCategory)} dans le temps</p>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={categoryTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis dataKey="label" tick={AXIS_TICK} />
                <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
                <Tooltip content={<MoneyTooltip />} />
                <Line type="linear" dataKey="montant" stroke={GOLD} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Focus tag */}
      {selTag !== "all" && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Focus — #{selTag}</h2>
          <StatTile label={isWholeYear ? `Total ${selYear}` : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`} value={tagThisPeriod} />
          <div className="grid md:grid-cols-2 gap-6">
            <div className="card p-4 overflow-hidden">
              <p className="text-sm text-gray-500 mb-2">Évolution de "#{selTag}" dans le temps</p>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={tagTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="label" tick={AXIS_TICK} />
                  <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
                  <Tooltip content={<MoneyTooltip />} />
                  <Line type="linear" dataKey="montant" stroke={GOLD} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="card p-4 overflow-hidden">
              <p className="text-sm text-gray-500 mb-2">Répartition par catégorie</p>
              <ul className="space-y-2">
                {tagBreakdown.map((r) => (
                  <li key={r.category} className="flex justify-between text-sm border-b border-gray-100 pb-2">
                    <span>{r.category}</span>
                    <Money value={r.amount} />
                  </li>
                ))}
                {tagBreakdown.length === 0 && <li className="text-gray-400 text-sm">Aucune dépense avec ce tag sur la période</li>}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Focus regroupement */}
      {selParentGroup !== "all" && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Focus — {selParentGroup} ({categoriesInParentGroup.join(", ")})</h2>
          <StatTile label={isWholeYear ? `Total ${selYear}` : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`} value={parentGroupThisPeriod} />
          <div className="grid md:grid-cols-2 gap-6">
            <div className="card p-4 overflow-hidden">
              <p className="text-sm text-gray-500 mb-2">Évolution de "{selParentGroup}" dans le temps</p>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={parentGroupTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="label" tick={AXIS_TICK} />
                  <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
                  <Tooltip content={<MoneyTooltip />} />
                  <Line type="linear" dataKey="montant" stroke={GOLD} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="card p-4 overflow-hidden">
              <p className="text-sm text-gray-500 mb-2">Répartition par catégorie</p>
              <ul className="space-y-2">
                {parentGroupBreakdown.map((r) => (
                  <li key={r.category} className="flex justify-between text-sm border-b border-gray-100 pb-2">
                    <span>{r.category}</span>
                    <Money value={r.amount} />
                  </li>
                ))}
                {parentGroupBreakdown.length === 0 && <li className="text-gray-400 text-sm">Aucune dépense dans ce regroupement sur la période</li>}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* Vue mensuelle */}
      {!isWholeYear && (
        <>
          <section aria-label="Le mois en chiffres">
            <PeriodLine label={`${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`} showingCurrent={selYear === CURRENT_YEAR && selMonth === CURRENT_MONTH} onShowCurrent={showCurrentMonth} />
            <KpiRow items={[
              { label: "Revenus", value: current ? current.revenus : null, note: current ? undefined : "mois non saisi" },
              { label: "Dépenses", value: current ? current.depenses : null },
              { label: "Solde net", value: current ? current.net : null, tone: current && current.net < 0 ? "negative" : undefined },
              { label: "Taux d'épargne", value: current?.savingsRate ?? null, isPct: true, note: current && current.savingsRate == null ? (current.revenus <= 0 ? "aucun revenu saisi" : "soldes manquants") : undefined },
            ]} />
            {current && (current.employerEquity > 0 || current.employerEquityIncomplete) && (
              <p className="text-small text-muted mt-3">
                Actions reçues de l'employeur ce mois : <Money value={current.employerEquity} />{current.employerEquityIncomplete && " au moins (valeur à l'acquisition manquante)"} — affichées à part, hors épargne.
              </p>
            )}
          </section>

          <SpendingBars rows={breakdown} />

          <section className="space-y-3">
            <h2 className="text-h2 text-ink">Comparaison avec {MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} {selYear - 1}</h2>
            <div className="card p-4 overflow-hidden">
              {yoyData.length > 0 ? (
                <ChartFrame title="Dépenses par catégorie, d'une année à l'autre" question={`Les 8 postes principaux, ${MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} ${selYear - 1} et ${selYear}`}
                  summary={`${yoyData.filter((r) => r.current > r.previous).length} poste(s) en hausse, ${yoyData.filter((r) => r.current < r.previous).length} en baisse.`}
                  table={{ columns: [{ label: "Catégorie" }, { label: `${selYear - 1}`, numeric: true }, { label: `${selYear}`, numeric: true }], rows: yoyData.map((r) => [displayCategory(r.category), r.previous, r.current]) }}>
                  <ResponsiveContainer width="100%" height={Math.max(240, yoyTop.length * 40)}>
                    <BarChart data={yoyTop} layout="vertical" margin={{ left: 10 }} barGap={2}>
                      <CartesianGrid strokeDasharray="3 3" stroke={GRID} horizontal={false} />
                      <XAxis className={MONEY_AXIS} type="number" tick={AXIS_TICK} tickFormatter={axisEuro} />
                      <YAxis type="category" dataKey="label" tick={AXIS_TICK} width={130} />
                      <Tooltip content={<MoneyTooltip />} cursor={{ fill: CURSOR_FILL }} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="previous" name={`${selYear - 1}`} fill={VIZ[3]} radius={[0, 3, 3, 0]} />
                      <Bar dataKey="current" name={`${selYear}`} fill={VIZ[1]} radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </ChartFrame>
              ) : <p className="text-sm text-muted py-6 text-center">Pas de dépenses à comparer pour {MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} {selYear - 1}.</p>}
            </div>
          </section>
        </>
      )}

      {/* Vue annuelle */}
      {isWholeYear && (
        <>
          <section aria-label="L'année en chiffres">
            <PeriodLine label={`Année ${selYear}`} />
            <KpiRow items={[
              { label: "Épargne de l'année", value: yearSummary.epargne, note: yearSummary.missingMonths.length ? `sur ${yearSummary.monthsWithSavings} mois avec soldes` : undefined },
              { label: "Taux d'épargne moyen", value: yearSummary.savingsRate, isPct: true },
              { label: "Revenus de l'année", value: yearSummary.revenus },
              { label: "Dépenses de l'année", value: yearSummary.depenses },
            ]} />
          </section>

          <section className="space-y-3">
            <h2 className="text-h2 text-ink">Évolution mensuelle — {selYear}</h2>
            <div className="card p-4 overflow-hidden">
              <ChartFrame title="Taux d'épargne" question="Mois par mois et moyenne mobile sur 3 mois" summary="Les mois sans soldes de compte apparaissent comme des trous."
                table={{ columns: [{ label: "Mois" }, { label: "Taux", numeric: true, pct: true }, { label: "Moyenne 3 mois", numeric: true, pct: true }], rows: savingsRateSeries.map((r) => [r.label, r.rate, r.ma3]) }}>
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={savingsRateSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={AXIS_TICK} />
                    <YAxis tick={AXIS_TICK} tickFormatter={(v: number) => `${num(v, 0)} %`} width={48} />
                    <Tooltip content={<MoneyTooltip pctKeys={["rate", "ma3"]} />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="linear" dataKey="rate" stroke={VIZ[3]} dot={{ r: 2 }} name="Taux mensuel" />
                    <Line type="linear" dataKey="ma3" stroke={VIZ[1]} strokeWidth={2} dot={false} name="Moyenne mobile 3 mois" />
                  </LineChart>
                </ResponsiveContainer>
              </ChartFrame>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-h2 text-ink">Épargne cumulée — {selYear} et {selYear - 1}</h2>
            <div className="card p-4 overflow-hidden">
              <ChartFrame title="Épargne cumulée depuis janvier" question={`${selYear} (trait plein) et ${selYear - 1} (pointillés)`} summary="Un mois sans soldes interrompt la courbe."
                table={{ columns: [{ label: "Mois" }, { label: `${selYear}`, numeric: true }, { label: `${selYear - 1}`, numeric: true }], rows: ytdCombined.map((r: any) => [r.label, r[`${selYear}`], r[`${selYear - 1}`]]) }}>
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={ytdCombined}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={AXIS_TICK} />
                    <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
                    <Tooltip content={<MoneyTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="linear" dataKey={`${selYear}`} stroke={VIZ[0]} strokeWidth={2} dot={false} />
                    <Line type="linear" dataKey={`${selYear - 1}`} stroke={VIZ[3]} strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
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
            <p className="text-small text-muted">Une variation est verte quand elle va dans le bon sens pour vous (épargne en hausse, charges en baisse), rouge sinon.</p>
          </div>
          <label className="text-small text-muted flex flex-wrap items-center gap-2">Comparer avec
            <select className="max-w-full text-sm border border-gray-300 rounded-lg px-2.5 py-1.5 bg-surface" value={compareMode} onChange={(e) => setCompareMode(e.target.value as any)}>
              <option value="lastYear">{isWholeYear ? `l'année ${selYear - 1}` : `${MONTH_LABELS[(selMonth as number) - 1].toLowerCase()} ${selYear - 1}`}</option>
              <option value="avg12">la moyenne des 12 mois précédents</option>
            </select>
          </label>
        </div>

        {incomeAllocation.totalRevenus > 0 && (
          <div>
            <p className="text-small text-muted mb-1.5">Où va chaque euro de revenu</p>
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
        {incomeAllocation.totalRevenus <= 0 && <p className="text-small text-muted">Aucun revenu saisi sur la période : les ratios rapportés au revenu ne sont pas calculables.</p>}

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

function PeriodLine({ label, showingCurrent, onShowCurrent }: { label: string; showingCurrent?: boolean; onShowCurrent?: () => void }) {
  const lastComplete = !showingCurrent && onShowCurrent;
  return (
    <p className="text-small text-muted flex flex-wrap items-center gap-2">
      <span className="font-medium text-ink">{label}</span>
      {lastComplete && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-caption">dernier mois complet</span>}
      {showingCurrent && <span className="rounded bg-warning-soft text-warning px-1.5 py-0.5 text-caption">mois en cours, incomplet</span>}
      {lastComplete && <button type="button" onClick={onShowCurrent} className="text-caption text-accent-strong hover:underline">Voir le mois en cours</button>}
    </p>
  );
}

// Répartition des dépenses : barres horizontales triées, 8 postes + « Autres », catégories à 0 masquées par défaut.
// Une seule liste : montant, part du mois et écart à la moyenne des 3 mois précédents.
function SpendingBars({ rows }: { rows: { category: string; amount: number; pct: number; avg3: number | null }[] }) {
  const [showZero, setShowZero] = useState(false);
  const [all, setAll] = useState(false);
  const active = rows.filter((r) => r.amount > 0);
  const zero = rows.filter((r) => r.amount <= 0);
  const top = all ? active : active.slice(0, 8);
  const rest = all ? [] : active.slice(8);
  const others = rest.length ? { category: `Autres (${rest.length})`, amount: rest.reduce((a, r) => a + r.amount, 0), pct: rest.reduce((a, r) => a + r.pct, 0), avg3: null as number | null, others: true } : null;
  const list = [...top, ...(others ? [others] : []), ...(showZero ? zero : [])];
  const max = Math.max(...list.map((r) => r.amount), 1);
  if (!active.length) return <section><h2 className="text-h2 text-ink">Répartition des dépenses</h2><p className="text-small text-muted mt-2">Aucune dépense saisie pour ce mois.</p></section>;
  return (
    <section aria-labelledby="h-spend">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="h-spend" className="text-h2 text-ink">Répartition des dépenses</h2>
        <div className="flex gap-4 text-caption">
          {zero.length > 0 && <label className="flex items-center gap-1.5 text-muted"><input type="checkbox" checked={showZero} onChange={(e) => setShowZero(e.target.checked)} /> Afficher les catégories à 0 ({zero.length})</label>}
        </div>
      </div>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {list.map((r) => {
          const diff = r.avg3 != null ? r.amount - r.avg3 : null;
          return (
            <li key={r.category} className="py-2.5 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(8rem,14rem)_minmax(0,1fr)_7rem_4rem_8rem] gap-x-4 gap-y-1 items-center text-small">
              <span className="truncate text-ink">{"others" in r ? <button type="button" className="text-accent-strong hover:underline" onClick={() => setAll(true)}>{r.category}</button> : displayCategory(r.category)}</span>
              <span className="text-right tabular-nums font-medium sm:order-3"><Money value={r.amount} /></span>
              <span className="col-span-2 sm:col-span-1 sm:order-2 h-2 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
                <span className="block h-full rounded-full" style={{ width: `${(r.amount / max) * 100}%`, background: "others" in r ? UNKNOWN : VIZ[0] }} />
              </span>
              <span className="text-muted tabular-nums sm:order-4 sm:text-right">{formatPct(r.pct, 1)}</span>
              <span className={`tabular-nums text-right sm:order-5 ${diff == null || Math.abs(diff) < 1 ? "text-muted" : diff > 0 ? "text-negative" : "text-positive"}`}>
                {diff == null ? <span className="text-caption">—<span className="sr-only">pas de moyenne</span></span> : Math.abs(diff) < 1 ? <span className="text-caption">comme d'habitude</span> : <>{diff > 0 ? "+" : "−"}<Money value={Math.abs(diff)} digits={0} /> <span className="text-caption text-muted">vs moy. 3 mois</span></>}
              </span>
            </li>
          );
        })}
      </ul>
      {all && active.length > 8 && <button type="button" className="mt-2 text-caption text-muted hover:text-ink" onClick={() => setAll(false)}>Regrouper les petits postes</button>}
    </section>
  );
}

// Un ratio : valeur, statut selon des seuils documentés, variation colorée selon qu'elle est favorable.
function RatioRow({ def, value, compare, compareLabel, housingApplicable, hasIncome, overrides }: {
  def: RatioDef; value: number | null; compare: number | null; compareLabel: string; housingApplicable: boolean; hasIncome: boolean;
  overrides?: Preferences["ratioThresholds"];
}) {
  const b = def.isPct ? benchmarkOf(def.key, overrides) : null;
  const notApplicable = def.key === "housingRatio" && hasIncome && !housingApplicable;
  const judgment = def.isPct && !notApplicable ? judgeRatio(def.key, value, overrides) : null;
  const delta = value != null && compare != null ? value - compare : null;
  const significant = delta != null && Math.abs(delta) >= (def.isPct ? 0.05 : 1);
  const favorable = delta != null ? (def.higherIsBetter ? delta > 0 : delta < 0) : null;
  const tip = def.help + (b ? ` Seuils : sain si ${b.direction === "high" ? "≥" : "≤"} ${b.good} %, critique si ${b.direction === "high" ? "<" : ">"} ${b.warning} % (réglables ci-dessous).` : "");
  const why = notApplicable ? "aucune dépense de logement saisie" : !hasIncome && def.isPct ? "aucun revenu sur la période" : def.key === "savingsRate" || def.key === "avgSavings" ? "soldes de compte manquants" : "non calculable";
  return (
    <div className="py-2.5 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 items-baseline">
      <dt className="text-small text-gray-700 flex items-center gap-1.5 min-w-0">{def.label}<InfoTip text={tip} />
        {judgment && <span className={`ml-1 text-caption px-1.5 py-0.5 rounded ${JUDGMENT_STYLE[judgment].className}`}>{JUDGMENT_STYLE[judgment].label}</span>}
      </dt>
      <dd className="text-right">
        <span className="text-body font-semibold tabular-nums text-ink">
          {notApplicable ? <span className="text-muted font-normal">Non applicable</span> : value == null ? <span className="text-muted font-normal">—</span> : def.isPct ? formatPct(value, 1) : <Money value={value} digits={0} />}
        </span>
        {(value == null || notApplicable) && <span className="block text-caption text-muted">{why}</span>}
        {significant && !notApplicable && (
          <span className={`block text-caption tabular-nums ${favorable ? "text-positive" : "text-negative"}`}>
            <span aria-hidden="true">{delta! > 0 ? "↑" : "↓"} </span>{def.isPct ? formatPt(delta!) : <>{delta! > 0 ? "+" : "−"}<Money value={Math.abs(delta!)} digits={0} /></>} <span className="text-muted">{compareLabel}</span>
            <span className="sr-only">{favorable ? " (favorable)" : " (défavorable)"}</span>
          </span>
        )}
      </dd>
    </div>
  );
}

function ThresholdEditor({ prefs, update }: { prefs: Preferences; update: (p: Preferences) => void }) {
  const keys: { key: RatioKey; label: string }[] = [
    { key: "savingsRate", label: "Taux d'épargne" }, { key: "investmentRate", label: "Taux d'investissement" },
    { key: "fixedToIncome", label: "Charges fixes / revenus" }, { key: "variableToIncome", label: "Charges variables / revenus" }, { key: "housingRatio", label: "Ratio logement" },
  ];
  const cur = prefs.ratioThresholds ?? {};
  const set = (k: string, field: "good" | "warning", v: string) => {
    const b = benchmarkOf(k as RatioKey, cur)!;
    const n = Number(v.replace(",", "."));
    if (!Number.isFinite(n)) return;
    update({ ratioThresholds: { ...cur, [k]: { good: b.good, warning: b.warning, [field]: n } } });
  };
  return (
    <details className="text-small">
      <summary className="cursor-pointer text-muted hover:text-ink">Seuils des statuts (Sain · À surveiller · Critique)</summary>
      <p className="text-caption text-muted mt-2">Repères généraux de finances personnelles, pas un conseil. Pour un ratio où « plus haut est mieux », sain au-dessus du premier seuil et critique sous le second ; l'inverse sinon.</p>
      <table className="mt-2 text-small">
        <thead><tr className="text-caption text-muted"><th className="text-left font-normal pr-4 py-1">Ratio</th><th className="font-normal px-2">Sain</th><th className="font-normal px-2">Critique</th></tr></thead>
        <tbody>
          {keys.map((k) => { const b = benchmarkOf(k.key, cur)!; return (
            <tr key={k.key}>
              <td className="pr-4 py-1">{k.label} <span className="text-caption text-muted">({b.direction === "high" ? "plus haut = mieux" : "plus bas = mieux"})</span></td>
              <td className="px-2"><label className="sr-only" htmlFor={`g-${k.key}`}>Seuil sain {k.label}</label><input id={`g-${k.key}`} inputMode="decimal" defaultValue={String(b.good)} onBlur={(e) => set(k.key, "good", e.target.value)} className="w-16 text-right border border-gray-300 rounded px-1.5 py-0.5" /> %</td>
              <td className="px-2"><label className="sr-only" htmlFor={`w-${k.key}`}>Seuil critique {k.label}</label><input id={`w-${k.key}`} inputMode="decimal" defaultValue={String(b.warning)} onBlur={(e) => set(k.key, "warning", e.target.value)} className="w-16 text-right border border-gray-300 rounded px-1.5 py-0.5" /> %</td>
            </tr>
          ); })}
        </tbody>
      </table>
    </details>
  );
}
