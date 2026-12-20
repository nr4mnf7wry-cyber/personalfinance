"use client";

import { num } from "@/lib/format";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";

import { useEffect, useMemo, useState } from "react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import PageHeader from "@/components/ui/PageHeader";
import { PrimaryKpi } from "@/components/ui/Kpi";
import InfoTip from "@/components/ui/InfoTip";
import { PageSkeleton, ErrorState, EmptyState } from "@/components/ui/States";
import { Money } from "@/components/BlurToggle";
import PrivateInvestments from "@/components/PrivateInvestments";
import PositionsPanel from "@/components/investments/PositionsPanel";
import TransactionsPanel from "@/components/investments/TransactionsPanel";
import EmployerEquityPanel from "@/components/investments/EmployerEquityPanel";
import SplitBar from "@/components/investments/SplitBar";
import { capitalSplit } from "@/lib/employerEquity";
import IncomeCostsPanel from "@/components/investments/IncomeCostsPanel";
import AllocationPanel from "@/components/investments/AllocationPanel";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePreferences } from "@/lib/usePreferences";
import { computePerformance } from "@/lib/portfolioPerformance";
import { periodStart, PeriodKey, PERIOD_LABEL } from "@/lib/performance";
import { portfolioAt, DEFAULT_STALE_DAYS } from "@/lib/valuation";
import { INK, GOLD, SLATE, GRID, AXIS_TICK, TOOLTIP_STYLE, axisEuro } from "@/lib/theme";
import { MONTH_SHORT } from "@/lib/categories";
import { rateOf } from "@/lib/rates";
import { lotParts } from "@/lib/lots";

