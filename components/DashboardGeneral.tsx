"use client";

import { num } from "@/lib/format";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ResponsiveContainer, AreaChart, Area, YAxis, BarChart, Bar, XAxis, Tooltip, Legend } from "recharts";
import ValuationSwitch from "@/components/wealth/ValuationSwitch";
import { formatPct, formatPctSmart, axisEuro } from "@/lib/format";
import { Money } from "@/components/BlurToggle";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import PageHeader from "@/components/ui/PageHeader";
import { wealthChange, wealthStatus } from "@/lib/wealthKpi";
import { PrimaryKpi, KpiRow } from "@/components/ui/Kpi";
import Button, { buttonClass } from "@/components/ui/Button";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/categories";
import { computeWealthEvolution } from "@/lib/wealth";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePreferences } from "@/lib/usePreferences";
import { useInsightsAndReview } from "@/lib/useInsightsAndReview";
import { computeBudgetRows, budgetTotals, detectRecurring } from "@/lib/budget";
import { savingsSummary } from "@/lib/aggregate";
import { VALUATION_LABEL } from "@/lib/metrics";
import { savingsRateTrendInsight, expenseConcentrationInsight, cashflowStreakInsight, Insight } from "@/lib/insights";
import { INK, GOLD, SLATE, NEGATIVE, CAUTION, VIZ, CURSOR_FILL } from "@/lib/theme";

type Goal = { id: string; name: string; targetAmount: number };

// Modules disponibles sur la Vue d'ensemble (affichables / masquables / réordonnables)
const WIDGETS: { id: string; label: string }[] = [
  { id: "plan", label: "Plan du mois" },
  { id: "savings", label: "Épargne" },
  { id: "cashflow", label: "Revenus et dépenses (6 mois)" },
  { id: "wealthTrend", label: "Tendance du patrimoine (12 mois)" },
  { id: "goal", label: "Objectif principal" },
  { id: "attention", label: "Points d'attention" },
  { id: "recurring", label: "Charges récurrentes" },
];
const MAX_VISIBLE = 6; // au plus 6 cartes sur la Vue d'ensemble
const DEFAULT_LAYOUT = WIDGETS.map((w) => ({ id: w.id, visible: w.id !== "recurring" }));

const now = new Date();
const CY = now.getFullYear(), CM = now.getMonth() + 1;
const PM = CM === 1 ? 12 : CM - 1, PY = CM === 1 ? CY - 1 : CY;

