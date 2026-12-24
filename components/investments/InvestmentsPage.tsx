"use client";


import { useEffect, useMemo, useState } from "react";
import { ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import { MoneyTooltip, MONEY_AXIS, ChartFrame } from "@/components/charts/kit";
import LazyChart from "@/components/charts/LazyChart";
import { Note } from "@/components/help/Help";
import AllocationPanel from "@/components/investments/AllocationPanel";
import EmployerBlock from "@/components/investments/EmployerBlock";
import IncomeCostsPanel from "@/components/investments/IncomeCostsPanel";
import PensionPanel from "@/components/investments/PensionPanel";
import PlansEditor from "@/components/investments/PlansEditor";
import PositionsPanel from "@/components/investments/PositionsPanel";
import SplitBar from "@/components/investments/SplitBar";
import TransactionsPanel from "@/components/investments/TransactionsPanel";
import Amount from "@/components/ui/Amount";
import { fieldBase } from "@/components/ui/Field";
import InfoTip from "@/components/ui/InfoTip";
import { PrimaryKpi } from "@/components/ui/Kpi";
import PageHeader from "@/components/ui/PageHeader";
import Segmented from "@/components/ui/Segmented";
import { PageSkeleton, ErrorState, EmptyState } from "@/components/ui/States";
import PrivateInvestments from "@/components/wealth/PrivateInvestments";
import { MONTH_SHORT } from "@/lib/budget/categories";
import { capitalSplit } from "@/lib/finance/employerEquity";
import { lotParts } from "@/lib/finance/lots";
import { periodStart, PeriodKey, PERIOD_LABEL } from "@/lib/finance/performance";
import { computePerformance } from "@/lib/finance/portfolioPerformance";
import { portfolioAt, DEFAULT_STALE_DAYS } from "@/lib/finance/valuation";
import { formatDate, num } from "@/lib/format";
import { rateOf } from "@/lib/fx/rates";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/investments";
import { VIZ, POSITIVE, NEGATIVE, GRID, AXIS_TICK, axisEuro } from "@/lib/theme";

const TABS = [
  { id: "synthese", label: msg("investments.taxSheet.synthese") },
  { id: "positions", label: msg("investments.investmentsPage.positions") },
  { id: "transactions", label: msg("investments.investmentsPage.transactions") },
  { id: "revenus", label: msg("investments.investmentsPage.revenus_et_frais") },
  { id: "allocation", label: msg("investments.investmentsPage.allocation") },
  { id: "pension", label: "Épargne-pension" },
  { id: "noncote", label: msg("investments.patrimoineEnsemble.non_cote") },
] as const;
type TabId = (typeof TABS)[number]["id"];

const pct = (x: number | null, digits = 1) => (x == null ? "—" : `${x >= 0 ? "+" : "−"}${num(Math.abs(x * 100), digits)} %`);

export default function InvestmentsPage() {
  const s = useWealthSnapshot();
  const { prefs, update } = usePreferences();
  const [tab, setTab] = useState<TabId>("synthese");
  const [period, setPeriod] = useState<PeriodKey>("ytd");

  // Vue reflétée dans l'adresse (?vue=positions ; l'ancien ?onglet= reste accepté)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = (q.get("vue") ?? q.get("onglet")) as TabId | null;
    // anciennes adresses : actions de l'employeur → Positions filtrées
    if ((t as string) === "employeur") { setTab("positions"); return; }
    if (t && TABS.some((x) => x.id === t)) setTab(t);
  }, []);
  const selectTab = (t: TabId) => {
    setTab(t);
    const u = new URL(window.location.href); u.searchParams.delete("onglet"); u.searchParams.set("vue", t); window.history.replaceState(window.history.state, "", u.toString());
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

  const [showBand, setShowBand] = useState(true);
  // Bandes de résultat latent entre la valeur et votre argent investi (vert au-dessus, rouge en dessous)
  const historyBands = useMemo(() => history.map((h) => {
    const v = h["Valeur de marché"], c = h["Apports nets"];
    return { ...h, gain: v != null && v >= c ? [c, v] : null, loss: v != null && v < c ? [v, c] : null };
  }), [history]);

  if (s.loading) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;

  const annual = perf.periodDays > 365;
  // Pourquoi XIRR et TWR diffèrent : explication en une phrase quand l'écart dépasse 1 point
  const xv = annual ? perf.xirrAnnual : perf.xirrCumulative, tv = annual ? perf.twrAnnual : perf.twrCumulative;
  const xirrTwrNote = xv != null && tv != null && Math.abs(xv - tv) > 0.01
    ? (perf.employerContributions > 0 && xv > tv
      ? "Votre rendement personnel (XIRR) est supérieur au rendement des placements (TWR) : les actions offertes par votre employeur comptent comme un gain pour votre argent, alors que le TWR ne mesure que l'évolution du cours après leur réception."
      : xv > tv
        ? "Votre rendement personnel (XIRR) est supérieur au rendement des placements (TWR) : vous avez investi davantage avant les périodes de hausse, ou retiré avant une baisse. Le moment de vos versements a joué en votre faveur."
        : "Votre rendement personnel (XIRR) est inférieur au rendement des placements (TWR) : une part importante de vos versements a été faite avant une baisse ou après une hausse. Le moment de vos versements a joué en votre défaveur.")
    : null;
  const items = [
    {
      label: msg("investments.investmentsPage.rendement_de_l_investisseur"),
      value: annual ? perf.xirrAnnual : perf.xirrCumulative,
      tag: annual ? "annualisé" : "cumulé",
      tip: "Ce que VOTRE argent a rapporté, en tenant compte du moment de chaque versement et retrait. Deux personnes avec les mêmes placements peuvent avoir un XIRR différent.",
    },
    {
      label: msg("investments.investmentsPage.rendement_des_placements_twr"),
      value: annual ? perf.twrAnnual : perf.twrCumulative,
      tag: annual ? "annualisé" : "cumulé",
      tip: "Performance des placements eux-mêmes, indépendamment de vos versements. C'est la mesure à comparer avec un indice ou un fonds.",
    },
  ];

  return (
    <div>
      <PageHeader title={msg("investments.adminDashboard.investissements")}>
        <label className="sr-only" htmlFor="period">{msg("investments.flowsHistory.periode")}</label>
        <select id="period" value={period} onChange={(e) => setPeriod(e.target.value as PeriodKey)} className={`${fieldBase} px-3 py-2`}>
          {(Object.keys(PERIOD_LABEL) as PeriodKey[]).map((k) => <option key={k} value={k}>{PERIOD_LABEL[k]}</option>)}
        </select>
      </PageHeader>

      {/* Contrôle segmenté (pas un 3e niveau d'onglets) : change la vue de cette page */}
      <div className="mb-8"><Segmented label={msg("investments.investmentsPage.vues_des_investissements")} items={TABS} value={tab} onChange={selectTab} /></div>

      {tab === "synthese" && (
        tx.length === 0 ? (
          <EmptyState title={msg("investments.investmentsPage.aucun_investissement_enregistre")} hint={msg("investments.investmentsPage.ajoutez_une_premiere_transaction")} />
        ) : (
          <div className="space-y-10">
            <section>
              <PrimaryKpi
                label={`Valeur de marché${current.complete ? "" : " (positions valorisées)"}`}
                value={current.marketValue}
                note={<span className="inline-flex flex-wrap items-center gap-1.5">
                  {oldestPrice ? `Cours au ${formatDate(oldestPrice)} (plus ancien cours utilisé)` : "Aucun cours"}
                  {current.stale.length > 0 && <button type="button" onClick={() => selectTab("positions")} className="rounded bg-warning-soft text-warning px-1.5 py-0.5 hover:underline">{current.stale.length} cours périmé{current.stale.length > 1 ? "s" : ""} →</button>}
                  {!current.complete && <button type="button" onClick={() => selectTab("positions")} className="rounded bg-negative-soft text-negative px-1.5 py-0.5 hover:underline">{current.unavailable.length} position{current.unavailable.length > 1 ? "s" : ""} sans cours →</button>}
                </span>}
              />
              <p className="text-sm mt-2 tabular-nums">
                <span className="text-muted">Résultat — {PERIOD_LABEL[period].toLowerCase()} : </span>
                {perf.periodResult == null ? <span className="text-muted">{msg("investments.positionsPanel.indisponible")}</span> : (
                  <span className={perf.periodResult >= 0 ? "text-positive" : "text-negative"}>{perf.periodResult >= 0 ? "+" : "−"}<Amount value={Math.abs(perf.periodResult)} /></span>
                )}
                <InfoTip text={msg("investments.investmentsPage.variation_de_valeur_sur")} />
              </p>
              {perf.employerContributions > 0 && (
                <p className="text-small text-muted mt-1">dont actions reçues de l'employeur sur la période : <Amount value={perf.employerContributions} digits={0} /></p>
              )}
              <div className="mt-6"><EmployerBlock s={s} prefs={prefs} /></div>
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
                  <dt className="text-xs text-muted">{msg("investments.positionsPanel.resultat_latent")}<InfoTip text={msg("investments.investmentsPage.valeur_de_marche_actuelle")} /></dt>
                  <dd className={`text-base font-semibold tabular-nums mt-0.5 ${perf.unrealized == null ? "text-gray-400" : perf.unrealized >= 0 ? "text-positive" : "text-negative"}`}>
                    {perf.unrealized == null ? "—" : <>{perf.unrealized >= 0 ? "+" : "−"}<Amount value={Math.abs(perf.unrealized)} /></>}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">{msg("investments.investmentsPage.resultat_realise")}<InfoTip text={msg("investments.investmentsPage.gains_ou_pertes_des")} /></dt>
                  <dd className={`text-base font-semibold tabular-nums mt-0.5 ${perf.realized == null ? "text-gray-400" : perf.realized >= 0 ? "text-ink" : "text-negative"}`}>
                    {perf.realized == null ? "—" : <>{perf.realized >= 0 ? "+" : "−"}<Amount value={Math.abs(perf.realized)} /></>}
                  </dd>
                </div>
              </dl>
              {xirrTwrNote && <p className="mt-3 text-small text-gray-700 max-w-3xl">{xirrTwrNote}</p>}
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
              <p className="text-caption text-muted mt-3 inline-flex items-center gap-1">{msg("investments.investmentsPage.notes_de_calcul")}<InfoTip text={`Montants en devise convertis au taux de change actuel. Rendements avant impôts. ${annual ? "Rendements annualisés (période de plus d'un an)." : "Rendements cumulés sur la période (moins d'un an : pas d'annualisation)."} Période : ${PERIOD_LABEL[period].toLowerCase()}.`} /></p>
            </section>

            <section aria-label={msg("investments.patrimoineEnsemble.evolution")}>
              <div className="flex items-baseline justify-between mb-3">
                <h2 className="text-base font-semibold">{msg("investments.patrimoineEnsemble.evolution")}</h2>
                <p className="text-xs text-muted">{msg("investments.investmentsPage.fin_de_mois_d")}</p>
              </div>
              <div className="card p-4">
                <ChartFrame title={msg("investments.investmentsPage.valeur_de_marche_et")} question={msg("investments.investmentsPage.mes_placements_valent_ils")}
                  actions={<label className="flex items-center gap-1.5 text-caption text-muted"><input type="checkbox" checked={showBand} onChange={(e) => setShowBand(e.target.checked)} />{msg("investments.investmentsPage.resultat_latent")}</label>}
                  summary={history.length ? `Fin ${history[history.length - 1].label} : ${history[history.length - 1]["Valeur de marché"] == null ? "valeur de marché non disponible" : (history[history.length - 1]["Valeur de marché"]! >= history[history.length - 1]["Apports nets"] ? "valeur au-dessus de votre argent investi" : "valeur sous votre argent investi")}. Votre argent investi : ligne en escalier pointillée.` : "Pas de données."}
                  table={{ columns: [{ label: msg("investments.patrimoineEnsemble.mois") }, { label: msg("investments.positionsPanel.valeur_de_marche"), numeric: true }, { label: msg("investments.investmentsPage.votre_argent_investi"), numeric: true }], rows: history.map((h) => [h.label, h["Valeur de marché"], h["Apports nets"]]) }}>
                <LazyChart width="100%" height={260}>
                  <ComposedChart data={historyBands}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} minTickGap={16} />
                    <YAxis className={MONEY_AXIS} tick={AXIS_TICK} tickFormatter={axisEuro} width={56} tickLine={false} axisLine={false} />
                    <Tooltip content={<MoneyTooltip hideKeys={["gain", "loss"]} />} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {showBand && <Area type="linear" dataKey="gain" name="Plus-value latente" stroke="none" fill={POSITIVE} fillOpacity={0.14} legendType="square" isAnimationActive={false} />}
                    {showBand && <Area type="linear" dataKey="loss" name="Moins-value latente" stroke="none" fill={NEGATIVE} fillOpacity={0.14} legendType="square" isAnimationActive={false} />}
                    <Line isAnimationActive={false} type="linear" dataKey="Valeur de marché" stroke={VIZ[0]} strokeWidth={2} dot={false} connectNulls={false} />
                    <Line isAnimationActive={false} type="stepAfter" dataKey="Apports nets" name="Votre argent investi" stroke={VIZ[1]} strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
                  </ComposedChart>
                </LazyChart>
                {history.some((h) => h["Valeur de marché"] == null) && (
                  <Note>{msg("investments.investmentsPage.les_mois_sans_prix")}</Note>
                )}
                </ChartFrame>
              </div>
            </section>
          </div>
        )
      )}

      {tab === "positions" && <PositionsPanel snapshot={s} thresholds={thresholds} />}
      {tab === "transactions" && (
        <div className="space-y-10">
          <TransactionsPanel instruments={s.instruments} transactions={tx} plans={prefs.employerPlans ?? []} onChanged={() => { s.refresh(); s.refreshPrices(); }} />
          <PlansEditor plans={prefs.employerPlans ?? []} onSave={(p) => update({ employerPlans: p })} />
        </div>
      )}
      {tab === "pension" && <PensionPanel snapshot={s} items={current.items} prefs={prefs} update={update} />}
      {tab === "revenus" && <IncomeCostsPanel snapshot={s} items={current.items} onChanged={s.refreshPrices} />}
      {tab === "allocation" && <AllocationPanel snapshot={s} items={current.items} prefs={prefs} update={update} />}
      {tab === "noncote" && <PrivateInvestments />}
    </div>
  );
}
