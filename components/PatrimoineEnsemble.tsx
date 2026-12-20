"use client";

import { num } from "@/lib/format";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";

import { useMemo } from "react";
import Link from "next/link";
import { ResponsiveContainer, AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip, Legend } from "recharts";
import ValuationSwitch, { DataAsOf } from "@/components/wealth/ValuationSwitch";
import StatusBadge from "@/components/ui/StatusBadge";
import { portfolioAt } from "@/lib/valuation";
import { holdings, investedCapital, liquidBalanceOfMonth } from "@/lib/metrics";
import { lotMethods } from "@/lib/lots";
import { formatPct } from "@/lib/format";
import { Money } from "@/components/BlurToggle";
import { PageSkeleton, ErrorState, EmptyState } from "@/components/ui/States";
import PageHeader from "@/components/ui/PageHeader";
import { wealthChange, wealthStatus } from "@/lib/wealthKpi";
import { fillMonthGaps } from "@/lib/series";
import { capitalSplit } from "@/lib/employerEquity";
import { PrimaryKpi } from "@/components/ui/Kpi";
import { buttonClass } from "@/components/ui/Button";
import HouseholdWealth from "@/components/HouseholdWealth";
import { MONTH_LABELS, MONTH_SHORT } from "@/lib/categories";
import { computeWealthEvolution } from "@/lib/wealth";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { setValuationBasis } from "@/lib/useValuationBasis";
import { VALUATION_LABEL } from "@/lib/metrics";
import { VIZ, EMPLOYER, NEGATIVE, GRID, AXIS_TICK, AXIS_LINE, axisEuro } from "@/lib/theme";

type Line = { key: string; label: string; value: number; color: string; note?: string };

