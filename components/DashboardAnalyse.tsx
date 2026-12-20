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
  Entry, computeMonthTotals, topExpenses, expensesByCategory, yoyByCategory,
  movingAverage, ytdCumulative, yearTotals, capToCurrentMonth, Balance, sum,
} from "@/lib/aggregate";
import { computeRatios, judgeRatio, computeIncomeAllocation } from "@/lib/ratios";
import { CATEGORICAL_PALETTE, SLATE, GOLD, POSITIVE, NEGATIVE, INK, VIZ, UNKNOWN, axisEuro, GRID, AXIS_TICK } from "@/lib/theme";

const TOOLTIP_STYLE = { fontSize: 13, borderRadius: 8, border: "1px solid var(--border)", boxShadow: "0 4px 16px rgba(18,35,63,0.08)" };
const now = new Date();
const CURRENT_YEAR = now.getFullYear();
const CURRENT_MONTH = now.getMonth() + 1;
const ALL_MONTHS = "all";

const RATIO_DEFS: { key: keyof ReturnType<typeof computeRatios>; label: string; isPct: boolean; higherIsBetter: boolean }[] = [
  { key: "savingsRate", label: "Savings Rate", isPct: true, higherIsBetter: true },
  { key: "fixedToIncome", label: "Fixed Expenses / Income", isPct: true, higherIsBetter: false },
  { key: "variableToIncome", label: "Variable Expenses / Income", isPct: true, higherIsBetter: false },
  { key: "investmentRate", label: "Investment Rate", isPct: true, higherIsBetter: true },
  { key: "housingRatio", label: "Housing Ratio", isPct: true, higherIsBetter: false },
  { key: "avgMonthlyIncome", label: "Revenu moyen mensuel", isPct: false, higherIsBetter: true },
  { key: "avgSavings", label: "Épargne moyenne", isPct: false, higherIsBetter: true },
  { key: "avgCostOfLiving", label: "Coût moyen de la vie", isPct: false, higherIsBetter: false },
];

const JUDGMENT_STYLE: Record<string, { label: string; className: string }> = {
  good: { label: "Sain", className: "bg-positive-soft text-positive" },
  neutral: { label: "Correct", className: "bg-cream text-accent-strong" },
  warning: { label: "À surveiller", className: "bg-negative-soft text-negative" },
};

