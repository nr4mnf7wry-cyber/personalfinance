"use client";
// Vue d'ensemble — uniquement : patrimoine net, épargne totale (épargne vs effet marché), reste à dépenser ce mois,
// trois premiers objectifs et au plus 2 alertes. Le détail vit dans Flux, Patrimoine et Projets & objectifs.
// Plan actif de l'année : une bande « Plan vs réel » depuis janvier (capacité d'épargne et charges, mois complets).
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FeasBadge, fmtYear, Progress } from "@/components/goals/GoalBits";
import Amount from "@/components/ui/Amount";
import { ChangeLine } from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import Statement from "@/components/ui/Statement";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { getJson } from "@/lib/api";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/budget/categories";
import { flowEnd } from "@/lib/finance/metrics";
import { wealthChange, wealthStatus } from "@/lib/finance/wealthKpi";
import { formatDate, num } from "@/lib/format";
import type { DayRow } from "@/lib/fplan/adapters";
import { useActivePlan } from "@/lib/hooks/useActivePlan";
import { useAlerts } from "@/lib/hooks/useAlerts";
import { useCalendarContext } from "@/lib/hooks/useCalendarContext";
import { useCalendarMonth } from "@/lib/hooks/useCalendarMonth";
import { useGoalsDataFrom } from "@/lib/hooks/useGoalsData";
import { EMPTY_PLAN_GOALS, planGoalsLoader, useGoalViews, type PlanGoals } from "@/lib/hooks/usePlanGoals";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/dashboard";
import { entriesActualGroups, planMonth, planVsActual, planYtd, type PlanVsActualRow } from "@/lib/plan/planVersions";
import { legacySavings, monthSavings } from "@/lib/savings/savings";

// Courbe du patrimoine : chargée à part (graphiques) pour ne pas alourdir le premier affichage
const WealthTrend = dynamic(() => import("@/components/dashboard/WealthTrend"), { ssr: false });

const now = new Date(); const CY = now.getFullYear(), CM = now.getMonth() + 1;

