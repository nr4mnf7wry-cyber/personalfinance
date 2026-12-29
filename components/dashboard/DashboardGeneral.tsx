"use client";
// Vue d'ensemble — uniquement : patrimoine net, épargne totale (épargne vs effet marché), reste à dépenser ce mois,
// objectif principal et au plus 2 alertes. Le détail vit dans Flux, Patrimoine et Projets & objectifs.
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FeasBadge, fmtYear, Progress } from "@/components/goals/GoalBits";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import Equation from "@/components/ui/Equation";
import InfoTip from "@/components/ui/InfoTip";
import { ChangeLine } from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import Statement from "@/components/ui/Statement";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import StatusBadge from "@/components/ui/StatusBadge";
import ValuationSwitch from "@/components/wealth/ValuationSwitch";
import { MONTH_LABELS } from "@/lib/budget/categories";
import { wealthChange, wealthStatus } from "@/lib/finance/wealthKpi";
import { formatDate, num } from "@/lib/format";
import { useAlerts } from "@/lib/hooks/useAlerts";
import { useCalendarContext } from "@/lib/hooks/useCalendarContext";
import { useCalendarMonth } from "@/lib/hooks/useCalendarMonth";
import { useGoalsDataFrom } from "@/lib/hooks/useGoalsData";
import { EMPTY_PLAN_GOALS, planGoalsLoader, useGoalViews, type PlanGoals } from "@/lib/hooks/usePlanGoals";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/dashboard";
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
  const cm = useCalendarMonth(CY, CM, { plannedSavings: ctx.plannedSavings });

  // Épargne totale : dernier mois dont le solde de fin est connu (stock), avec sa variation séparée en épargne / effet marché
  const savings = useMemo(() => {
    if (s.loading) return null;
    const withBal = (s.monthTotals as any[]).filter((t) => t.hasBalances && t.year * 12 + t.month <= CY * 12 + CM).slice(-1)[0];
    if (!withBal) return null;
    const bal = (y: number, m: number) => (s.balancesCapped as any[]).find((b) => b.year === y && b.month === m)?.endBalance ?? null;
    const pm = withBal.month === 1 ? [withBal.year - 1, 12] : [withBal.year, withBal.month - 1];
    return monthSavings(withBal, legacySavings(s.entriesAll as any[], withBal.year, withBal.month), bal(pm[0], pm[1]), bal(withBal.year, withBal.month),
      { tx: s.transactions as any[], instruments: s.instruments as any[], histories: s.histories, rates: s.rates }, withBal.year, withBal.month, { excludeLocked: prefs.excludeLockedSavings });
  }, [s, prefs.excludeLockedSavings]);

  if (s.loading || !prefsReady) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  const main = gd.plans.find((p) => !p.goal.archived && p.goal.status !== "closed") ?? null;
  const mv = main ? views.get(main.goal.id) ?? null : null;
  const t = cm.cal?.totals;
  const split = savings && savings.savings != null && savings.market != null ? { a: Math.max(0, savings.savings), b: Math.abs(savings.market) } : null;

  return (
    <div className="space-y-6">
      {planGoalsLoader(0, setPlan)}
      <PageHeader title={msg("dashboard.dashboardGeneral.vue_d_ensemble")} subtitle={`${MONTH_LABELS[CM - 1]} ${CY}`}><ValuationSwitch basis={s.valuationBasis} size="sm" /></PageHeader>

      <Statement label={`Patrimoine net${s.liquidBalance != null ? ` au ${formatDate(s.wealthAsOf)}` : ""}${s.includeUnvested && s.wealth.unvested > 0 ? " · lots non acquis inclus" : ""}`} value={s.totalWealth}
        tip="Liquidités (dernier solde de fin de mois) + placements + non coté − dettes restantes, tout à la fin du mois de ce solde."
        explain={<>
          <ChangeLine change={wealthChange(s)} />
          {wealthStatus(s) && <span className="ml-2"><StatusBadge status={wealthStatus(s)!.status} /></span>}
          <Equation label="Composition du patrimoine net" terms={[
            { label: "Liquidités", value: s.liquidBalance ?? null },
            { label: "Placements", value: s.listedPortfolioValue + s.unvestedIncluded },
            ...(s.privateInvestedValue ? [{ label: "Non coté", value: s.privateInvestedValue }] : []),
            { label: "Dettes", value: s.totalDebtRemaining, sign: "−" as const },
          ]} />
        </>}
        status={[...(s.liquidBalance == null ? [{ tone: "warning" as const, text: <>Solde non saisi : liquidités non comptées · <Link href="/input">Saisie</Link></> }] : []), ...alerts.map((a) => ({ tone: a.severity === "action" ? "negative" as const : "warning" as const, text: <>{a.title}{a.href && <> · <Link href={a.href}>{a.linkLabel ?? "Voir"}</Link></>} <button type="button" className="no-underline text-muted hover:text-ink" onClick={() => act(a, "dismiss")} aria-label={`Ignorer : ${a.title}`}>×</button></> }))]}>
        {s.liquidAsOf && <p className="text-caption text-muted mt-2">Liquidités, placements, non coté et dettes au {formatDate(s.wealthAsOf)}</p>}
      </Statement>

      <WealthTrend s={s} />

      <div className="overview-band">
        <section className="space-y-2" aria-label="Épargne totale">
          <h2 className="text-small text-muted">Épargne totale<InfoTip text="Liquidités + investissements + épargne-pension, à leur valeur. Sa variation se partage entre ce que vous avez épargné et l'effet des cours." /></h2>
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
              {savings.method === "historique" && <p className="text-caption text-muted">Historique (méthode ancienne)</p>}
              {savings.gap != null && Math.abs(savings.gap) > 1 && <p className="text-caption text-warning">Écart de rapprochement : <Amount value={savings.gap} /></p>}
              <button type="button" className="text-caption text-muted underline-offset-2 hover:underline" onClick={() => update({ excludeLockedSavings: !prefs.excludeLockedSavings })}>
                {prefs.excludeLockedSavings ? "Inclure les avoirs bloqués" : "Exclure les avoirs bloqués"}</button>
            </>
          ) : <p className="text-small text-muted">Confirmez un solde de fin de mois dans la <Link href="/input" className="underline">Saisie</Link>.</p>}
        </section>

        <section className="space-y-2" aria-label="Reste à dépenser ce mois">
          <h2 className="text-small text-muted">Reste à dépenser ce mois</h2>
          <p className={`overview-figure ${t?.reste != null && t.reste < 0 ? "text-negative" : ""}`}>{t?.reste == null ? "—" : <Amount value={t.reste} digits={0} />}</p>
          <p className="text-small text-muted tabular-nums">{t?.perDay != null ? <>soit <Amount value={t.perDay} digits={0} /> par jour ({t.daysLeft} j)</> : t && t.income == null ? "Revenus du mois non confirmés" : ""}</p>
          <Link href="/plan" className="text-caption text-accent-strong hover:underline">Ouvrir le calendrier</Link>
        </section>

        <section className="space-y-2" aria-label={msg("dashboard.dashboardGeneral.objectif_principal")}>
          <h2 className="text-small text-muted">{msg("dashboard.dashboardGeneral.objectif_principal")}</h2>
          {main ? (
            <Link href={`/plan/objectifs?objectif=${main.goal.id}`} className="block space-y-2 group">
              <div className="flex items-center justify-between gap-2"><span className="font-medium truncate group-hover:underline">{main.goal.name}</span>{mv && (plan.loading && !mv.inPlan ? <span className="text-caption text-muted">Calcul…</span> : <FeasBadge f={mv.status} />)}</div>
              <Progress pct={main.pct} label={`Progression de ${main.goal.name}`} />
              <p className="text-small text-muted tabular-nums">{main.input.current == null ? "—" : <Amount value={main.input.current} digits={0} />} / {main.input.target == null ? "—" : <Amount value={main.input.target} digits={0} />} · {mv?.status === "done" ? "atteint" : `vers ${fmtYear(mv?.completionYear ?? null, mv?.beyondHorizon)}`}</p>
            </Link>
          ) : <p className="text-small text-muted">Aucun objectif. <Link href="/plan/objectifs?nouveau=1" className="underline">Créer un objectif</Link></p>}
        </section>
      </div>
      {!s.balances.some((b: any) => b.endBalance != null) && !prefs.onboardingDismissed && (
        <p className="text-small text-muted">Pour commencer : ajoutez vos dépenses dans la <Link href="/input" className="underline">Saisie</Link> et confirmez le solde de fin de mois. <Button variant="ghost" size="sm" onClick={() => update({ onboardingDismissed: true })}>Masquer</Button></p>
      )}
    </div>
  );
}
