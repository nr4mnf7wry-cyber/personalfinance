"use client";


import Link from "next/link";
import { useMemo } from "react";
import { ComposedChart, Area, Line as ChartLine, CartesianGrid, XAxis, YAxis, Tooltip, Legend } from "recharts";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import Amount from "@/components/ui/Amount";
import { buttonClass } from "@/components/ui/Button";
import { ChangeLine } from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import Statement from "@/components/ui/Statement";
import { PageSkeleton, ErrorState, EmptyState } from "@/components/ui/States";
import StatusBadge from "@/components/ui/StatusBadge";
import HouseholdWealth from "@/components/wealth/HouseholdWealth";
import SavingsStock from "@/components/wealth/SavingsStock";
import ValuationSwitch, { DataAsOf } from "@/components/wealth/ValuationSwitch";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/budget/categories";
import { capitalSplit } from "@/lib/finance/employerEquity";
import { fillMonthGaps } from "@/lib/finance/series";
import { computeWealthEvolution } from "@/lib/finance/wealth";
import { wealthChange, wealthStatus } from "@/lib/finance/wealthKpi";
import { formatDate, formatPct , num } from "@/lib/format";
import { setValuationBasis } from "@/lib/hooks/useValuationBasis";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/wealth";
import { VIZ, EMPLOYER, GRID, INK, AXIS_TICK, AXIS_LINE, axisEuro } from "@/lib/theme";

type Line = { key: string; label: string; value: number; color: string; note?: string };

