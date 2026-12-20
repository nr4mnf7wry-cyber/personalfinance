"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ResponsiveContainer, AreaChart, Area, YAxis, BarChart, Bar, XAxis, Tooltip, Legend } from "recharts";
import { MoneyTooltip, MONEY_AXIS } from "@/components/charts/kit";
import { Kpi, SeverityIcon, Widget, chartSummaryFlows, chartSummaryWealth } from "@/components/dashboard/widgets";
import { Note } from "@/components/help/Help";
import Amount from "@/components/ui/Amount";
import Button, { buttonClass } from "@/components/ui/Button";
import InfoTip from "@/components/ui/InfoTip";
import { PrimaryKpi } from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import ValuationSwitch from "@/components/wealth/ValuationSwitch";
import { getJson } from "@/lib/api";
import { computeBudgetRows, budgetTotals, detectRecurring } from "@/lib/budget/budget";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/budget/categories";
import { savingsSummary } from "@/lib/finance/aggregate";
import { savingsRateTrendInsight, expenseConcentrationInsight, cashflowStreakInsight, Insight } from "@/lib/finance/insights";
import { wealthChange, wealthStatus } from "@/lib/finance/wealthKpi";
import { formatDate, formatPct, formatPctSmart, axisEuro } from "@/lib/format";
import { useInsightsAndReview } from "@/lib/hooks/useInsightsAndReview";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/dashboard";
import { INK, GOLD, SLATE, NEGATIVE, CAUTION, VIZ, CURSOR_FILL } from "@/lib/theme";

type Goal = { id: string; name: string; targetAmount: number };

