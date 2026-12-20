"use client";

import { num } from "@/lib/format";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";

import { useMemo } from "react";
import Link from "next/link";
import { ResponsiveContainer, AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip } from "recharts";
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
import { INK, GOLD, VIZ, GRID, AXIS_TICK, AXIS_LINE, TOOLTIP_STYLE, axisEuro } from "@/lib/theme";

export default function PatrimoineEnsemble() {
  const s = useWealthSnapshot();
  const wealthSeries = useMemo(() => computeWealthEvolution(s.balancesCapped, s.transactions, s.rates), [s.balancesCapped, s.transactions, s.rates]);
  const listedSplit = useMemo(() => capitalSplit(s.positions, null, s.rates), [s.positions, s.rates]);
  const evolution = useMemo(() => fillMonthGaps(wealthSeries as any[], (y, m) => ({ year: y, month: m, liquid: null, invested: null, total: null }))
    .map((w: any) => ({ label: `${MONTH_SHORT[w.month - 1]} ${String(w.year).slice(2)}`, Liquidités: w.liquid as number | null, "Investissements": w.invested as number | null })), [wealthSeries]);

  if (s.loading) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  if (s.entries.length === 0 && s.liquidBalance == null && s.positions.length === 0) {
    return (
      <EmptyState
        title="Votre patrimoine apparaîtra ici"
        hint="Renseignez le solde de votre compte dans la saisie du mois, puis vos investissements et dettes éventuels."
        action={<Link href="/input" className={buttonClass("accent")}>Faire ma première saisie</Link>}
      />
    );
  }

  const gain = s.marketValueInfo.pricedTotal - s.listedInvestedCapital;
  const mv = s.marketValueInfo;
  const assets = (s.liquidBalance ?? 0) + s.listedPortfolioValue + s.privateInvestedValue;
  const parts = [
    { label: "Liquidités", value: s.liquidBalance ?? 0, color: INK },
    { label: `Investissements cotés (${s.valuationBasis === "market" ? "valeur de marché" : "prix d'acquisition"})`, value: s.listedPortfolioValue, color: GOLD },
    { label: "Investissements non cotés", value: s.privateInvestedValue, color: VIZ[2] },
  ];

  return (
    <div className="space-y-10">
      <PageHeader
        title="Patrimoine"
        subtitle={s.liquidAsOf ? `Liquidités au ${new Date(s.liquidAsOf.year, s.liquidAsOf.month, 0).toLocaleDateString("fr-BE")} · investissements et dettes à aujourd'hui` : "Investissements et dettes à aujourd'hui"}
      >
        <div role="radiogroup" aria-label="Base de valorisation" className="inline-flex rounded-lg border border-gray-300 p-0.5 bg-surface">
          {(["cost", "market"] as const).map((b) => (
            <button key={b} role="radio" aria-checked={s.valuationBasis === b} onClick={() => setValuationBasis(b)}
              className={`text-sm px-3 py-1.5 rounded-md ${s.valuationBasis === b ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
              {b === "cost" ? "Prix d'acquisition" : "Valeur de marché"}
            </button>
          ))}
        </div>
      </PageHeader>

      <section className="grid lg:grid-cols-[1fr_1.1fr] gap-10 items-start">
        <div>
          <PrimaryKpi label={`Patrimoine net ${VALUATION_LABEL[s.valuationBasis]}${s.includeUnvested && s.employer.unvestedValue > 0 ? " · lots non acquis inclus" : ""}`} value={s.totalWealth} change={wealthChange(s)} status={wealthStatus(s)} />
          {/* Composition : une barre proportionnelle plutôt qu'un camembert */}
          <div className="mt-6">
            <div className="h-2 w-full rounded-full overflow-hidden flex bg-gray-100" aria-hidden="true">
              {parts.filter((p) => p.value > 0).map((p) => (
                <div key={p.label} style={{ width: `${assets > 0 ? (p.value / assets) * 100 : 0}%`, backgroundColor: p.color }} />
              ))}
            </div>
            <dl className="mt-4 divide-y divide-line">
              {parts.map((p) => (
                <div key={p.label} className="flex items-center justify-between py-2.5 text-sm">
                  <dt className="flex items-center gap-2 text-muted"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />{p.label}</dt>
                  <dd className="tabular-nums text-ink"><Money value={p.value} /></dd>
                </div>
              ))}
              <div className="flex items-center justify-between py-2.5 text-sm">
                <dt className="text-muted pl-4">Dettes restantes</dt>
                <dd className="tabular-nums text-ink">{s.totalDebtRemaining > 0 ? <>−<Money value={s.totalDebtRemaining} /></> : <Money value={0} />}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Valorisation des investissements cotés : les deux bases, toujours visibles */}
        <div className="card p-5">
          <h2 className="text-sm font-semibold text-ink">Investissements cotés</h2>
          <dl className="grid grid-cols-2 gap-4 mt-4">
            <div>
              <dt className="text-xs text-muted">Prix d'acquisition</dt>
              <dd className="text-lg font-semibold tabular-nums"><Money value={s.listedInvestedCapital} /></dd>
              <p className="text-xs text-muted">{listedSplit.employer > 0 ? <>Votre argent <Money value={listedSplit.own} digits={0} /> + apport de l'employeur <Money value={listedSplit.employer} digits={0} />{listedSplit.reinvested > 0 && <> + dividendes réinvestis <Money value={listedSplit.reinvested} digits={0} /></>}</> : "Ce que vous avez payé (frais compris) pour les titres détenus"}</p>
            </div>
            <div>
              <dt className="text-xs text-muted">Valeur de marché</dt>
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
              {s.listedInvestedCapital > 0 && ` (${gain >= 0 ? "+" : "−"}${num(Math.abs((gain / s.listedInvestedCapital) * 100), 1)} %)`}
            </p>
          )}
          {s.pricesReady && mv.unpriced.length > 0 && (
            <p className="text-xs text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2 mt-3">
              Prix indisponible pour {mv.unpriced.join(", ")} : exclu{mv.unpriced.length > 1 ? "s" : ""} de la valeur de marché{s.valuationBasis === "market" ? " et compté à son prix d'acquisition dans le patrimoine net" : ""}.
            </p>
          )}
          {s.pricesReady && mv.stale.length > 0 && (
            <p className="text-xs text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2 mt-3">
              Prix périmé pour {mv.stale.join(", ")} — voir la date du prix dans Investissements.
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
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-base font-semibold">Évolution</h2>
          <p className="text-xs text-muted">Liquidités en fin de mois + investissements au prix d'acquisition</p>
        </div>
        {wealthSeries.length > 0 ? (
          <div className="card p-4">
            <ChartFrame title="Composition dans le temps" question="Comment se répartissent mes liquidités et mes investissements, mois après mois ?"
              summary={`${evolution.filter((w) => w.Liquidités != null).length} mois avec solde sur ${evolution.length}. Les mois sans solde saisi apparaissent comme des trous. Investissements à leur prix d'acquisition (hors non coté et dettes).`}
              table={{ columns: [{ label: "Mois" }, { label: "Liquidités", numeric: true }, { label: "Investissements (prix d'acquisition)", numeric: true }, { label: "Total", numeric: true }],
                rows: evolution.map((w) => [w.label, w.Liquidités, w["Investissements"], w.Liquidités == null ? null : w.Liquidités + (w["Investissements"] ?? 0)]) }}>
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={evolution}>
                <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: AXIS_LINE }} minTickGap={16} />
                <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} tickLine={false} axisLine={false} />
                <Tooltip content={<MoneyTooltip />} />
                <Area type="monotone" dataKey="Liquidités" stackId="1" stroke={VIZ[0]} fill={VIZ[0]} fillOpacity={0.18} strokeWidth={1.5} />
                <Area type="monotone" dataKey="Investissements" stackId="1" stroke={VIZ[1]} fill={VIZ[1]} fillOpacity={0.22} strokeWidth={1.5} />
              </AreaChart>
            </ResponsiveContainer>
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