export default function DashboardGeneral() {
  const s = useWealthSnapshot();
  const { prefs, ready: prefsReady, update } = usePreferences();
  const gd = useGoalsDataFrom(s);
  // Objectifs : statut et année prévue d'après le plan pluriannuel (calculé hors du fil principal, après le premier affichage)
  const [plan, setPlan] = useState<PlanGoals>(EMPTY_PLAN_GOALS);
  const views = useGoalViews(gd.plans, plan);
  const { alerts, act } = useAlerts(s, prefs, prefsReady, gd, 2, plan.result ? views : undefined);
  const ctx = useCalendarContext();
  const active = useActivePlan(CY);
  const planSavings = useMemo(() => (active.version ? planMonth(active.version, CY, CM).capacity : null), [active.version]);
  const cm = useCalendarMonth(CY, CM, { plannedSavings: ctx.plannedSavings, planSavings });
  const ytd = usePlanYtd(active.version, s);

  // Épargne totale : dernier mois dont le solde de fin est connu (stock), avec sa variation séparée en épargne / effet marché
  const savings = useMemo(() => {
    if (s.loading) return null;
    // (même sans aucune dépense saisie : un compte neuf qui note seulement ses soldes a déjà une épargne totale)
    const withBal = (s.balancesCapped as any[]).filter((b) => flowEnd(b) != null && b.year * 12 + b.month <= CY * 12 + CM).sort((a, b) => a.year * 12 + a.month - b.year * 12 - b.month).slice(-1)[0] as { year: number; month: number } | undefined;
    if (!withBal) return null;
    const month = (s.monthTotals as any[]).find((t) => t.year === withBal.year && t.month === withBal.month);
    const bal = (y: number, m: number) => (s.balancesCapped as any[]).find((b) => b.year === y && b.month === m);
    const pm = withBal.month === 1 ? [withBal.year - 1, 12] : [withBal.year, withBal.month - 1];
    return monthSavings(month, legacySavings(s.entriesAll as any[], withBal.year, withBal.month), bal(pm[0], pm[1])?.endBalance ?? null, flowEnd(bal(withBal.year, withBal.month)),
      { tx: s.transactions as any[], instruments: s.instruments as any[], histories: s.histories, rates: s.rates }, withBal.year, withBal.month, { excludeLocked: prefs.excludeLockedSavings });
  }, [s, prefs.excludeLockedSavings]);

  if (s.loading || !prefsReady) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  const goals = gd.plans.filter((p) => !p.goal.archived && p.goal.status !== "closed").sort((a, b) => a.goal.priority - b.goal.priority).slice(0, 3);
  const t = cm.cal?.totals;
  const split = savings && savings.savings != null && savings.market != null ? { a: Math.max(0, savings.savings), b: Math.abs(savings.market) } : null;

  return (
    <>
      {planGoalsLoader(0, setPlan)}
      <div className="rise space-y-8">
      <PageHeader title={msg("dashboard.dashboardGeneral.vue_d_ensemble")} />

      <Statement label={`Patrimoine net${s.liquidBalance != null ? ` au ${formatDate(s.wealthAsOf)}` : ""}`} value={s.nothingYet ? null : s.totalWealth}
        unknown={<Link href="/patrimoine" className="underline decoration-1 underline-offset-4">À compléter</Link>} explain={s.nothingYet ? undefined : <ChangeLine change={wealthChange(s)} />}
        aside={s.nothingYet ? undefined : [{ label: "Actifs", value: s.totalWealth + s.totalDebtRemaining }, { label: "Dettes", value: s.totalDebtRemaining }]}
        status={[...(active.error ? [{ text: "Plan indisponible" }] : []), ...(s.liquidBalance == null && !s.nothingYet ? [{ text: "Comptes à compléter", href: "/input" }] : []), ...(wealthStatus(s) ? [{ text: wealthStatus(s)!.status === "stale" ? "Cours à mettre à jour" : "Cours à compléter", href: "/patrimoine/investissements" }] : []),
          ...alerts.map((a) => ({ tone: a.severity === "action" ? "negative" as const : "warning" as const, text: <>{a.href ? <Link href={a.href}>{a.title}</Link> : a.title} <button type="button" className="no-underline text-muted hover:text-ink" onClick={() => act(a, "dismiss")} aria-label={`Ignorer : ${a.title}`}>×</button></> }))]}>
        <WealthTrend s={s} />
      </Statement>

      {ytd && <PlanBand rows={ytd.rows} upto={ytd.upto} label={ytd.label} />}

      <div className="overview-band">
        <section className="space-y-2" aria-label="Épargne totale">
          <h2 className="text-small text-muted">Épargne totale</h2>
          <p className="overview-figure">{savings?.stockEnd == null ? "—" : <Amount value={savings.stockEnd} digits={0} />}</p>
          {savings ? (
            <>
              <p className="text-caption text-muted">fin {MONTH_LABELS[savings.month - 1].toLowerCase()} {savings.year}{prefs.excludeLockedSavings ? " · hors avoirs bloqués" : ""}</p>
              {split && (split.a + split.b) > 0 && (
                <div className="flex h-2 rounded overflow-hidden bg-line" aria-hidden="true">
                  <span className="bg-accent" style={{ width: `${(split.a / (split.a + split.b)) * 100}%` }} />
                  <span className={savings.market! >= 0 ? "bg-positive/70" : "bg-negative/70"} style={{ width: `${(split.b / (split.a + split.b)) * 100}%` }} />
                </div>
              )}
              <dl className="text-small space-y-0.5">
                <div className="flex justify-between"><dt>Épargne du mois</dt><dd className="tabular-nums">{savings.savings == null ? "—" : <Amount value={savings.savings} digits={0} />}{savings.rate != null && <span className="text-muted"> · {num(savings.rate * 100, 0)} %</span>}</dd></div>
                <div className="flex justify-between"><dt>Effet marché</dt><dd className="tabular-nums">{savings.market == null ? "—" : <>{savings.market >= 0 ? "+" : "−"}<Amount value={Math.abs(savings.market)} digits={0} /></>}</dd></div>
                {savings.employerReceived > 0 && <div className="flex justify-between"><dt>Actions reçues</dt><dd className="tabular-nums"><Amount value={savings.employerReceived} digits={0} /></dd></div>}
              </dl>
              {savings.gap != null && Math.abs(savings.gap) > 1 && <p className="text-caption text-warning">Écart <Amount value={savings.gap} /></p>}
              {(s.employer.lockedValue > 0 || prefs.excludeLockedSavings) && <button type="button" className="text-caption text-muted underline-offset-2 hover:underline" onClick={() => update({ excludeLockedSavings: !prefs.excludeLockedSavings })}>{prefs.excludeLockedSavings ? "Inclure les avoirs bloqués" : "Exclure les avoirs bloqués"}</button>}
            </>
          ) : <Link href="/input" className="text-small text-accent-strong hover:underline">Comptes à compléter</Link>}
        </section>

        <section className="space-y-2" aria-label="Reste à dépenser ce mois">
          <h2 className="text-small text-muted"><Link href="/plan" className="hover:underline underline-offset-2">Reste à dépenser ce mois</Link></h2>
          <p className={`overview-figure ${t?.reste != null && t.reste < 0 ? "text-negative" : ""}`}>{t?.reste == null ? "—" : <Amount value={t.reste} digits={0} />}</p>
          <p className="text-small text-muted tabular-nums">{t?.perDay != null ? <><Amount value={t.perDay} digits={0} /> par jour · {t.daysLeft} j</> : t && t.income == null ? <Link href="/input?ajouter=1" className="text-accent-strong hover:underline">Revenus à compléter</Link> : ""}</p>
        </section>

        <section className="space-y-2" aria-label="Objectifs">
          <h2 className="text-small text-muted">Objectifs</h2>
          {goals.length ? (
            <ul className="space-y-3">
              {goals.map((p) => { const mv = views.get(p.goal.id); return (
                <li key={p.goal.id}>
                  <Link href={`/plan/annuel?objectif=${p.goal.id}`} className="block space-y-1.5 group">
                    <span className="flex items-center justify-between gap-2"><span className="text-small font-medium truncate group-hover:underline">{p.goal.name}</span>{mv && (plan.loading && !mv.inPlan ? <span className="text-caption text-muted">Calcul…</span> : <FeasBadge f={mv.status} />)}</span>
                    <Progress pct={p.pct} label={`Progression de ${p.goal.name}`} />
                    <span className="block text-caption text-muted tabular-nums">{p.input.current == null ? "—" : <Amount value={p.input.current} digits={0} />} / {p.input.target == null ? "—" : <Amount value={p.input.target} digits={0} />} · {mv?.status === "done" ? "atteint" : `vers ${fmtYear(mv?.completionYear ?? null, mv?.beyondHorizon)}`}</span>
                  </Link>
                </li>); })}
            </ul>
          ) : <Link href="/plan/annuel?nouveau=1" className="text-small text-accent-strong hover:underline">Ajouter un objectif</Link>}
        </section>
      </div>
      </div>
    </>
  );
}