export default function DashboardGeneral() {
  const s = useWealthSnapshot();
  const { prefs, ready: prefsReady, update } = usePreferences();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [customizing, setCustomizing] = useState(false);
  const signals = useInsightsAndReview(s, prefs, prefsReady);
  useEffect(() => { fetch("/api/goals").then((r) => (r.ok ? r.json() : [])).then(setGoals).catch(() => {}); }, []);

  // Mise en page : préférences enregistrées + nouveaux modules éventuels ajoutés à la fin
  const layout = useMemo(() => {
    const saved = (prefs.dashboard ?? []).filter((l) => WIDGETS.some((w) => w.id === l.id));
    const missing = DEFAULT_LAYOUT.filter((d) => !saved.some((l) => l.id === d.id));
    const merged = saved.length ? [...saved, ...missing.map((m) => ({ ...m, visible: m.visible && saved.filter((x) => x.visible).length < MAX_VISIBLE }))] : DEFAULT_LAYOUT;
    let n = 0;
    return merged.map((l) => (l.visible && ++n > MAX_VISIBLE ? { ...l, visible: false } : l));
  }, [prefs.dashboard]);
  const [kpiCurrent, setKpiCurrent] = useState(false);

  const current = s.monthTotals.find((t) => t.year === CY && t.month === CM);
  const lastClosed = s.monthTotals.find((t) => t.year === PY && t.month === PM);
  const last12 = useMemo(() => s.monthTotals.slice(-12), [s.monthTotals]);
  const savings12 = useMemo(() => savingsSummary(last12), [last12]);
  const budgetRows = useMemo(() => computeBudgetRows(s.entries, s.categories, CY, CM), [s.entries, s.categories]);
  const plan = useMemo(() => budgetTotals(budgetRows), [budgetRows]);
  const recurring = useMemo(() => detectRecurring(s.entries, PY, PM).filter((r) => !(prefs.nonRecurring ?? []).includes(`${r.group}::${r.name}`)), [s.entries, prefs.nonRecurring]);
  // Tendance : patrimoine net en fin de mois, MÊME définition que l'indicateur principal (snapshot.netWorthAt).
  // Mois sans solde saisi = trou dans la courbe, jamais zéro.
  const wealthSeries = useMemo(() => {
    if (s.loading) return [];
    const ref = s.referenceDate as Date;
    return Array.from({ length: 12 }, (_, k) => {
      const d = new Date(ref.getFullYear(), ref.getMonth() - 11 + k, 1);
      const v = s.netWorthAt(d.getFullYear(), d.getMonth() + 1);
      return { label: `${MONTH_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, total: v.value,
        status: v.value == null ? "Solde de fin de mois non saisi" : !v.complete ? "Prix manquants à cette date" : undefined };
    });
  }, [s.loading, s.referenceDate, s.netWorthAt]);
  const cashflow = useMemo(() => Array.from({ length: 6 }, (_, k) => {
    const d = new Date(CY, CM - 6 + k, 1), y = d.getFullYear(), m = d.getMonth() + 1;
    const t = s.monthTotals.find((x) => x.year === y && x.month === m);
    return { label: MONTH_SHORT[m - 1], Revenus: t ? t.revenus : null, Dépenses: t ? t.depenses : null,
      status: !t ? "Mois non saisi" : y === CY && m === CM ? "Mois en cours, incomplet" : undefined };
  }), [s.monthTotals]);
  const insights: Insight[] = useMemo(() => {
    const rows = s.entries.filter((e) => e.year === PY && e.month === PM && (e.group === "fixes" || e.group === "variables"));
    return [
      savingsRateTrendInsight(s.monthTotals),
      expenseConcentrationInsight(rows.map((r) => ({ category: r.category, amount: r.amount })), lastClosed?.depenses ?? 0),
      cashflowStreakInsight(s.monthTotals),
    ].filter((i): i is Insight => i !== null);
  }, [s.entries, s.monthTotals, lastClosed]);

  // Parcours de démarrage
  const steps = [
    { done: s.categories.some((c) => c.group === "fixes" || c.group === "variables"), label: "Créer vos catégories de revenus et de dépenses", href: "/input" },
    { done: s.balances.some((b: any) => b.endBalance != null), label: "Renseigner le solde de votre compte", href: "/input" },
    { done: s.monthTotals.some((t) => t.revenus > 0 && t.hasBalances), label: "Compléter votre premier mois", href: "/input" },
    { done: s.categories.some((c) => c.monthlyBudget != null), label: "Fixer vos budgets du mois", href: "/budget" },
  ];
  const stepsDone = steps.filter((x) => x.done).length;

  if (s.loading || !prefsReady) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;

  const mainGoal = goals[0];
  const goalPct = mainGoal && mainGoal.targetAmount > 0 ? Math.min((s.grossAssets / mainGoal.targetAmount) * 100, 100) : 0;
  // Date d'atteinte au rythme actuel (épargne mensuelle moyenne des mois avec soldes)
  const goalEta = (() => {
    if (!mainGoal) return null;
    const left = mainGoal.targetAmount - s.grossAssets;
    if (left <= 0) return "atteint";
    const pace = savings12.avgMonthlySavings;
    if (pace == null || pace <= 0) return "hors d'atteinte au rythme actuel";
    const d = new Date(CY, CM - 1 + Math.ceil(left / pace), 1);
    return `vers ${MONTH_LABELS[d.getMonth()].toLowerCase()} ${d.getFullYear()} au rythme actuel`;
  })();

  // Rangée d'indicateurs : UNE période (dernier mois complet par défaut), libellée une fois
  const kpiMonth = kpiCurrent ? current : lastClosed;
  const kpiY = kpiCurrent ? CY : PY, kpiM = kpiCurrent ? CM : PM;
  const missingBalances = (() => {
    const b = s.balances.find((x: any) => x.year === kpiY && x.month === kpiM);
    const pd = new Date(kpiY, kpiM - 2, 1);
    const pb = s.balances.find((x: any) => x.year === pd.getFullYear() && x.month === pd.getMonth() + 1);
    return (b?.startBalance == null && pb?.endBalance == null ? 1 : 0) + (b?.endBalance == null ? 1 : 0);
  })();
  const rateNote = !kpiMonth ? "mois non saisi" : kpiMonth.savingsRate != null ? undefined
    : kpiMonth.revenus <= 0 ? "indisponible – aucun revenu saisi"
    : <>indisponible – {missingBalances} solde{missingBalances > 1 ? "s" : ""} manquant{missingBalances > 1 ? "s" : ""} · <Link href="/input" className="text-accent-strong hover:underline">Compléter la saisie</Link></>;

  const planPct = plan.totalBudget > 0 ? (plan.actualBudgeted / plan.totalBudget) * 100 : null;
  const planColor = planPct == null ? INK : planPct > 100 ? NEGATIVE : planPct >= 90 ? CAUTION : INK;
  const knownWealth = wealthSeries.filter((w) => w.total != null) as { label: string; total: number }[];
  const attention = signals.insights.slice(0, 3);

  const render: Record<string, () => React.ReactNode> = {
    plan: () => (
      <Widget title={`Plan de ${MONTH_LABELS[CM - 1].toLowerCase()}`} badge="mois en cours" href="/budget" linkLabel="Ouvrir le budget">
        {plan.totalBudget > 0 ? (
          <>
            <p className="text-2xl font-semibold tabular-nums text-ink">
              {plan.remaining < 0 ? "−" : ""}<Money value={Math.abs(plan.remaining)} />
            </p>
            <p className="text-xs text-muted">{plan.remaining < 0 ? "de dépassement" : "restant à dépenser"} sur <Money value={plan.totalBudget} /> budgétés</p>
            <div className="flex items-center gap-2 mt-3">
              <div className="relative flex-1 h-1.5 bg-gray-100 rounded-full" aria-hidden="true">
                <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(planPct ?? 0, 100)}%`, background: planColor }} />
              </div>
              <span className={`text-caption tabular-nums ${planPct != null && planPct > 100 ? "text-negative" : "text-muted"}`}>{formatPctSmart(planPct ?? 0, 0)}</span>
            </div>
            {plan.overCount > 0 && <p className="text-xs text-negative mt-2">{plan.overCount} catégorie{plan.overCount > 1 ? "s" : ""} au-delà du budget</p>}
          </>
        ) : <p className="text-sm text-muted">Aucun budget défini pour ce mois. <Link href="/budget" className="text-accent-strong hover:underline">Fixer un budget</Link></p>}
      </Widget>
    ),
    savings: () => (
      <Widget title="Épargne" badge={MONTH_SHORT[PM - 1] + " " + PY} href="/budget/analyse" linkLabel="Analyser">
        <p className="text-2xl font-semibold tabular-nums">{lastClosed?.epargne != null ? <Money value={lastClosed.epargne} /> : <span className="text-muted font-normal text-lg">Non disponible</span>}</p>
        <p className="text-xs text-muted">
          {lastClosed?.epargne != null
            ? (lastClosed.savingsRate != null ? `${formatPct(lastClosed.savingsRate, 1)} des revenus` : "taux non calculable : aucun revenu saisi")
            : lastClosed ? "soldes de compte manquants" : "mois non saisi"}
        </p>
        <p className="text-xs text-muted mt-3">
          Moyenne sur 12 mois : {savings12.avgMonthlySavings != null ? <Money value={savings12.avgMonthlySavings} digits={0} /> : "non disponible"}
          {savings12.missingMonths.length > 0 && ` (${savings12.monthsWithSavings} mois avec soldes)`}
        </p>
        {lastClosed && lastClosed.employerEquity > 0 && (
          <p className="text-xs text-muted mt-1">+ actions reçues de l'employeur : <Money value={lastClosed.employerEquity} digits={0} /> (hors épargne)</p>
        )}
      </Widget>
    ),
    cashflow: () => (
      <Widget title="Revenus et dépenses" badge="6 mois" href="/budget/analyse" linkLabel="Historique">
        {cashflow.some((c) => c.Revenus != null) ? (
          <>
            <p className="sr-only">{chartSummaryFlows(cashflow)}</p>
            <ResponsiveContainer width="100%" height={150}>
              <BarChart data={cashflow} barGap={2} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: SLATE }} tickLine={false} axisLine={false} />
                <YAxis className={MONEY_AXIS} tick={{ fontSize: 10, fill: SLATE }} tickFormatter={axisEuro} width={44} tickLine={false} axisLine={false} tickCount={3} />
                <Tooltip content={<MoneyTooltip statusKey="status" />} cursor={{ fill: CURSOR_FILL }} />
                <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Revenus" fill={VIZ[0]} radius={[2, 2, 0, 0]} />
                <Bar dataKey="Dépenses" fill={VIZ[1]} radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            {cashflow.some((c) => c.status) && <p className="text-caption text-muted">{cashflow.filter((c) => c.status === "Mois non saisi").length ? "Mois sans barre : non saisi. " : ""}{MONTH_SHORT[CM - 1]} : mois en cours, incomplet.</p>}
          </>
        ) : <p className="text-sm text-muted">Pas encore de mois saisi.</p>}
      </Widget>
    ),
    wealthTrend: () => (
      <Widget title="Tendance du patrimoine" badge="12 mois" href="/patrimoine" linkLabel="Détail">
        {knownWealth.length > 1 ? (
          <>
            <p className="text-xs text-muted tabular-nums">
              {knownWealth[0].label} : <Money value={knownWealth[0].total} digits={0} /> → {knownWealth[knownWealth.length - 1].label} : <Money value={knownWealth[knownWealth.length - 1].total} digits={0} />
            </p>
            <p className="sr-only">{chartSummaryWealth(wealthSeries)}</p>
            <ResponsiveContainer width="100%" height={120}>
              <AreaChart data={wealthSeries} margin={{ top: 6, right: 0, left: 0, bottom: 0 }}>
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: SLATE }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis className={MONEY_AXIS} tick={{ fontSize: 10, fill: SLATE }} tickFormatter={axisEuro} width={64} tickLine={false} axisLine={false} domain={["dataMin", "dataMax"]} tickCount={3} />
                <Tooltip content={<MoneyTooltip statusKey="status" />} />
                <Area type="linear" dataKey="total" name="Patrimoine net" stroke={GOLD} fill={GOLD} fillOpacity={0.12} strokeWidth={1.75} connectNulls={false} />
              </AreaChart>
            </ResponsiveContainer>
            {wealthSeries.some((w) => w.total == null) && <p className="text-caption text-muted">Trous : solde de fin de mois non saisi.</p>}
          </>
        ) : <p className="text-sm text-muted">Pas encore assez d'historique.</p>}
      </Widget>
    ),
    goal: () => (
      <Widget title="Objectif principal" href="/projeter" linkLabel="Objectifs">
        {mainGoal ? (
          <>
            <p className="font-medium text-ink">{mainGoal.name}</p>
            <p className="text-xs text-muted tabular-nums mt-0.5">{formatPctSmart(goalPct, 0)} · <Money value={s.grossAssets} digits={0} /> sur <Money value={mainGoal.targetAmount} digits={0} /></p>
            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mt-3" aria-hidden="true"><div className="h-full bg-accent-strong" style={{ width: `${goalPct}%` }} /></div>
            {goalEta && <p className="text-xs text-muted mt-2">{goalEta === "atteint" ? "Objectif atteint." : `Atteint ${goalEta}.`}</p>}
          </>
        ) : <p className="text-sm text-muted">Aucun objectif défini. <Link href="/projeter" className="text-accent-strong hover:underline">Créer un objectif</Link></p>}
      </Widget>
    ),
    attention: () => (
      <Widget title="Points d'attention" href="/dashboard/signaux" linkLabel={signals.insights.length > 3 ? `Tous (${signals.insights.length})` : "Signaux"}>
        {attention.length === 0 ? <p className="text-sm text-muted">Rien à signaler selon vos règles.</p> : (
          <ul className="space-y-2.5">
            {attention.map((i) => (
              <li key={`${i.ruleKey}:${i.subjectKey}`} className="flex items-start gap-2 text-sm">
                <SeverityIcon severity={i.severity} />
                <Link href={i.href} className="text-gray-700 hover:text-ink hover:underline underline-offset-2">{i.title}</Link>
              </li>
            ))}
          </ul>
        )}
      </Widget>
    ),
    recurring: () => (
      <Widget title="Charges récurrentes" href="/budget/recurrents" linkLabel="Détail">
        {recurring.length ? (
          <>
            <p className="text-2xl font-semibold tabular-nums"><Money value={recurring.reduce((x, r) => x + r.typical, 0)} /></p>
            <p className="text-xs text-muted">par mois · {recurring.length} charge{recurring.length > 1 ? "s" : ""} détectée{recurring.length > 1 ? "s" : ""}</p>
          </>
        ) : <p className="text-sm text-muted">Rien de détecté pour l'instant.</p>}
      </Widget>
    ),
  };

  const move = (i: number, d: -1 | 1) => {
    const next = [...layout]; const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    update({ dashboard: next });
  };
  const visibleCount = layout.filter((l) => l.visible).length;

  return (
    <div className="space-y-8">
      <PageHeader title="Vue d'ensemble" subtitle={`${MONTH_LABELS[CM - 1]} ${CY}`}>
        <button type="button" onClick={() => setCustomizing((c) => !c)} aria-expanded={customizing} className="text-small text-muted hover:text-ink underline-offset-2 hover:underline">
          {customizing ? "Terminer" : "Personnaliser"}
        </button>
      </PageHeader>

      {stepsDone < steps.length && !prefs.onboardingDismissed && (
        <section className="card p-5" aria-label="Premiers pas">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-semibold">Premiers pas</h2>
              <p className="text-sm text-muted">{stepsDone} étape{stepsDone > 1 ? "s" : ""} sur {steps.length}</p>
            </div>
            <Button variant="ghost" onClick={() => update({ onboardingDismissed: true })}>Masquer</Button>
          </div>
          <ol className="mt-4 space-y-2">
            {steps.map((st, i) => (
              <li key={i} className="flex items-center gap-3 text-sm">
                <span aria-hidden="true" className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] ${st.done ? "bg-positive text-white" : "border border-gray-300 text-muted"}`}>{st.done ? "✓" : i + 1}</span>
                {st.done ? <span className="text-muted line-through">{st.label}</span> : <Link href={st.href} className="text-ink hover:text-accent-strong underline-offset-2 hover:underline">{st.label}</Link>}
                <span className="sr-only">{st.done ? "(fait)" : "(à faire)"}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-label="Patrimoine net">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <PrimaryKpi label={`Patrimoine net${s.includeUnvested && s.employer.unvestedValue > 0 ? " · lots non acquis inclus" : ""}`} value={s.totalWealth} change={wealthChange(s)} status={wealthStatus(s)}
            note={<>{s.valuationBasis === "cost" ? "Investissements au prix d'acquisition" : "Investissements en valeur de marché"}{s.liquidAsOf && ` · liquidités au ${new Date(s.liquidAsOf.year, s.liquidAsOf.month, 0).toLocaleDateString("fr-BE")}`} · <Link href="/patrimoine" className="hover:text-ink underline-offset-2 hover:underline">Composition</Link></>} />
          <ValuationSwitch basis={s.valuationBasis} size="sm" />
        </div>

        <div className="border-t border-line pt-4 mt-5">
          <div className="flex flex-wrap items-center gap-2 text-small">
            <span className="font-medium text-ink">{MONTH_LABELS[kpiM - 1]} {kpiY}</span>
            <span className={`rounded px-1.5 py-0.5 text-caption ${kpiCurrent ? "bg-warning-soft text-warning" : "bg-gray-100 text-gray-600"}`}>{kpiCurrent ? "mois en cours, incomplet" : "dernier mois complet"}</span>
            <button type="button" className="text-caption text-accent-strong hover:underline" onClick={() => setKpiCurrent((v) => !v)}>
              {kpiCurrent ? "Revenir au dernier mois complet" : "Voir le mois en cours"}
            </button>
          </div>
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 mt-3">
            <Kpi label="Revenus" value={kpiMonth ? kpiMonth.revenus : null} note={!kpiMonth ? "mois non saisi" : undefined} />
            <Kpi label="Dépenses" value={kpiMonth ? kpiMonth.depenses : null} />
            <Kpi label="Taux d'épargne" value={kpiMonth?.savingsRate ?? null} pct note={rateNote} />
            <Kpi label="Liquidités" value={s.liquidBalance} badge={s.liquidAsOf ? `fin ${MONTH_SHORT[s.liquidAsOf.month - 1]}` : undefined} note={s.liquidBalance == null ? "aucun solde saisi" : undefined} />
          </dl>
        </div>
      </section>

      {signals.lastReview && (
        <Link href={`/dashboard/revues?mois=${signals.lastReview.year}-${String(signals.lastReview.month).padStart(2, "0")}`}
          className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-small hover:bg-gray-50">
          <span className="text-ink">Votre bilan de {MONTH_LABELS[signals.lastReview.month - 1].toLowerCase()} est prêt</span>
          <span className="text-accent-strong whitespace-nowrap">Lire →</span>
        </Link>
      )}

      {customizing && (
        <section className="card p-5" aria-label="Personnaliser la vue d'ensemble">
          <h2 className="font-semibold text-sm">Modules affichés</h2>
          <p className="text-caption text-muted mb-3">{visibleCount} sur {MAX_VISIBLE} au maximum.</p>
          <ul className="divide-y divide-line">
            {layout.map((l, i) => {
              const w = WIDGETS.find((x) => x.id === l.id)!;
              const blocked = !l.visible && visibleCount >= MAX_VISIBLE;
              return (
                <li key={l.id} className="flex items-center justify-between py-2 gap-3">
                  <label className={`flex items-center gap-2 text-sm ${blocked ? "text-muted" : ""}`}>
                    <input type="checkbox" checked={l.visible} disabled={blocked} className="accent-[var(--accent)] w-4 h-4"
                      onChange={() => update({ dashboard: layout.map((x) => (x.id === l.id ? { ...x, visible: !x.visible } : x)) })} />
                    {w.label}{blocked && <span className="text-caption"> (masquez un module pour l'afficher)</span>}
                  </label>
                  <span className="flex gap-1">
                    <Button variant="ghost" aria-label={`Monter ${w.label}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</Button>
                    <Button variant="ghost" aria-label={`Descendre ${w.label}`} disabled={i === layout.length - 1} onClick={() => move(i, 1)}>↓</Button>
                  </span>
                </li>
              );
            })}
          </ul>
          <Button variant="ghost" className="mt-3" onClick={() => update({ dashboard: DEFAULT_LAYOUT })}>Rétablir la disposition par défaut</Button>
        </section>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {layout.filter((l) => l.visible).map((l) => {
          const node = render[l.id]?.();
          return node ? <div key={l.id}>{node}</div> : null;
        })}
      </div>
    </div>
  );
}