// Modules disponibles sur la Vue d'ensemble (affichables / masquables / réordonnables)
const WIDGETS: { id: string; label: string }[] = [
  { id: "plan", label: msg("dashboard.dashboardGeneral.plan_du_mois") },
  { id: "savings", label: msg("dashboard.dashboardGeneral.epargne") },
  { id: "cashflow", label: msg("dashboard.dashboardGeneral.revenus_et_depenses_6") },
  { id: "wealthTrend", label: msg("dashboard.dashboardGeneral.tendance_du_patrimoine_12") },
  { id: "goal", label: msg("dashboard.dashboardGeneral.objectif_principal") },
  { id: "attention", label: msg("dashboard.dashboardGeneral.points_d_attention") },
  { id: "recurring", label: msg("dashboard.recurringClient.charges_recurrentes") },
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
  useEffect(() => { getJson("/api/goals", []).then(setGoals).catch(() => {}); }, []);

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
    { done: s.categories.some((c) => c.group === "fixes" || c.group === "variables"), label: msg("dashboard.dashboardGeneral.creer_vos_categories_de"), href: "/input" },
    { done: s.balances.some((b: any) => b.endBalance != null), label: msg("dashboard.dashboardGeneral.renseigner_le_solde_de"), href: "/input" },
    { done: s.monthTotals.some((t) => t.revenus > 0 && t.hasBalances), label: msg("dashboard.dashboardGeneral.completer_votre_premier_mois"), href: "/input" },
    { done: s.categories.some((c) => c.monthlyBudget != null), label: msg("dashboard.dashboardGeneral.fixer_vos_budgets_du"), href: "/budget" },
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
    return `vers ${MONTH_LABELS[d.getMonth()].toLowerCase()} ${d.getFullYear()}`;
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
    : <>indisponible – {missingBalances} solde{missingBalances > 1 ? "s" : ""} manquant{missingBalances > 1 ? "s" : ""} · <Link href="/input" className="text-accent-strong hover:underline">{msg("dashboard.patrimoineEnsemble.completer_la_saisie")}</Link></>;

  const planPct = plan.totalBudget > 0 ? (plan.actualBudgeted / plan.totalBudget) * 100 : null;
  const planColor = planPct == null ? INK : planPct > 100 ? NEGATIVE : planPct >= 90 ? CAUTION : INK;
  const knownWealth = wealthSeries.filter((w) => w.total != null) as { label: string; total: number }[];
  const attention = signals.insights.slice(0, 3);

  const render: Record<string, () => React.ReactNode> = {
    plan: () => (
      <Widget title={`Plan de ${MONTH_LABELS[CM - 1].toLowerCase()}`} badge={msg("dashboard.dashboardGeneral.mois_en_cours")} href="/budget" linkLabel={msg("dashboard.dashboardGeneral.ouvrir_le_budget")}>
        {plan.totalBudget > 0 ? (
          <>
            <p className="text-2xl font-semibold tabular-nums text-ink">
              {plan.remaining < 0 ? "−" : ""}<Amount value={Math.abs(plan.remaining)} />
            </p>
            <p className="text-xs text-muted">{plan.remaining < 0 ? "dépassement" : "restant"} · budget <Amount value={plan.totalBudget} digits={0} /></p>
            <div className="flex items-center gap-2 mt-3">
              <div className="relative flex-1 h-1.5 bg-gray-100 rounded-full" aria-hidden="true">
                <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(planPct ?? 0, 100)}%`, background: planColor }} />
              </div>
              <span className={`text-caption tabular-nums ${planPct != null && planPct > 100 ? "text-negative" : "text-muted"}`}>{formatPctSmart(planPct ?? 0, 0)}</span>
            </div>
          </>
        ) : <p className="text-small text-muted">{msg("dashboard.dashboardGeneral.aucun_budget_defini_pour")}<Link href="/budget" className="text-accent-strong hover:underline">{msg("dashboard.dashboardGeneral.fixer_un_budget")}</Link></p>}
      </Widget>
    ),
    savings: () => (
      <Widget title={msg("dashboard.dashboardGeneral.epargne")} badge={MONTH_SHORT[PM - 1] + " " + PY} href="/budget/analyse" linkLabel={msg("dashboard.dashboardGeneral.analyser")}>
        <p className="text-2xl font-semibold tabular-nums">{lastClosed?.epargne != null ? <Amount value={lastClosed.epargne} /> : <span className="text-muted font-normal text-lg">{msg("dashboard.kpi.non_disponible")}</span>}</p>
        <p className="text-xs text-muted">
          {lastClosed?.epargne != null
            ? (lastClosed.savingsRate != null ? `${formatPct(lastClosed.savingsRate, 1)} des revenus` : "taux non calculable : aucun revenu saisi")
            : lastClosed ? "soldes de compte manquants" : "mois non saisi"}
        </p>
        <p className="text-xs text-muted mt-3">
          Moy. 12 mois : {savings12.avgMonthlySavings != null ? <Amount value={savings12.avgMonthlySavings} digits={0} /> : "non disponible"}
          {savings12.missingMonths.length > 0 && <InfoTip text={`${savings12.monthsWithSavings} mois avec soldes sur 12 : les mois sans solde sont exclus.`} />}
        </p>
        {lastClosed && lastClosed.employerEquity > 0 && (
          <p className="text-xs text-muted mt-1">+ actions reçues de l'employeur : <Amount value={lastClosed.employerEquity} digits={0} />{msg("dashboard.dashboardGeneral.hors_epargne")}</p>
        )}
      </Widget>
    ),
    cashflow: () => (
      <Widget title={msg("dashboard.dashboardGeneral.revenus_et_depenses")} badge={msg("dashboard.dashboardGeneral.6_mois")} href="/budget/analyse" linkLabel={msg("dashboard.dashboardGeneral.historique")}>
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
            {cashflow.some((c) => c.status) && <p className="text-caption text-muted">{cashflow.filter((c) => c.status === "Mois non saisi").length ? "Barre absente : non saisi · " : ""}{MONTH_SHORT[CM - 1]} : incomplet</p>}
          </>
        ) : <p className="text-sm text-muted">{msg("dashboard.dashboardGeneral.pas_encore_de_mois")}</p>}
      </Widget>
    ),
    wealthTrend: () => (
      <Widget title={msg("dashboard.dashboardGeneral.tendance_du_patrimoine")} badge={msg("dashboard.flowsHistory.12_mois")} href="/patrimoine" linkLabel={msg("dashboard.dashboardGeneral.detail")}>
        {knownWealth.length > 1 ? (
          <>
            <p className="text-xs text-muted tabular-nums">
              {knownWealth[0].label} : <Amount value={knownWealth[0].total} digits={0} /> → {knownWealth[knownWealth.length - 1].label} : <Amount value={knownWealth[knownWealth.length - 1].total} digits={0} />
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
            {wealthSeries.some((w) => w.total == null) && <Note>{msg("dashboard.dashboardGeneral.trous_solde_de_fin")}</Note>}
          </>
        ) : <p className="text-sm text-muted">{msg("dashboard.dashboardGeneral.pas_encore_assez_d")}</p>}
      </Widget>
    ),
    goal: () => (
      <Widget title={msg("dashboard.dashboardGeneral.objectif_principal")} href="/projeter" linkLabel={msg("dashboard.goalsSection.objectifs")}>
        {mainGoal ? (
          <>
            <p className="font-medium text-ink">{mainGoal.name}</p>
            <p className="text-xs text-muted tabular-nums mt-0.5">{formatPctSmart(goalPct, 0)} · <Amount value={s.grossAssets} digits={0} />{msg("dashboard.dashboardGeneral.sur")}<Amount value={mainGoal.targetAmount} digits={0} /></p>
            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mt-3" aria-hidden="true"><div className="h-full bg-accent-strong" style={{ width: `${goalPct}%` }} /></div>
            {goalEta && <p className="text-xs text-muted mt-2">{goalEta === "atteint" ? "Objectif atteint." : `Atteint ${goalEta}.`}</p>}
          </>
        ) : <p className="text-sm text-muted">{msg("dashboard.dashboardGeneral.aucun_objectif_defini")}<Link href="/projeter" className="text-accent-strong hover:underline">{msg("dashboard.dashboardGeneral.creer_un_objectif")}</Link></p>}
      </Widget>
    ),
    attention: () => (
      <Widget title={msg("dashboard.dashboardGeneral.points_d_attention")} href="/dashboard/signaux" linkLabel={signals.insights.length > 3 ? `Tous (${signals.insights.length})` : "Signaux"}>
        {attention.length === 0 ? <p className="text-sm text-muted">{msg("dashboard.dashboardGeneral.rien_a_signaler_selon")}</p> : (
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
      <Widget title={msg("dashboard.recurringClient.charges_recurrentes")} href="/budget/recurrents" linkLabel={msg("dashboard.dashboardGeneral.detail")}>
        {recurring.length ? (
          <>
            <p className="text-2xl font-semibold tabular-nums"><Amount value={recurring.reduce((x, r) => x + r.typical, 0)} /></p>
            <p className="text-xs text-muted">par mois · {recurring.length} charge{recurring.length > 1 ? "s" : ""} détectée{recurring.length > 1 ? "s" : ""}</p>
          </>
        ) : <p className="text-sm text-muted">{msg("dashboard.dashboardGeneral.rien_de_detecte_pour")}</p>}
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
      <PageHeader title={msg("dashboard.dashboardGeneral.vue_d_ensemble")} subtitle={`${MONTH_LABELS[CM - 1]} ${CY}`}>
        <button type="button" onClick={() => setCustomizing((c) => !c)} aria-expanded={customizing} className="text-small text-muted hover:text-ink underline-offset-2 hover:underline">
          {customizing ? "Terminer" : "Personnaliser"}
        </button>
      </PageHeader>

      {stepsDone < steps.length && !prefs.onboardingDismissed && (
        <section className="card p-5" aria-label={msg("dashboard.dashboardGeneral.premiers_pas")}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-semibold">{msg("dashboard.dashboardGeneral.premiers_pas")}</h2>
              <p className="text-sm text-muted">{stepsDone} étape{stepsDone > 1 ? "s" : ""} sur {steps.length}</p>
            </div>
            <Button variant="ghost" onClick={() => update({ onboardingDismissed: true })}>{msg("dashboard.dashboardGeneral.masquer")}</Button>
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

      <section aria-label={msg("dashboard.patrimoineEnsemble.patrimoine_net")}>
        <div className="depth flex flex-wrap items-start justify-between gap-4">
          <PrimaryKpi shared label={`Patrimoine net${s.includeUnvested && s.employer.unvestedValue > 0 ? " · lots non acquis inclus" : ""}`} value={s.totalWealth} change={wealthChange(s)} status={wealthStatus(s)}
            note={s.liquidAsOf ? <>au {formatDate(new Date(s.liquidAsOf.year, s.liquidAsOf.month, 0))}</> : undefined} />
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
            <Kpi label={msg("dashboard.taxSheet.revenus")} value={kpiMonth ? kpiMonth.revenus : null} note={!kpiMonth ? "mois non saisi" : undefined} />
            <Kpi label={msg("dashboard.dashboardAnalyse.depenses")} value={kpiMonth ? kpiMonth.depenses : null} />
            <Kpi label={msg("dashboard.analyseParts.taux_d_epargne")} value={kpiMonth?.savingsRate ?? null} pct note={rateNote} />
            <Kpi label={msg("dashboard.patrimoineEnsemble.liquidites")} value={s.liquidBalance} badge={s.liquidAsOf ? `fin ${MONTH_SHORT[s.liquidAsOf.month - 1]}` : undefined} note={s.liquidBalance == null ? "aucun solde saisi" : undefined} />
          </dl>
        </div>
      </section>

      {signals.lastReview && (
        <Link href={`/dashboard/revues?mois=${signals.lastReview.year}-${String(signals.lastReview.month).padStart(2, "0")}`}
          className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-small hover:bg-gray-50 lift">
          <span className="text-ink">Bilan de {MONTH_LABELS[signals.lastReview.month - 1].toLowerCase()}</span>
          <span className="text-accent-strong whitespace-nowrap">{msg("dashboard.dashboardGeneral.lire")}</span>
        </Link>
      )}

      {customizing && (
        <section className="card p-5" aria-label={msg("dashboard.dashboardGeneral.personnaliser_la_vue_d")}>
          <h2 className="font-semibold text-sm">{msg("dashboard.dashboardGeneral.modules_affiches")}</h2>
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
                    {w.label}{blocked && <span className="text-caption">{msg("dashboard.dashboardGeneral.masquez_un_module_pour")}</span>}
                  </label>
                  <span className="flex gap-1">
                    <Button variant="ghost" aria-label={`Monter ${w.label}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</Button>
                    <Button variant="ghost" aria-label={`Descendre ${w.label}`} disabled={i === layout.length - 1} onClick={() => move(i, 1)}>↓</Button>
                  </span>
                </li>
              );
            })}
          </ul>
          <Button variant="ghost" className="mt-3" onClick={() => update({ dashboard: DEFAULT_LAYOUT })}>{msg("dashboard.dashboardGeneral.retablir_la_disposition_par")}</Button>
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

