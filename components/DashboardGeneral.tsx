"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ResponsiveContainer, AreaChart, Area, YAxis, BarChart, Bar, XAxis, Tooltip } from "recharts";
import { Money } from "@/components/BlurToggle";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import PageHeader from "@/components/ui/PageHeader";
import { PrimaryKpi, KpiRow } from "@/components/ui/Kpi";
import Button, { buttonClass } from "@/components/ui/Button";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/categories";
import { computeWealthEvolution } from "@/lib/wealth";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePreferences } from "@/lib/usePreferences";
import { useInsightsAndReview } from "@/lib/useInsightsAndReview";
import InsightsPanel from "@/components/InsightsPanel";
import { computeBudgetRows, budgetTotals, detectRecurring } from "@/lib/budget";
import { savingsSummary } from "@/lib/aggregate";
import { VALUATION_LABEL } from "@/lib/metrics";
import { savingsRateTrendInsight, expenseConcentrationInsight, cashflowStreakInsight, Insight } from "@/lib/insights";
import { INK, GOLD, SLATE, TOOLTIP_STYLE } from "@/lib/theme";

type Goal = { id: string; name: string; targetAmount: number };

// Modules disponibles sur la Vue d'ensemble (affichables / masquables / réordonnables)
const WIDGETS: { id: string; label: string }[] = [
  { id: "plan", label: "Plan du mois" },
  { id: "savings", label: "Épargne" },
  { id: "cashflow", label: "Revenus et dépenses (6 mois)" },
  { id: "wealthTrend", label: "Tendance du patrimoine" },
  { id: "goal", label: "Objectif principal" },
  { id: "recurring", label: "Charges récurrentes" },
  { id: "insights", label: "Points d'attention" },
];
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
    return saved.length ? [...saved, ...missing] : DEFAULT_LAYOUT;
  }, [prefs.dashboard]);

  const current = s.monthTotals.find((t) => t.year === CY && t.month === CM);
  const lastClosed = s.monthTotals.find((t) => t.year === PY && t.month === PM);
  const last12 = useMemo(() => s.monthTotals.slice(-12), [s.monthTotals]);
  const savings12 = useMemo(() => savingsSummary(last12), [last12]);
  const budgetRows = useMemo(() => computeBudgetRows(s.entries, s.categories, CY, CM), [s.entries, s.categories]);
  const plan = useMemo(() => budgetTotals(budgetRows), [budgetRows]);
  const recurring = useMemo(() => detectRecurring(s.entries, PY, PM), [s.entries]);
  const wealthSeries = useMemo(() => computeWealthEvolution(s.balancesCapped, s.transactions, s.rates).slice(-12), [s.balancesCapped, s.transactions, s.rates]);
  const cashflow = useMemo(() => s.monthTotals.slice(-6).map((t) => ({ label: MONTH_SHORT[t.month - 1], Revenus: t.revenus, Dépenses: t.depenses })), [s.monthTotals]);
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

  const render: Record<string, () => React.ReactNode> = {
    plan: () => (
      <Widget title={`Plan de ${MONTH_LABELS[CM - 1].toLowerCase()}`} href="/budget" linkLabel="Ouvrir le budget">
        {plan.totalBudget > 0 ? (
          <>
            <p className={`text-2xl font-semibold tabular-nums ${plan.remaining < 0 ? "text-negative" : "text-ink"}`}>
              {plan.remaining < 0 ? "−" : ""}<Money value={Math.abs(plan.remaining)} />
            </p>
            <p className="text-xs text-muted">{plan.remaining < 0 ? "de dépassement" : "restant à dépenser"} sur <Money value={plan.totalBudget} /> budgétés</p>
            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mt-3" aria-hidden="true">
              <div className="h-full" style={{ width: `${Math.min((plan.actualBudgeted / plan.totalBudget) * 100, 100)}%`, background: plan.remaining < 0 ? "#9b3b3b" : INK }} />
            </div>
            {plan.overCount > 0 && <p className="text-xs text-negative mt-2">{plan.overCount} catégorie{plan.overCount > 1 ? "s" : ""} au-delà du budget</p>}
          </>
        ) : <p className="text-sm text-muted">Aucun budget défini pour ce mois.</p>}
      </Widget>
    ),
    savings: () => (
      <Widget title="Épargne" href="/budget/analyse" linkLabel="Analyser">
        <p className="text-2xl font-semibold tabular-nums">{lastClosed?.epargne != null ? <Money value={lastClosed.epargne} /> : "—"}</p>
        <p className="text-xs text-muted">
          {lastClosed?.epargne != null ? `en ${MONTH_LABELS[PM - 1].toLowerCase()} · ${lastClosed.savingsRate?.toFixed(1)} % des revenus` : `Soldes de ${MONTH_LABELS[PM - 1].toLowerCase()} manquants`}
        </p>
        <p className="text-xs text-muted mt-3">
          Moyenne sur 12 mois : {savings12.avgMonthlySavings != null ? <Money value={savings12.avgMonthlySavings} /> : "—"}
          {savings12.missingMonths.length > 0 && ` (sur ${savings12.monthsWithSavings} mois avec soldes)`}
        </p>
      </Widget>
    ),
    cashflow: () => (
      <Widget title="Revenus et dépenses" href="/budget/analyse" linkLabel="Historique">
        {cashflow.length ? (
          <ResponsiveContainer width="100%" height={120}>
            <BarChart data={cashflow} barGap={2}>
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: SLATE }} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v: number) => `${Math.round(v).toLocaleString("fr-FR")} €`} contentStyle={TOOLTIP_STYLE} cursor={{ fill: "#f8f8f6" }} />
              <Bar dataKey="Revenus" fill={INK} radius={[2, 2, 0, 0]} />
              <Bar dataKey="Dépenses" fill="#c9c2b4" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : <p className="text-sm text-muted">Pas encore de mois saisi.</p>}
      </Widget>
    ),
    wealthTrend: () => (
      <Widget title="Tendance du patrimoine" href="/patrimoine" linkLabel="Détail">
        {wealthSeries.length > 1 ? (
          <ResponsiveContainer width="100%" height={110}>
            <AreaChart data={wealthSeries.map((w) => ({ total: w.total }))}>
              <YAxis hide domain={["dataMin", "dataMax"]} />
              <Area type="monotone" dataKey="total" stroke={GOLD} fill={GOLD} fillOpacity={0.12} strokeWidth={1.75} />
            </AreaChart>
          </ResponsiveContainer>
        ) : <p className="text-sm text-muted">Pas encore assez d'historique.</p>}
      </Widget>
    ),
    goal: () => (
      <Widget title="Objectif principal" href="/projeter" linkLabel="Objectifs">
        {mainGoal ? (
          <>
            <p className="font-medium text-ink">{mainGoal.name}</p>
            <p className="text-xs text-muted tabular-nums mt-0.5"><Money value={s.grossAssets} /> sur <Money value={mainGoal.targetAmount} /> · {goalPct.toFixed(0)} %</p>
            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mt-3" aria-hidden="true"><div className="h-full bg-accent-strong" style={{ width: `${goalPct}%` }} /></div>
          </>
        ) : <p className="text-sm text-muted">Aucun objectif défini.</p>}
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
    insights: () => insights.length ? (
      <Widget title="Points d'attention">
        <ul className="space-y-2">
          {insights.map((ins, i) => (
            <li key={i} className="text-sm flex items-start gap-2">
              <span aria-hidden="true" className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${ins.tone === "positive" ? "bg-positive" : ins.tone === "negative" ? "bg-negative" : "bg-gray-400"}`} />
              <span className="text-gray-700">{ins.text}</span>
            </li>
          ))}
        </ul>
      </Widget>
    ) : null,
  };

  const move = (i: number, d: -1 | 1) => {
    const next = [...layout]; const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    update({ dashboard: next });
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Vue d'ensemble" subtitle={`${MONTH_LABELS[CM - 1]} ${CY}`}>
        <Button variant="ghost" onClick={() => setCustomizing((c) => !c)} aria-expanded={customizing}>
          {customizing ? "Terminer" : "Personnaliser"}
        </Button>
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

      {!current && stepsDone >= 3 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-accent/30 bg-cream rounded-lg px-4 py-3">
          <p className="text-sm text-ink">{MONTH_LABELS[CM - 1]} n'est pas encore saisi.</p>
          <Link href="/input" className={buttonClass("accent")}>Saisir le mois</Link>
        </div>
      )}

      <section>
        <PrimaryKpi label={`Patrimoine net ${VALUATION_LABEL[s.valuationBasis]}`} value={s.totalWealth}
          note={<Link href="/patrimoine" className="hover:text-ink">Voir la composition →</Link>} />
        <KpiRow items={[
          { label: `Revenus de ${MONTH_LABELS[CM - 1].toLowerCase()}`, value: current?.revenus ?? null },
          { label: `Dépenses de ${MONTH_LABELS[PM - 1].toLowerCase()}`, value: lastClosed?.depenses ?? null },
          { label: `Taux d'épargne de ${MONTH_LABELS[PM - 1].toLowerCase()}`, value: lastClosed?.savingsRate ?? null, isPct: true, note: lastClosed && lastClosed.savingsRate == null ? "soldes manquants" : undefined },
          { label: "Liquidités", value: s.liquidBalance, note: s.liquidAsOf ? `fin ${MONTH_LABELS[s.liquidAsOf.month - 1].toLowerCase()}` : undefined },
        ]} />
      </section>

      <InsightsPanel insights={signals.insights} onAct={signals.act} lastReview={signals.lastReview} />

      {customizing && (
        <section className="card p-5" aria-label="Personnaliser la vue d'ensemble">
          <h2 className="font-semibold text-sm mb-3">Modules affichés</h2>
          <ul className="divide-y divide-line">
            {layout.map((l, i) => {
              const w = WIDGETS.find((x) => x.id === l.id)!;
              return (
                <li key={l.id} className="flex items-center justify-between py-2 gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={l.visible} className="accent-[var(--accent)] w-4 h-4"
                      onChange={() => update({ dashboard: layout.map((x) => (x.id === l.id ? { ...x, visible: !x.visible } : x)) })} />
                    {w.label}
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

function Widget({ title, href, linkLabel, children }: { title: string; href?: string; linkLabel?: string; children: React.ReactNode }) {
  return (
    <div className="card p-5 h-full flex flex-col">
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="text-sm font-medium text-muted">{title}</h2>
        {href && <Link href={href} className="text-xs text-accent-strong hover:underline underline-offset-2 whitespace-nowrap">{linkLabel} →</Link>}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  );
}