export default function PatrimoineEnsemble() {
  const s = useWealthSnapshot();
  const listedSplit = useMemo(() => capitalSplit(s.positions, null, s.rates), [s.positions, s.rates]);

  // Évolution : liquidités de fin de mois + investissements SUR LA BASE CHOISIE (prix d'acquisition ou
  // valeur de marché à la fin de chaque mois). Mois sans solde saisi = trou, jamais 0.
  const evolution = useMemo(() => {
    if (s.loading) return [] as { label: string; year: number; month: number; Liquidités: number | null; Investissements: number | null; status?: string }[];
    const known = s.balancesCapped.filter((b: any) => b.endBalance != null).sort((a: any, b: any) => a.year - b.year || a.month - b.month);
    if (!known.length) return [];
    const ref = s.referenceDate as Date;
    const start = known[0].year * 12 + known[0].month - 1, end = ref.getFullYear() * 12 + ref.getMonth();
    const methods = lotMethods(s.instruments);
    const out = [];
    for (let k = start; k <= end; k++) {
      const y = Math.floor(k / 12), m = (k % 12) + 1, monthEnd = new Date(y, m, 0, 23, 59, 59);
      const liquid = liquidBalanceOfMonth(s.balancesCapped, y, m);
      let invest: number, status: string | undefined;
      if (s.valuationBasis === "market") {
        const p = portfolioAt(s.transactions, s.instruments, s.histories, s.rates, monthEnd);
        invest = p.marketValue + p.costOfUnvalued;
        if (!p.complete) status = "Prix manquants : positions comptées à leur prix d'acquisition";
      } else invest = investedCapital(holdings(s.transactions, monthEnd, methods), s.rates).total;
      out.push({ label: `${MONTH_SHORT[m - 1]} ${String(y).slice(2)}`, year: y, month: m, Liquidités: liquid, Investissements: liquid == null ? null : invest,
        status: liquid == null ? "Solde de fin de mois manquant" : status });
    }
    return out;
  }, [s.loading, s.balancesCapped, s.referenceDate, s.valuationBasis, s.transactions, s.instruments, s.histories, s.rates]);

  if (s.loading) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  if (s.entries.length === 0 && s.liquidBalance == null && s.positions.length === 0) {
    return (
      <EmptyState
        title="Votre patrimoine apparaîtra ici"
        hint="Renseignez le solde de votre compte dans la saisie du mois, puis vos investissements et dettes éventuels."
        action={<Link href="/input" className={buttonClass("primary")}>Faire ma première saisie</Link>}
      />
    );
  }

  const gain = s.marketValueInfo.pricedTotal - s.listedInvestedCapital;
  const mv = s.marketValueInfo;
  const market = s.valuationBasis === "market";

  // Bilan : chaque position classée une seule fois (épargne-pension, actions de l'employeur, autres cotés)
  const groups = { listed: 0, pension: 0, employer: 0 };
  for (const it of s.portfolio.items as any[]) {
    const v = market ? (it.valueEur ?? it.costEur ?? 0) : (it.costEur ?? 0);
    const inst = s.instruments.find((i: any) => i.id === it.key);
    if (inst?.isPensionSavings) groups.pension += v;
    else if (s.employer.instrumentIds.has(it.key)) groups.employer += v;
    else groups.listed += v;
  }
  const basisNote = market ? "valeur de marché" : "prix d'acquisition";
  const assetLines: Line[] = [
    { key: "liquid", label: "Liquidités", value: s.liquidBalance ?? 0, color: VIZ[0], note: s.liquidBalance == null ? "aucun solde saisi" : undefined },
    { key: "listed", label: "Investissements cotés", value: groups.listed, color: VIZ[1], note: basisNote },
    { key: "pension", label: "Épargne-pension", value: groups.pension, color: VIZ[2], note: basisNote },
    { key: "employer", label: "Actions de l'employeur", value: groups.employer, color: EMPLOYER, note: s.employer.unvestedValue > 0 ? `${basisNote} · lots non acquis ${s.includeUnvested ? "inclus" : "exclus"}` : basisNote },
    ...(s.includeUnvested && s.employer.unvestedValue > 0 ? [{ key: "unvested", label: "Actions non acquises (incluses par votre choix)", value: s.employer.unvestedValue, color: VIZ[6] }] : []),
    { key: "private", label: "Non coté", value: s.privateInvestedValue, color: VIZ[3], note: "dernière valorisation" },
  ].filter((l) => l.key === "liquid" || Math.abs(l.value) > 0.005);
  const totalAssets = assetLines.reduce((a, l) => a + l.value, 0);
  const debts = s.totalDebtRemaining;
  const scale = Math.max(totalAssets, debts, 1);
  const missingMonths = evolution.filter((e) => e.Liquidités == null);

  return (
    <div className="space-y-10">
      <PageHeader title="Patrimoine" subtitle="Ce que vous possédez, ce que vous devez">
        <ValuationSwitch basis={s.valuationBasis} />
      </PageHeader>

      <section className="space-y-3">
        <PrimaryKpi label={`Patrimoine net${s.includeUnvested && s.employer.unvestedValue > 0 ? " · lots non acquis inclus" : ""}`} value={s.totalWealth} change={wealthChange(s)} status={wealthStatus(s)} />
        <DataAsOf s={s} />
      </section>

      <section className="grid lg:grid-cols-[1.15fr_1fr] gap-10 items-start">
        {/* Bilan : actifs → passifs → patrimoine net */}
        <div aria-labelledby="h-bilan">
          <h2 id="h-bilan" className="text-h2 text-ink">Bilan</h2>
          <div className="mt-3 space-y-1.5" aria-hidden="true">
            <div className="h-2.5 rounded-full overflow-hidden flex bg-gray-100" style={{ width: `${(totalAssets / scale) * 100}%` }}>
              {assetLines.filter((l) => l.value > 0).map((l) => <div key={l.key} style={{ width: `${totalAssets > 0 ? (l.value / totalAssets) * 100 : 0}%`, backgroundColor: l.color }} />)}
            </div>
            {debts > 0 && <div className="h-2.5 rounded-full" style={{ width: `${(debts / scale) * 100}%`, backgroundColor: NEGATIVE, opacity: 0.75 }} />}
          </div>
          <dl className="mt-4 text-sm">
            <dt className="text-caption uppercase tracking-wide text-muted pb-1">Actifs</dt>
            {assetLines.map((l) => (
              <div key={l.key} className="flex items-center justify-between gap-3 py-2 border-t border-line">
                <dt className="flex items-center gap-2 text-gray-700 min-w-0"><span aria-hidden="true" className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: l.color }} /><span className="truncate">{l.label}</span>{l.note && <span className="text-caption text-muted hidden sm:inline">· {l.note}</span>}</dt>
                <dd className="tabular-nums text-ink"><Money value={l.value} /></dd>
              </div>
            ))}
            <div className="flex items-center justify-between py-2 border-t border-line font-medium"><dt>Total des actifs</dt><dd className="tabular-nums"><Money value={totalAssets} /></dd></div>
            <dt className="text-caption uppercase tracking-wide text-muted pt-4 pb-1">Passifs</dt>
            <div className="flex items-center justify-between gap-3 py-2 border-t border-line">
              <dt className="flex items-center gap-2 text-gray-700"><span aria-hidden="true" className="w-2 h-2 rounded-sm" style={{ backgroundColor: NEGATIVE, opacity: 0.75 }} />Dettes (capital restant dû)</dt>
              <dd className="tabular-nums text-ink">{debts > 0 ? <>−<Money value={debts} /></> : <Money value={0} />}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5 border-t-2 border-ink/20 mt-1 font-semibold text-ink"><dt>Patrimoine net</dt><dd className="tabular-nums"><Money value={s.totalWealth} /></dd></div>
          </dl>
          <Link href="/patrimoine/dettes" className="text-small text-accent-strong hover:underline">Voir les dettes →</Link>
        </div>

        {/* Valorisation des investissements cotés : les deux bases, toujours visibles */}
        <div className="card p-5">
          <h2 className="text-h3 text-ink">Investissements cotés</h2>
          <dl className="grid grid-cols-2 gap-4 mt-4">
            <div>
              <dt className="text-xs text-muted">Prix d'acquisition</dt>
              <dd className="text-lg font-semibold tabular-nums"><Money value={s.listedInvestedCapital} /></dd>
              <p className="text-xs text-muted">{listedSplit.employer > 0 ? <>Votre argent <Money value={listedSplit.own} digits={0} /> + apport de l'employeur <Money value={listedSplit.employer} digits={0} />{listedSplit.reinvested > 0 && <> + dividendes réinvestis <Money value={listedSplit.reinvested} digits={0} /></>}</> : "Ce que vous avez payé (frais compris) pour les titres détenus"}</p>
            </div>
            <div>
              <dt className="text-xs text-muted flex items-center gap-1.5">Valeur de marché
                {s.pricesReady && (mv.unpriced.length + mv.excluded.length > 0 ? <StatusBadge status="missing" /> : mv.stale.length > 0 ? <StatusBadge status="stale" /> : <StatusBadge status="live" />)}
              </dt>
              <dd className="text-lg font-semibold tabular-nums">{s.pricesReady ? <Money value={mv.pricedTotal} /> : <span className="text-gray-400">chargement…</span>}</dd>
              <p className="text-xs text-muted">{mv.complete ? "Quantité × dernier prix (cours, VNI, relevé)" : "Positions avec un prix valide uniquement"}</p>
            </div>
          </dl>
          {s.pricesReady && s.positions.length > 0 && !mv.complete && (
            <p className="text-sm mt-4 text-muted">Plus-value latente non calculable : cours ou taux manquants.</p>
          )}
          {s.pricesReady && s.positions.length > 0 && mv.complete && (
            <p className={`text-sm mt-4 tabular-nums ${gain >= 0 ? "text-positive" : "text-negative"}`}>
              Plus-value latente : {gain >= 0 ? "+" : "−"}<Money value={Math.abs(gain)} />
              {s.listedInvestedCapital > 0 && ` (${formatPct((gain / s.listedInvestedCapital) * 100, 1, true)})`}
            </p>
          )}
          {s.pricesReady && mv.unpriced.length > 0 && (
            <p className="text-xs text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2 mt-3">
              Prix indisponible pour {mv.unpriced.join(", ")} : exclu{mv.unpriced.length > 1 ? "s" : ""} de la valeur de marché{market ? " et compté à son prix d'acquisition dans le patrimoine net" : ""}.
            </p>
          )}
          {s.pricesReady && mv.stale.length > 0 && (
            <p className="text-xs text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2 mt-3">
              Prix périmé pour {mv.stale.join(", ")} — <Link href="/patrimoine/investissements?vue=positions" className="underline">voir les positions</Link>.
            </p>
          )}
          {mv.excluded.length > 0 && (
            <p className="text-xs text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2 mt-3">
              Taux de change indisponible : {mv.excluded.join(", ")} exclu{mv.excluded.length > 1 ? "s" : ""} des totaux.
            </p>
          )}
          <Link href="/patrimoine/investissements" className="inline-block text-sm text-accent-strong font-medium mt-4">Voir les positions →</Link>
        </div>
      </section>

      <section aria-label="Évolution du patrimoine">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <h2 className="text-h2 text-ink">Évolution</h2>
          <p className="text-xs text-muted">Liquidités en fin de mois + investissements {market ? "en valeur de marché en fin de mois" : "au prix d'acquisition"}</p>
        </div>
        {evolution.length > 0 ? (
          <div className="card p-4">
            <ChartFrame title="Liquidités et investissements" question={`${evolution[0].label} → ${evolution[evolution.length - 1].label}, empilés`}
              summary={`${evolution.length - missingMonths.length} mois avec solde sur ${evolution.length}. Un mois sans solde saisi est un trou, pas un zéro.`}
              table={{ columns: [{ label: "Mois" }, { label: "Liquidités", numeric: true }, { label: `Investissements (${basisNote})`, numeric: true }, { label: "Total", numeric: true }],
                rows: evolution.map((w) => [w.label, w.Liquidités, w.Investissements, w.Liquidités == null ? null : w.Liquidités + (w.Investissements ?? 0)]) }}>
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={evolution}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: AXIS_LINE }} minTickGap={16} />
                <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} tickLine={false} axisLine={false} />
                <Tooltip content={<MoneyTooltip statusKey="status" />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="linear" dataKey="Liquidités" stackId="1" stroke={VIZ[0]} fill={VIZ[0]} fillOpacity={0.18} strokeWidth={1.5} />
                <Area type="linear" dataKey="Investissements" stackId="1" stroke={VIZ[1]} fill={VIZ[1]} fillOpacity={0.22} strokeWidth={1.5} />
              </AreaChart>
            </ResponsiveContainer>
            {missingMonths.length > 0 && (
              <p className="text-caption text-muted mt-2">Solde manquant : {missingMonths.map((m) => m.label).join(", ")} · <Link href={`/input?periode=${missingMonths[0].year}-${String(missingMonths[0].month).padStart(2, "0")}`} className="text-accent-strong hover:underline">Compléter la saisie</Link></p>
            )}
            </ChartFrame>
          </div>
        ) : (
          <EmptyState title="Pas encore d'historique" hint="Renseignez un solde de fin de mois dans la saisie pour voir l'évolution se construire." />
        )}
      </section>

      <HouseholdWealth myWealth={s.netWorthCost} />
    </div>
  );
}