const TABS = [
  { id: "synthese", label: "Synthèse" },
  { id: "positions", label: "Positions" },
  { id: "employeur", label: "Actions de l'employeur" },
  { id: "transactions", label: "Transactions" },
  { id: "revenus", label: "Revenus et frais" },
  { id: "allocation", label: "Allocation" },
  { id: "noncote", label: "Non coté" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const pct = (x: number | null, digits = 1) => (x == null ? "—" : `${x >= 0 ? "+" : "−"}${num(Math.abs(x * 100), digits)} %`);

export default function InvestmentsPage() {
  const s = useWealthSnapshot();
  const { prefs, update } = usePreferences();
  const [tab, setTab] = useState<TabId>("synthese");
  const [period, setPeriod] = useState<PeriodKey>("ytd");

  // Onglet reflété dans l'adresse (?onglet=positions)
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("onglet") as TabId | null;
    // l'épargne-pension a maintenant sa propre page
    if ((t as string) === "pension") { window.location.replace("/patrimoine/epargne-pension"); return; }
    if (t && TABS.some((x) => x.id === t)) setTab(t);
  }, []);
  const selectTab = (t: TabId) => {
    setTab(t);
    const u = new URL(window.location.href); u.searchParams.set("onglet", t); window.history.replaceState(window.history.state, "", u.toString());
  };

  const thresholds = prefs.staleDays ?? DEFAULT_STALE_DAYS;
  const now = useMemo(() => new Date(), []);
  const tx = s.transactions as any[];
  const firstDate = tx.length ? new Date([...tx].sort((a, b) => a.date.localeCompare(b.date))[0].date) : null;

  const current = useMemo(() => portfolioAt(tx, s.instruments, s.histories, s.rates, now, thresholds), [tx, s.instruments, s.histories, s.rates, now, thresholds]);
  // Répartition de la valeur (positions valorisées uniquement, même périmètre que la valeur de marché)
  const split = useMemo(() => {
    const valuedKeys = new Set(current.items.filter((i) => i.valueEur != null).map((i) => i.key));
    return capitalSplit(current.positions.filter((p) => valuedKeys.has(p.key)), current.marketValue, s.rates);
  }, [current, s.rates]);
  // Positions sans prix valide aujourd'hui : exclues des calculs de performance (et signalées),
  // plutôt que de bloquer tout le portefeuille ou d'inventer une valeur.
  const excluded = useMemo(() => new Set(current.unavailable), [current]);
  const txIn = useMemo(() => tx.filter((t) => !excluded.has(t.instrumentId ?? t.ticker)), [tx, excluded]);
  const divIn = useMemo(() => s.dividends.filter((d: any) => !excluded.has(d.instrumentId)), [s.dividends, excluded]);
  const excludedNames = Array.from(excluded).map((k) => s.instruments.find((i: any) => i.id === k)?.name ?? k);
  const perf = useMemo(() => computePerformance({
    transactions: txIn, dividends: divIn, instruments: s.instruments, histories: s.histories, rates: s.rates,
    start: periodStart(period, now, firstDate), end: now,
  }), [txIn, divIn, s.instruments, s.histories, s.rates, period, now, firstDate]);

  const oldestPrice = current.items.map((i) => i.price?.date).filter(Boolean).sort()[0] as string | undefined;

  // Valeur de marché reconstruite en fin de mois (historique de prix) vs apports nets cumulés
  const history = useMemo(() => {
    if (!firstDate) return [];
    const out: { label: string; "Valeur de marché": number | null; "Apports nets": number }[] = [];
    const d = new Date(firstDate.getFullYear(), firstDate.getMonth() + 1, 0);
    while (d <= now) {
      const v = portfolioAt(txIn, s.instruments, s.histories, s.rates, d, thresholds);
      // apports nets = votre argent seulement (achats, frais compris − ventes) : les actions reçues de l'employeur n'y sont pas
      const contributed = txIn.filter((t) => new Date(t.date) <= d && t.lotStatus !== "forfeited").reduce((sum, t) => {
        const r = rateOf(s.rates, t.currency);
        return sum + (t.type === "vente" ? -t.amount : lotParts(t).own) * r;
      }, 0);
      out.push({ label: `${MONTH_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, "Valeur de marché": v.complete ? Math.round(v.marketValue) : null, "Apports nets": Math.round(contributed) });
      d.setDate(1); d.setMonth(d.getMonth() + 2); d.setDate(0);
    }
    return out;
  }, [firstDate, now, txIn, s.instruments, s.histories, s.rates, thresholds]);

  if (s.loading) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;

  const annual = perf.periodDays > 365;
  const items = [
    {
      label: "Rendement de l'investisseur (XIRR)",
      value: annual ? perf.xirrAnnual : perf.xirrCumulative,
      tag: annual ? "annualisé" : "cumulé",
      tip: "Ce que VOTRE argent a rapporté, en tenant compte du moment de chaque versement et retrait. Deux personnes avec les mêmes placements peuvent avoir un XIRR différent.",
    },
    {
      label: "Rendement des placements (TWR)",
      value: annual ? perf.twrAnnual : perf.twrCumulative,
      tag: annual ? "annualisé" : "cumulé",
      tip: "Performance des placements eux-mêmes, indépendamment de vos versements. C'est la mesure à comparer avec un indice ou un fonds.",
    },
  ];

  return (
    <div>
      <PageHeader title="Investissements" subtitle="Valeur, performance, revenus, frais et allocation">
        <label className="sr-only" htmlFor="period">Période</label>
        <select id="period" value={period} onChange={(e) => setPeriod(e.target.value as PeriodKey)} className="text-sm border border-gray-300 rounded-lg px-3 py-2 bg-surface">
          {(Object.keys(PERIOD_LABEL) as PeriodKey[]).map((k) => <option key={k} value={k}>{PERIOD_LABEL[k]}</option>)}
        </select>
      </PageHeader>

      <nav aria-label="Sections des investissements" className="-mx-4 px-4 sm:mx-0 sm:px-0 mb-8 overflow-x-auto no-scrollbar">
        <ul className="flex gap-1 border-b border-line min-w-max">
          {TABS.map((t) => (
            <li key={t.id}>
              <button onClick={() => selectTab(t.id)} aria-current={tab === t.id ? "page" : undefined}
                className={`text-sm px-3 py-2 border-b-2 -mb-px whitespace-nowrap ${tab === t.id ? "border-accent text-ink font-medium" : "border-transparent text-muted hover:text-ink"}`}>
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {tab === "synthese" && (
        tx.length === 0 ? (
          <EmptyState title="Aucun investissement enregistré" hint="Ajoutez une première transaction (achat d'action, d'ETF ou versement d'épargne-pension)." />
        ) : (
          <div className="space-y-10">
            <section>
              <PrimaryKpi
                label={`Valeur de marché${current.complete ? "" : " (positions valorisées)"}`}
                value={current.marketValue}
                note={<>
                  {oldestPrice ? `Prix au ${new Date(oldestPrice).toLocaleDateString("fr-BE")} au plus ancien` : "Aucun prix"}
                  {current.stale.length > 0 && ` · ${current.stale.length} prix périmé${current.stale.length > 1 ? "s" : ""}`}
                  {!current.complete && ` · ${current.unavailable.length} position${current.unavailable.length > 1 ? "s" : ""} sans prix`}
                </>}
              />
              <p className="text-sm mt-2 tabular-nums">
                <span className="text-muted">Résultat — {PERIOD_LABEL[period].toLowerCase()} : </span>
                {perf.periodResult == null ? <span className="text-muted">indisponible</span> : (
                  <span className={perf.periodResult >= 0 ? "text-positive" : "text-negative"}>{perf.periodResult >= 0 ? "+" : "−"}<Money value={Math.abs(perf.periodResult)} /></span>
                )}
                <InfoTip text="Variation de valeur sur la période, après déduction de vos versements (votre argent) et ajout de vos retraits et dividendes nets. Les actions reçues de votre employeur ne sont pas des versements : elles font partie du résultat. Frais et taxes inclus." />
              </p>
              {perf.employerContributions > 0 && (
                <p className="text-small text-muted mt-1">dont actions reçues de l'employeur sur la période : <Money value={perf.employerContributions} digits={0} /></p>
              )}
              <div className="mt-5 max-w-3xl">
                <SplitBar own={split.own} employer={split.employer} reinvested={split.reinvested} gain={split.gain} marketValue={current.marketValue} />
              </div>

              <dl className="grid grid-cols-1 min-[400px]:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 border-t border-line pt-4 mt-5">
                {items.map((i) => (
                  <div key={i.label}>
                    <dt className="text-xs text-muted">{i.label}<InfoTip text={i.tip} /></dt>
                    <dd className={`text-base font-semibold tabular-nums mt-0.5 ${i.value == null ? "text-gray-400" : i.value >= 0 ? "text-positive" : "text-negative"}`}>
                      {pct(i.value)} {i.value != null && <span className="text-xs font-normal text-muted">{i.tag}</span>}
                    </dd>
                  </div>
                ))}
                <div>
                  <dt className="text-xs text-muted">Résultat latent<InfoTip text="Valeur de marché actuelle − prix d'acquisition des positions encore détenues (votre argent + valeur à la réception des actions de l'employeur). Rien n'est encore encaissé." /></dt>
                  <dd className={`text-base font-semibold tabular-nums mt-0.5 ${perf.unrealized == null ? "text-gray-400" : perf.unrealized >= 0 ? "text-positive" : "text-negative"}`}>
                    {perf.unrealized == null ? "—" : <>{perf.unrealized >= 0 ? "+" : "−"}<Money value={Math.abs(perf.unrealized)} /></>}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Résultat réalisé<InfoTip text="Gains ou pertes des ventes de la période, lot par lot (premiers achetés, premiers vendus) : prix de vente − frais et taxes de la vente − valeur d'acquisition des lots vendus (prix payé et frais d'achat ; valeur à la réception pour les actions de l'employeur)." /></dt>
                  <dd className={`text-base font-semibold tabular-nums mt-0.5 ${perf.realized == null ? "text-gray-400" : perf.realized >= 0 ? "text-ink" : "text-negative"}`}>
                    {perf.realized == null ? "—" : <>{perf.realized >= 0 ? "+" : "−"}<Money value={Math.abs(perf.realized)} /></>}
                  </dd>
                </div>
              </dl>
              {perf.reasons.length > 0 && (
                <ul className="mt-4 text-xs text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2 space-y-0.5">
                  {perf.reasons.map((r) => <li key={r}>{r}</li>)}
                </ul>
              )}
              {excludedNames.length > 0 && (
                <p className="mt-4 text-xs text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2">
                  Performance calculée hors {excludedNames.join(", ")} (prix ou taux indisponible aujourd'hui).
                </p>
              )}
              <p className="text-xs text-muted mt-3">Montants en devise convertis au taux de change actuel. Rendements avant impôts.</p>
            </section>

            <section aria-label="Évolution">
              <div className="flex items-baseline justify-between mb-3">
                <h2 className="text-base font-semibold">Évolution</h2>
                <p className="text-xs text-muted">Fin de mois, d'après l'historique des prix</p>
              </div>
              <div className="card p-4">
                <ChartFrame title="Valeur de marché et apports nets" question="Mes placements valent-ils plus que ce que j'y ai mis ?"
                  summary={history.length ? `Fin ${history[history.length - 1].label} : ${history[history.length - 1]["Valeur de marché"] == null ? "valeur de marché non disponible" : (history[history.length - 1]["Valeur de marché"]! >= history[history.length - 1]["Apports nets"] ? "valeur au-dessus des apports" : "valeur sous les apports")}. Apports en pointillés.` : "Pas de données."}
                  table={{ columns: [{ label: "Mois" }, { label: "Valeur de marché", numeric: true }, { label: "Apports nets", numeric: true }], rows: history.map((h) => [h.label, h["Valeur de marché"], h["Apports nets"]]) }}>
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={history}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} minTickGap={16} />
                    <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} tickLine={false} axisLine={false} />
                    <Tooltip content={<MoneyTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="Valeur de marché" stroke={INK} strokeWidth={2} dot={false} connectNulls={false} />
                    <Line type="stepAfter" dataKey="Apports nets" stroke={GOLD} strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
                {history.some((h) => h["Valeur de marché"] == null) && (
                  <p className="text-xs text-muted mt-2">Les mois sans prix pour toutes les positions ne sont pas tracés (pas de valeur inventée).</p>
                )}
                </ChartFrame>
              </div>
            </section>
          </div>
        )
      )}

      {tab === "positions" && <PositionsPanel snapshot={s} thresholds={thresholds} />}
      {tab === "transactions" && <TransactionsPanel instruments={s.instruments} transactions={tx} plans={prefs.employerPlans ?? []} onChanged={() => { s.refresh(); s.refreshPrices(); }} />}
      {tab === "employeur" && <EmployerEquityPanel snapshot={s} prefs={prefs} update={update} onAddLot={() => selectTab("transactions")} />}
      {tab === "revenus" && <IncomeCostsPanel snapshot={s} items={current.items} onChanged={s.refreshPrices} />}
      {tab === "allocation" && <AllocationPanel snapshot={s} items={current.items} prefs={prefs} update={update} />}
      {tab === "noncote" && <PrivateInvestments />}
    </div>
  );
}