export default function PatrimoineEnsemble() {
  const s = useWealthSnapshot();
  const w = s.wealth;
  // Répartition du prix d'acquisition À LA DATE du patrimoine net (mêmes positions que le bilan)
  const listedSplit = useMemo(() => capitalSplit(w.portfolio.positions, null, s.rates), [w, s.rates]);

  // Évolution : patrimoine net de chaque fin de mois, MÊME définition que le chiffre principal
  // (lib/finance/wealth.computeWealthEvolution → netWorthOfMonth). Mois sans solde saisi = trou, jamais 0.
  const evolution = useMemo(() => {
    if (s.loading) return [] as { label: string; year: number; month: number; Liquidités: number | null; Investissements: number | null; "Non coté": number | null; "Patrimoine net": number | null; status?: string }[];
    return computeWealthEvolution({ balances: s.balancesCapped, transactions: s.transactions, instruments: s.instruments, histories: s.histories, rates: s.rates, privateInvestments: s.privateInvestments, debts: s.debts },
      s.valuationBasis, s.referenceDate as Date).map((p) => ({ label: `${MONTH_SHORT[p.month - 1]} ${String(p.year).slice(2)}`, year: p.year, month: p.month,
      Liquidités: p.liquid, Investissements: p.invested, "Non coté": p.unlisted, "Patrimoine net": p.total, status: p.status }));
  }, [s.loading, s.balancesCapped, s.referenceDate, s.valuationBasis, s.transactions, s.instruments, s.histories, s.rates, s.privateInvestments, s.debts]);
  const hasUnlisted = evolution.some((e) => (e["Non coté"] ?? 0) > 0);

  if (s.loading) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  if (s.entries.length === 0 && s.liquidBalance == null && s.positions.length === 0) {
    return (
      <EmptyState
        title={msg("wealth.patrimoineEnsemble.votre_patrimoine_apparaitra_ici")}
        hint={msg("wealth.patrimoineEnsemble.renseignez_le_solde_de")}
        action={<Link href="/input" className={buttonClass("primary")}>{msg("wealth.patrimoineEnsemble.faire_ma_premiere_saisie")}</Link>}
      />
    );
  }

  const gain = s.marketValueInfo.pricedTotal - w.listedCost;
  const mv = s.marketValueInfo;
  const market = s.valuationBasis === "market";

  // Bilan : chaque position classée une seule fois (épargne-pension, actions de l'employeur, autres cotés)
  const groups = { listed: 0, pension: 0, employer: 0 };
  for (const it of w.portfolio.items as any[]) {
    const v = market ? (it.valueEur ?? it.costEur ?? 0) : (it.costEur ?? 0);
    const inst = s.instruments.find((i: any) => i.id === it.key);
    if (inst?.isPensionSavings) groups.pension += v;
    else if (s.employer.instrumentIds.has(it.key)) groups.employer += v;
    else groups.listed += v;
  }
  const basisNote = market ? "valeur de marché" : "prix d'acquisition";
  const assetLines: Line[] = [
    { key: "liquid", label: msg("wealth.patrimoineEnsemble.liquidites"), value: s.liquidBalance ?? 0, color: VIZ[0], note: s.liquidBalance == null ? "aucun solde saisi" : undefined },
    { key: "listed", label: msg("wealth.patrimoineEnsemble.investissements_cotes"), value: groups.listed, color: VIZ[1], note: basisNote },
    { key: "pension", label: msg("wealth.pensionPage.epargne_pension"), value: groups.pension, color: VIZ[2], note: basisNote },
    { key: "employer", label: msg("wealth.patrimoineEnsemble.actions_de_l_employeur"), value: groups.employer, color: EMPLOYER, note: w.unvested > 0 ? `${basisNote} · lots non acquis ${s.includeUnvested ? "inclus" : "exclus"}` : basisNote },
    ...(s.includeUnvested && w.unvested > 0 ? [{ key: "unvested", label: msg("wealth.patrimoineEnsemble.actions_non_acquises_incluses"), value: w.unvested, color: VIZ[6] }] : []),
    { key: "private", label: msg("wealth.patrimoineEnsemble.non_cote"), value: s.privateInvestedValue, color: VIZ[3], note: "dernière valorisation" },
  ].filter((l) => l.key === "liquid" || Math.abs(l.value) > 0.005);
  const totalAssets = assetLines.reduce((a, l) => a + l.value, 0);
  const debts = s.totalDebtRemaining;
  const scale = Math.max(totalAssets, debts, 1);
  const missingMonths = evolution.filter((e) => e.Liquidités == null);

  return (
    <div className="space-y-8">
      <PageHeader title={msg("wealth.patrimoineEnsemble.patrimoine")}>
        <ValuationSwitch basis={s.valuationBasis} />
      </PageHeader>

      <Statement label={`Patrimoine net${s.liquidBalance != null ? ` au ${formatDate(s.wealthAsOf)}` : ""}${s.includeUnvested && w.unvested > 0 ? " · lots non acquis inclus" : ""}`} value={s.totalWealth}
        tip="Total des actifs − dettes restantes, sur la base choisie (prix d'acquisition ou valeur de marché), toutes les composantes à la date du dernier solde de fin de mois."
        aside={[{ label: "Total des actifs", value: totalAssets }, { label: "Dettes", value: debts }]}
        explain={<><ChangeLine change={wealthChange(s)} />{wealthStatus(s) && <span className="ml-2"><StatusBadge status={wealthStatus(s)!.status} /></span>}<div className="mt-2"><DataAsOf s={s} /></div></>}
        status={[
          ...(s.liquidBalance == null ? [{ text: <>Solde non saisi : liquidités non comptées <Link href="/input">compléter la saisie</Link></> }] : []),
          ...(s.pricesReady && mv.unpriced.length ? [{ text: <>Prix indisponible : {mv.unpriced.join(", ")} <Link href="/patrimoine/investissements?vue=positions">corriger</Link></> }] : []),
          ...(s.pricesReady && mv.stale.length ? [{ text: <>Prix périmé : {mv.stale.join(", ")} <Link href="/patrimoine/investissements?vue=positions">mettre à jour</Link></> }] : []),
          ...(mv.excluded.length ? [{ text: <>Taux de change indisponible : {mv.excluded.join(", ")} exclu{mv.excluded.length > 1 ? "s" : ""} des totaux</> }] : []),
        ]} />
      <SavingsStock s={s} />

      <section className="grid lg:grid-cols-[1.15fr_1fr] gap-10 items-start">
        {/* Bilan : actifs → passifs → patrimoine net */}
        <div aria-labelledby="h-bilan">
          <h2 id="h-bilan" className="text-h2 text-ink">{msg("wealth.patrimoineEnsemble.bilan")}</h2>
          <div className="mt-3 space-y-1.5" aria-hidden="true">
            <div className="h-2.5 rounded-full overflow-hidden flex bg-gray-100" style={{ width: `${(totalAssets / scale) * 100}%` }}>
              {assetLines.filter((l) => l.value > 0).map((l) => <div key={l.key} style={{ width: `${totalAssets > 0 ? (l.value / totalAssets) * 100 : 0}%`, backgroundColor: l.color }} />)}
            </div>
            {debts > 0 && <div className="h-2.5 rounded-full bg-ink/25" style={{ width: `${(debts / scale) * 100}%` }} />}
          </div>
          <dl className="mt-4 text-sm">
            <dt className="text-small font-medium text-muted pb-1">{msg("wealth.patrimoineEnsemble.actifs")}</dt>
            {assetLines.map((l) => (
              <div key={l.key} className="flex items-center justify-between gap-3 py-2 border-t border-line">
                <dt className="flex items-center gap-2 text-gray-700 min-w-0"><span aria-hidden="true" className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: l.color }} /><span className="truncate">{l.label}</span>{l.note && <span className="text-caption text-muted hidden sm:inline">· {l.note}</span>}</dt>
                <dd className="tabular-nums text-ink"><Amount value={l.value} digits={0} /></dd>
              </div>
            ))}
            <div className="flex items-center justify-between py-2 border-t border-line font-medium"><dt>{msg("wealth.patrimoineEnsemble.total_des_actifs")}</dt><dd className="tabular-nums"><Amount value={totalAssets} digits={0} /></dd></div>
            <dt className="text-small font-medium text-muted pt-4 pb-1">{msg("wealth.patrimoineEnsemble.passifs")}</dt>
            <div className="flex items-center justify-between gap-3 py-2 border-t border-line">
              <dt className="flex items-center gap-2 text-gray-700"><span aria-hidden="true" className="w-2 h-2 rounded-sm bg-ink/25" />{msg("wealth.patrimoineEnsemble.dettes_capital_restant_du")}</dt>
              <dd className="tabular-nums text-ink">{debts > 0 ? <>−<Amount value={debts} digits={0} /></> : <Amount value={0} digits={0} />}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5 border-t-2 border-ink/20 mt-1 font-semibold text-ink"><dt>{msg("wealth.patrimoineEnsemble.patrimoine_net")}</dt><dd className="tabular-nums"><Amount value={s.totalWealth} digits={0} /></dd></div>
          </dl>
          <Link href="/patrimoine/dettes" className="text-small text-accent-strong hover:underline">{msg("wealth.patrimoineEnsemble.voir_les_dettes")}</Link>
        </div>

        {/* Valorisation des investissements cotés : les deux bases, toujours visibles */}
        <div className="lg:border-l lg:border-line lg:pl-8">
          <h2 className="text-h2 text-ink">{msg("wealth.patrimoineEnsemble.investissements_cotes")}</h2>
          <dl className="grid grid-cols-2 gap-4 mt-4">
            <div>
              <dt className="text-xs text-muted">{msg("wealth.patrimoineEnsemble.prix_d_acquisition")}</dt>
              <dd className="text-lg font-semibold tabular-nums"><Amount value={w.listedCost} digits={0} /></dd>
              <p className="text-xs text-muted">{listedSplit.employer > 0 ? <>{msg("wealth.patrimoineEnsemble.votre_argent")}<Amount value={listedSplit.own} digits={0} />{msg("wealth.patrimoineEnsemble.apport_de_l_employeur")}<Amount value={listedSplit.employer} digits={0} />{listedSplit.reinvested > 0 && <>{msg("wealth.patrimoineEnsemble.dividendes_reinvestis")}<Amount value={listedSplit.reinvested} digits={0} /></>}</> : "Ce que vous avez payé (frais compris) pour les titres détenus"}</p>
            </div>
            <div>
              <dt className="text-xs text-muted flex items-center gap-1.5">Valeur de marché
                {s.pricesReady && (mv.unpriced.length + mv.excluded.length > 0 ? <StatusBadge status="missing" /> : mv.stale.length > 0 ? <StatusBadge status="stale" /> : <StatusBadge status="live" />)}
              </dt>
              <dd className="text-lg font-semibold tabular-nums">{s.pricesReady ? <Amount value={mv.pricedTotal} digits={0} /> : <span className="text-gray-400">{msg("wealth.patrimoineEnsemble.chargement")}</span>}</dd>
              <p className="text-xs text-muted">{mv.complete ? "Quantité × dernier prix (cours, VNI, relevé)" : "Positions avec un prix valide uniquement"}</p>
            </div>
          </dl>
          {s.pricesReady && s.positions.length > 0 && !mv.complete && (
            <p className="text-small text-muted">{msg("wealth.patrimoineEnsemble.plus_value_latente_non")}</p>
          )}
          {s.pricesReady && s.positions.length > 0 && mv.complete && (
            <p className={`text-sm mt-4 tabular-nums ${gain >= 0 ? "text-positive" : "text-negative"}`}>
              Plus-value latente : {gain >= 0 ? "+" : "−"}<Amount value={Math.abs(gain)} />
              {w.listedCost > 0 && ` (${formatPct((gain / w.listedCost) * 100, 1, true)})`}
              {listedSplit.employer > 0 && <span className="block text-caption text-muted">Prix d'acquisition dont apport de l'employeur <Amount value={listedSplit.employer} digits={0} /> (non compté comme plus-value)</span>}
            </p>
          )}
          <Link href="/patrimoine/investissements" className="inline-block text-sm text-accent-strong font-medium mt-4">{msg("wealth.patrimoineEnsemble.voir_les_positions_2")}</Link>
        </div>
      </section>

      <section aria-label={msg("wealth.patrimoineEnsemble.evolution_du_patrimoine")}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h2 className="text-h2 text-ink">{msg("wealth.patrimoineEnsemble.evolution")}</h2>
          <p className="text-xs text-muted">Patrimoine net en fin de mois : liquidités + investissements {market ? "en valeur de marché" : "au prix d'acquisition"} + non coté − dettes, tout à la même date</p>
        </div>
        {evolution.length > 0 ? (
          <div>
            <ChartFrame title={msg("wealth.patrimoineEnsemble.liquidites_et_investissements")} question={`${evolution[0].label} → ${evolution[evolution.length - 1].label}, empilés`}
              summary={`${evolution.length - missingMonths.length} mois avec solde sur ${evolution.length}. Aires empilées : actifs ; ligne : patrimoine net (dettes déduites). Un mois sans solde saisi est un trou, pas un zéro.`}
              table={{ columns: [{ label: msg("wealth.patrimoineEnsemble.mois") }, { label: msg("wealth.patrimoineEnsemble.liquidites"), numeric: true }, { label: `Investissements (${basisNote})`, numeric: true }, { label: msg("wealth.patrimoineEnsemble.non_cote"), numeric: true }, { label: "Patrimoine net", numeric: true }],
                rows: evolution.map((e) => [e.label, e.Liquidités, e.Investissements, e["Non coté"], e["Patrimoine net"]]) }}>
            <LazyChart width="100%" height={280}>
              <ComposedChart data={evolution}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: AXIS_LINE }} minTickGap={16} />
                <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} tickLine={false} axisLine={false} />
                <Tooltip content={<MoneyTooltip statusKey="status" />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area isAnimationActive={false} type="linear" dataKey="Liquidités" stackId="1" stroke={VIZ[0]} fill={VIZ[0]} fillOpacity={0.18} strokeWidth={1.5} />
                <Area isAnimationActive={false} type="linear" dataKey="Investissements" stackId="1" stroke={VIZ[1]} fill={VIZ[1]} fillOpacity={0.22} strokeWidth={1.5} />
                {hasUnlisted && <Area isAnimationActive={false} type="linear" dataKey="Non coté" stackId="1" stroke={VIZ[3]} fill={VIZ[3]} fillOpacity={0.22} strokeWidth={1.5} />}
                <ChartLine isAnimationActive={false} type="linear" dataKey="Patrimoine net" stroke={INK} strokeWidth={2} dot={false} connectNulls={false} />
              </ComposedChart>
            </LazyChart>
            {missingMonths.length > 0 && (
              <p className="text-caption text-muted mt-2">Solde manquant : {missingMonths.map((m) => m.label).join(", ")} · <Link href={`/input?periode=${missingMonths[0].year}-${String(missingMonths[0].month).padStart(2, "0")}`} className="text-accent-strong hover:underline">{msg("wealth.patrimoineEnsemble.completer_la_saisie")}</Link></p>
            )}
            </ChartFrame>
          </div>
        ) : (
          <EmptyState title={msg("wealth.patrimoineEnsemble.pas_encore_d_historique")} hint={msg("wealth.patrimoineEnsemble.renseignez_un_solde_de")} />
        )}
      </section>

      <HouseholdWealth myWealth={s.netWorthCost} asOf={s.liquidBalance != null ? s.wealthAsOf : null} refDate={s.referenceDate} />
    </div>
  );
}