// Plan vs réel depuis janvier (mois complets) : plan = répartition de la version active, réel = mêmes règles que le plan
function usePlanYtd(version: ReturnType<typeof useActivePlan>["version"], s: ReturnType<typeof useWealthSnapshot>) {
  const upto = CM - 1;
  const [days, setDays] = useState<DayRow[] | null>(null);
  useEffect(() => {
    if (!version || upto < 1) return;
    let live = true;
    getJson<{ days: DayRow[] }>(`/api/fplan/inputs?from=${CY}-01&to=${CY}-${String(upto).padStart(2, "0")}`).then((r) => { if (live) setDays(r.days); }).catch(() => { if (live) setDays(null); });
    return () => { live = false; };
  }, [version, upto]);
  return useMemo(() => {
    if (!version || upto < 1 || !days || s.loading) return null;
    const months = Array.from({ length: upto }, (_, i) => i + 1);
    const actual = entriesActualGroups((s.entriesCommon as any[]).filter((e) => e.year === CY && e.month <= upto), days, CY, months);
    return { rows: planVsActual(planYtd(version, CY, upto), actual), upto, label: version.label };
  }, [version, upto, days, s.loading, s.entriesCommon]);
}

const BAND: [PlanVsActualRow["key"], string][] = [["capacity", "Capacité d'épargne"], ["fixes", "Fixes"], ["variables", "Variables"], ["projets", "Projets"]];
function PlanBand({ rows, upto, label }: { rows: PlanVsActualRow[]; upto: number; label: string }) {
  const period = upto === 1 ? MONTH_SHORT[0] : `${MONTH_SHORT[0]}–${MONTH_SHORT[upto - 1]}`;
  return (
    <section aria-label={`${label}, ${period}`}>
      <h2 className="text-small text-muted mb-3"><Link href="/plan" className="hover:underline underline-offset-2">{label} · {period}</Link></h2>
      <dl className="movers">
        {BAND.map(([k, l]) => { const r = rows.find((x) => x.key === k)!; const pct = r.actual != null && r.plan ? Math.min(100, Math.max(0, (r.actual / r.plan) * 100)) : 0; return (
          <div key={k}><dt>{l}</dt><dd>{r.actual == null ? "—" : <Amount value={r.actual} digits={0} />}<small> / {r.plan == null ? "—" : <Amount value={r.plan} digits={0} />}</small></dd>
            <span className="mover-bar" aria-hidden="true"><span className={r.adverse && r.delta != null && Math.abs(r.delta) >= 1 ? "is-over" : k === "capacity" ? "is-value" : "is-saved"} style={{ width: `${pct}%` }} /></span></div>); })}
      </dl>
    </section>
  );
}