export default function DashboardAnalyse() {
  // Données et calculs : source unique partagée avec les autres pages
  const { loading, error, refresh, entries, categories, transactions, rates, monthTotals } = useWealthSnapshot();

  // Année / mois : période partagée avec les autres pages ; « toute l'année » reste local
  const period = usePeriod();
  const selYear = period.year;
  const [wholeYear, setWholeYear] = useState(false);
  const selMonth: number | "all" = wholeYear ? "all" : period.month;
  const setSelYear = (y: number) => period.setPeriod(y, period.month);
  const setSelMonth = (m: number | "all") => { if (m === "all") setWholeYear(true); else { setWholeYear(false); period.setPeriod(period.year, m); } };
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

  const donutData = useMemo(() => {
    if (isWholeYear) return [];
    const rows = expensesByCategory(entries, selYear, selMonth as number);
    return rows.map((r) => ({ name: r.category, value: r.amount }));
  }, [entries, selYear, selMonth, isWholeYear]);

  const top5 = useMemo(() => isWholeYear ? [] : topExpenses(entries, selYear, selMonth as number, 5), [entries, selYear, selMonth, isWholeYear]);
  const yoyData = useMemo(() => isWholeYear ? [] : yoyByCategory(entries, selYear, selMonth as number), [entries, selYear, selMonth, isWholeYear]);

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

  const incomeAllocation = useMemo(() => {
    const periodTransactions = transactions.filter((t: any) => {
      const d = new Date(t.date);
      return isWholeYear ? d.getFullYear() === selYear : (d.getFullYear() === selYear && d.getMonth() + 1 === selMonth);
    });
    return computeIncomeAllocation(periodMonthTotals, periodTransactions, rates);
  }, [periodMonthTotals, selYear, selMonth, isWholeYear, transactions, rates]);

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
          {monthOptions.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select aria-label="Catégorie" value={selCategory} onChange={(e) => setSelCategory(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-2 text-sm">
          <option value="all">Toutes catégories</option>
          {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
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
          <h2 className="text-lg font-semibold">Focus — {selCategory}</h2>
          <div className="grid grid-cols-2 gap-4">
            <StatTile label={isWholeYear ? `${selYear}` : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`} value={categoryThisPeriod} />
            <StatTile label={isWholeYear ? `${selYear - 1}` : "Même mois, année précédente"} value={categoryLastPeriod} />
          </div>
          <div className="card p-4 overflow-hidden">
            <p className="text-sm text-gray-500 mb-2">Évolution de "{selCategory}" dans le temps</p>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={categoryTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                <XAxis dataKey="label" tick={AXIS_TICK} />
                <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
                <Tooltip content={<MoneyTooltip />} />
                <Line type="monotone" dataKey="montant" stroke={GOLD} strokeWidth={2} dot={false} />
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
                  <Line type="monotone" dataKey="montant" stroke={GOLD} strokeWidth={2} dot={false} />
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
                  <Line type="monotone" dataKey="montant" stroke={GOLD} strokeWidth={2} dot={false} />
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
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatTile label="Solde net du mois" value={current?.net ?? 0} />
            <StatTile label="Taux d'épargne" value={current?.savingsRate ?? null} isCurrency={false} />
            <StatTile label="Revenus" value={current?.revenus ?? 0} />
            <StatTile label="Dépenses" value={current?.depenses ?? 0} />
          </div>
          {current && (current.employerEquity > 0 || current.employerEquityIncomplete) && (
            <p className="text-small text-muted -mt-2">
              Actions reçues de l'employeur ce mois : <Money value={current.employerEquity} />{current.employerEquityIncomplete && " au moins (valeur à l'acquisition manquante)"} — affichées à part, hors épargne.
            </p>
          )}

          <section className="space-y-4">
            <h2 className="text-lg font-semibold">{MONTH_LABELS[(selMonth as number) - 1]} {selYear}</h2>
            <div className="grid md:grid-cols-2 gap-6">
              <div className="card p-4 overflow-hidden">
                <p className="text-sm text-gray-500 mb-2">Répartition des dépenses</p>
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={donutData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} stroke="var(--surface)" strokeWidth={1}>
                      {donutData.map((_, i) => <Cell key={i} fill={CATEGORICAL_PALETTE[i % CATEGORICAL_PALETTE.length]} />)}
                    </Pie>
                    <Tooltip content={<MoneyTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                {/* Légende lisible (et accessible) plutôt que des étiquettes autour de l'anneau */}
                <ul className="mt-3 space-y-1.5 text-sm">
                  {(() => {
                    const total = donutData.reduce((x, d) => x + d.value, 0);
                    return donutData.map((d, i) => (
                      <li key={d.name} className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-2 min-w-0">
                          <span aria-hidden="true" className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: CATEGORICAL_PALETTE[i % CATEGORICAL_PALETTE.length] }} />
                          <span className="truncate text-gray-700">{d.name}</span>
                        </span>
                        <span className="tabular-nums text-muted whitespace-nowrap"><Money value={d.value} /> · {total > 0 ? num(((d.value / total) * 100), 0) : 0} %</span>
                      </li>
                    ));
                  })()}
                </ul>
              </div>
              <div className="card p-4 overflow-hidden">
                <p className="text-sm text-gray-500 mb-2">Top 5 postes de dépense</p>
                <ul className="space-y-2">
                  {top5.map((e, i) => (
                    <li key={i} className="flex justify-between text-sm border-b border-gray-100 pb-2">
                      <span>{e.category}</span>
                      <Money value={e.amount} />
                    </li>
                  ))}
                  {top5.length === 0 && <li className="text-gray-400 text-sm">Aucune dépense saisie</li>}
                </ul>
              </div>
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-lg font-semibold">Comparaison année sur année — {MONTH_LABELS[(selMonth as number) - 1]}</h2>
            <div className="card p-4 overflow-hidden">
              {yoyData.length > 0 ? (
                <ResponsiveContainer width="100%" height={Math.max(280, yoyData.length * 36)}>
                  <BarChart data={yoyData} layout="vertical" margin={{ left: 10 }} barGap={4}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} horizontal={false} />
                    <XAxis className={MONEY_AXIS} type="number" tick={AXIS_TICK} tickFormatter={axisEuro} />
                    <YAxis type="category" dataKey="category" tick={AXIS_TICK} width={120} />
                    <Tooltip content={<MoneyTooltip />} />
                    <Bar dataKey="previous" name={`${selYear - 1}`} fill={SLATE} radius={[0, 3, 3, 0]} />
                    <Bar dataKey="current" name={`${selYear}`} fill={GOLD} radius={[0, 3, 3, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : <p className="text-sm text-gray-400 py-6 text-center">Pas de données à comparer pour {MONTH_LABELS[(selMonth as number) - 1]} l'an dernier.</p>}
            </div>
          </section>
        </>
      )}

      {/* Vue annuelle */}
      {isWholeYear && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatTile label={`Total épargné en ${selYear}`} value={yearSummary.epargne} />
            <StatTile label="Taux d'épargne moyen" value={avgSavingsRateYear} isCurrency={false} />
            <StatTile label="Revenus de l'année" value={yearSummary.revenus} />
            <StatTile label="Dépenses de l'année" value={yearSummary.depenses} />
          </div>

          <section className="space-y-4">
            <h2 className="text-lg font-semibold">Évolution mensuelle — {selYear}</h2>
            <div className="card p-4 overflow-hidden">
              <p className="text-sm text-gray-500 mb-2">Taux d'épargne (%) — moyenne mobile 3 mois</p>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={savingsRateSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="label" tick={AXIS_TICK} />
                  <YAxis tick={AXIS_TICK} tickFormatter={(v: number) => `${v} %`} />
                  <Tooltip content={<MoneyTooltip pctKeys={["rate", "ma3"]} />} />
                  <Line type="monotone" dataKey="rate" stroke={SLATE} dot={false} name="Taux mensuel" />
                  <Line type="monotone" dataKey="ma3" stroke={GOLD} strokeWidth={2} dot={false} name="Moy. mobile 3 mois" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-lg font-semibold">Cumul d'épargne — {selYear} vs {selYear - 1}</h2>
            <p className="text-xs text-gray-400 -mt-3">Épargne réelle cumulée depuis janvier</p>
            <div className="card p-4 overflow-hidden">
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={ytdCombined}>
                  <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
                  <XAxis dataKey="label" tick={AXIS_TICK} />
                  <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} />
                  <Tooltip content={<MoneyTooltip />} />
                  <Line type="monotone" dataKey={`${selYear}`} stroke={INK} strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey={`${selYear - 1}`} stroke={SLATE} strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      )}

      {/* Ratios & indicateurs */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Ratios & indicateurs — {isWholeYear ? selYear : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear}`}</h2>

        {/* Où va chaque euro de revenu — somme toujours à 100% */}
        <div className="card p-5 space-y-3">
          <p className="text-sm text-gray-500">Répartition du revenu — {incomeAllocation.totalRevenus > 0 ? "100%" : "aucun revenu sur la période"}</p>
          {incomeAllocation.totalRevenus > 0 && (
            <>
              <div className="h-6 w-full rounded-full overflow-hidden flex">
                {[
                  { pct: incomeAllocation.fixedPct, color: GROUP_COLORS.fixes },
                  { pct: incomeAllocation.variablePct, color: GROUP_COLORS.variables },
                  { pct: incomeAllocation.investedPct, color: VIZ[7] },
                  { pct: incomeAllocation.cashSavingsPct, color: VIZ[2] },
                  { pct: Math.abs(incomeAllocation.remainderPct), color: UNKNOWN },
                ].filter((s) => s.pct > 0.3).map((s, i) => (
                  <div key={i} style={{ width: `${s.pct}%`, backgroundColor: s.color }} title={`${num(s.pct, 1)}%`} />
                ))}
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600">
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: GROUP_COLORS.fixes }} /> Fixes {num(incomeAllocation.fixedPct, 1)} %</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: GROUP_COLORS.variables }} /> Variables {num(incomeAllocation.variablePct, 1)} %</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: VIZ[7] }} /> Investi {num(incomeAllocation.investedPct, 1)} %</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: VIZ[2] }} /> Épargne cash {num(incomeAllocation.cashSavingsPct, 1)} %</span>
                {Math.abs(incomeAllocation.remainderPct) > 0.3 && (
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: UNKNOWN }} /> Écart {num(incomeAllocation.remainderPct, 1)} %</span>
                )}
              </div>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 min-[400px]:grid-cols-2 md:grid-cols-3 gap-4">
          {RATIO_DEFS.map((r) => {
            const value = ratios[r.key];
            const judgment = r.isPct ? judgeRatio(r.key, value) : null;
            const prevValue = prevYearRatios ? prevYearRatios[r.key] : null;
            const delta = prevValue != null && value != null ? value - prevValue : null;
            const deltaFavorable = delta != null ? (r.higherIsBetter ? delta >= 0 : delta <= 0) : null;
            return (
              <div key={r.key} className="card p-4 overflow-hidden">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-gray-500">{r.label}</p>
                  {judgment && (
                    <span className={`text-xs px-2 py-0.5 rounded ${JUDGMENT_STYLE[judgment].className}`}>
                      {JUDGMENT_STYLE[judgment].label}
                    </span>
                  )}
                </div>
                <p className="text-xl font-semibold mt-1">
                  {value == null ? <span className="text-gray-400">—</span> : r.isPct ? `${num(value, 1)} %` : <Money value={value} />}
                </p>
                {value == null && <p className="text-xs text-gray-500 mt-1">Soldes de compte manquants sur la période</p>}
                {delta != null && Math.abs(delta) > 0.05 && (
                  <p className={`text-xs mt-1 ${deltaFavorable ? "text-positive" : "text-negative"}`}>
                    {delta >= 0 ? "↑" : "↓"} {r.isPct ? `${num(Math.abs(delta), 1)} pt` : <Money value={Math.abs(delta)} />} vs {isWholeYear ? selYear - 1 : `${MONTH_LABELS[(selMonth as number) - 1]} ${selYear - 1}`}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