function Kpi({ label, value, pct, note, badge }: { label: string; value: number | null; pct?: boolean; note?: React.ReactNode; badge?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-muted flex items-center gap-1.5">{label}{badge && <span className="rounded bg-gray-100 px-1 text-[11px] text-gray-600">{badge}</span>}</dt>
      <dd className="text-base font-semibold tabular-nums mt-0.5 text-ink">
        {value == null ? <span className="text-muted font-normal">—<span className="sr-only">non disponible</span></span> : pct ? formatPct(value, 1) : <Money value={value} />}
      </dd>
      {note && <p className="text-caption text-muted mt-0.5">{note}</p>}
    </div>
  );
}

const SEV_LABEL = { info: "Information", attention: "Attention", action: "Action requise" } as const;
function SeverityIcon({ severity }: { severity: "info" | "attention" | "action" }) {
  const cls = severity === "action" ? "text-negative" : severity === "attention" ? "text-caution" : "text-info";
  return (
    <span className={`mt-0.5 shrink-0 ${cls}`} title={SEV_LABEL[severity]}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        {severity === "info" ? <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>
          : severity === "attention" ? <><path d="M12 3l9.5 17h-19z" /><path d="M12 10v4M12 17h.01" /></>
          : <><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16h.01" /></>}
      </svg>
      <span className="sr-only">{SEV_LABEL[severity]} :</span>
    </span>
  );
}

function Widget({ title, href, linkLabel, badge, children }: { title: string; href?: string; linkLabel?: string; badge?: string; children: React.ReactNode }) {
  return (
    <div className="card p-5 h-full flex flex-col">
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="min-w-0 text-sm font-medium text-muted flex flex-wrap items-center gap-x-1.5 gap-y-1">{title}{badge && <span className="whitespace-nowrap rounded bg-gray-100 px-1.5 text-[11px] font-normal text-gray-600">{badge}</span>}</h2>
        {href && <Link href={href} className="text-xs text-accent-strong hover:underline underline-offset-2 whitespace-nowrap">{linkLabel} →</Link>}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}

// Résumés textuels des mini-graphiques (alternative pour lecteurs d'écran).
// Ils décrivent la tendance sans montant : rien à masquer en mode confidentialité.
function chartSummaryFlows(rows: { label: string; Revenus: number | null; Dépenses: number | null }[]) {
  const known = rows.filter((r) => r.Revenus != null);
  const deficit = known.filter((r) => (r.Dépenses ?? 0) > (r.Revenus ?? 0)).map((r) => r.label);
  return `Revenus et dépenses sur ${rows.length} mois (${known.length} mois saisis). ${deficit.length ? `Dépenses supérieures aux revenus en ${deficit.join(", ")}.` : "Revenus supérieurs aux dépenses chaque mois saisi."}`;
}
function chartSummaryWealth(rows: { label: string; total: number | null }[]) {
  const known = rows.filter((r) => r.total != null) as { label: string; total: number }[];
  const first = known[0], last = known[known.length - 1];
  const dir = last.total > first.total ? "en hausse" : last.total < first.total ? "en baisse" : "stable";
  return `Patrimoine net ${dir} entre ${first.label} et ${last.label} (${known.length} mois avec solde sur ${rows.length}).`;
}
