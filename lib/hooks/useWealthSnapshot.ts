"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { errorDetail, getJson, getDataVersion, sendJson } from "@/lib/api";
import { Entry, computeMonthTotals, capToCurrentMonth, Balance, savingsSummary } from "@/lib/finance/aggregate";
import { employerEquitySummary } from "@/lib/finance/employerEquity";
import { lotMethods } from "@/lib/finance/lots";
import { holdings, investedCapital } from "@/lib/finance/metrics";
import { portfolioAt } from "@/lib/finance/valuation";
import { employerShareOfNetWorth, headlineWealth, netWorthOfMonth, type WealthData } from "@/lib/finance/wealth";
import { currenciesOf } from "@/lib/fx/rates";
import { useInvestmentData } from "@/lib/hooks/useInvestmentData";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useRates } from "@/lib/hooks/useRates";
import { useSharedMemo } from "@/lib/hooks/useSharedMemo";

const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_MONTH = new Date().getMonth() + 1;

// Référence = aujourd'hui : le dernier solde de fin de mois saisi compte tout de suite, y compris celui du mois en
// cours (saisi avant la fin du mois). Le patrimoine net est valorisé ENTIÈREMENT à la date de ce solde (`wealthAsOf` :
// fin de ce mois, ou aujourd'hui pour le mois en cours — lib/finance/wealth.headlineWealth), jamais un mélange de dates.
const referenceDate = new Date();

let fxBackfillDone = false; // une fois par session (voir l'effet de rattrapage des taux)

// Cache partagé : plusieurs composants d'une même page (ou une navigation rapide entre
// pages) réutilisent la même requête au lieu de tout recharger.
type EntryRow = Entry & { common?: number; other?: boolean };
type Raw = [Entry[], Balance[], any[], any[], any[], any[]];
// Clé = version des données : réutilisé entre pages tant qu'aucune écriture n'a eu lieu (max. 60 s),
// relu dès que vous enregistrez quelque chose.
let shared: { at: number; version: number; promise: Promise<Raw> } | null = null;
const FRESH_MS = 60_000;
function loadAll(force: boolean): Promise<Raw> {
  if (!force && shared && shared.version === getDataVersion() && Date.now() - shared.at < FRESH_MS) return shared.promise;
  const get = (url: string) => getJson(url);
  const promise = Promise.all([
    get("/api/entries"), get("/api/balances"), get("/api/investments"),
    get("/api/private-investments"), get("/api/debts"), get("/api/categories"),
  ]) as Promise<Raw>;
  const at = Date.now(), version = getDataVersion();
  shared = { at, version, promise };
  promise.then((raw) => { resolvedRaw = { at, version, raw }; }).catch(() => { shared = null; });
  return promise;
}
// Dernières données reçues : une page ouverte ensuite les affiche dès son premier rendu (pas de squelette, pas de
// recalcul), puis relit en arrière-plan si elles ont plus de 60 s. Toute écriture change la version → relecture.
let resolvedRaw: { at: number; version: number; raw: Raw } | null = null;
const cachedRaw = () => (resolvedRaw && resolvedRaw.version === getDataVersion() && Date.now() - resolvedRaw.at < 10 * 60_000 ? resolvedRaw.raw : null);

export function useWealthSnapshot() {
  const [init] = useState(cachedRaw);
  const [entriesRaw, setEntriesRaw] = useState<Entry[]>(init?.[0] ?? []);
  const [balances, setBalances] = useState<Balance[]>(init?.[1] ?? []);
  const [transactions, setTransactions] = useState<any[]>(init?.[2] ?? []);
  const [privateInvestments, setPrivateInvestments] = useState<any[]>(init?.[3] ?? []);
  const [debts, setDebts] = useState<any[]>(init?.[4] ?? []);
  const [categories, setCategories] = useState<any[]>(init?.[5] ?? []);
  const [dataLoading, setDataLoading] = useState(!init);
  const [error, setError] = useState<string | null>(null);

  // Source unique des données financières : toutes les pages d'analyse passent par ici,
  // pour que chaque chiffre soit calculé de la même façon partout.
  const load = useCallback((force: boolean) => {
    return loadAll(force).then(([e, b, t, pi, d, c]) => {
      setEntriesRaw(e); setBalances(b); setTransactions(t); setPrivateInvestments(pi); setDebts(d); setCategories(c);
      setError(null);
    }).catch((e) => { const d = errorDetail(e); setError(`Impossible de charger vos données. Réessayez dans un instant.${d ? ` (détail : ${d})` : ""}`); })
      .finally(() => setDataLoading(false));
  }, []);

  useEffect(() => { load(false); }, [load]);

  // Taux BCE historiques (fxRateToEur) des opérations en devise saisies avant leur enregistrement : rattrapés une fois
  // par session, en arrière-plan, puis relus. Une ligne sans taux trouvé reste au taux du jour (signalé), jamais à 0.
  useEffect(() => {
    if (fxBackfillDone || !transactions.some((t: any) => t.currency && t.currency !== "EUR" && t.fxRateToEur == null)) return;
    fxBackfillDone = true;
    // Rattrapage hors du chemin critique (après l'affichage), sans invalider les caches tant que rien n'a changé
    const run = async () => {
      let changed = false;
      for (let i = 0; i < 10; i++) {
        const r = await sendJson("/api/transactions/fx-backfill", "POST").catch(() => null);
        if (!r?.ok) break;
        const j = await r.json().catch(() => null);
        if ((j?.updated?.transactions ?? 0) + (j?.updated?.dividends ?? 0) > 0) changed = true;
        if (!j || !(j.remaining > 0) || (j.updated?.transactions ?? 0) + (j.updated?.dividends ?? 0) === 0) break;
      }
      if (changed) load(true);
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(() => { run(); }, { timeout: 10_000 }); else setTimeout(run, 3000);
  }, [transactions, load]);

  // Taux de change de TOUTES les devises utilisées (bourse + non coté)
  const inv = useInvestmentData();
  const currencies = useMemo(() => currenciesOf(transactions, privateInvestments, inv.instruments,
    Object.values(inv.histories).flat()), [transactions, privateInvestments, inv.instruments, inv.histories]);
  const { rates, ready: ratesReady } = useRates(currencies);
  const loading = dataLoading || !ratesReady;

  // Vue d'un prénom, mois d'avant la mise en commun : ses montants (entriesAll) ; pour le plan, tous les mois à la règle
  // d'aujourd'hui (entriesCommon). Compte seul ou « à deux » : la même liste.
  const hasPast = useMemo(() => entriesRaw.some((e) => (e as EntryRow).common !== undefined), [entriesRaw]);
  const entriesAll = useMemo(() => (hasPast ? entriesRaw.filter((e) => !(e as EntryRow).other) : entriesRaw), [entriesRaw, hasPast]);
  const entriesCommon = useMemo(() => (hasPast ? entriesRaw.map((e) => ({ ...e, amount: (e as EntryRow).common ?? e.amount })) : entriesRaw), [entriesRaw, hasPast]);
  const entries = useSharedMemo("ws.entries", () => capToCurrentMonth(entriesAll), [entriesAll]);
  const balancesCapped = useSharedMemo("ws.balancesCapped", 
    () => balances.filter((b) => b.year < CURRENT_YEAR || (b.year === CURRENT_YEAR && b.month <= CURRENT_MONTH)),
    [balances]
  );
  const monthTotals = useSharedMemo("ws.monthTotals", () => computeMonthTotals(entries, balancesCapped, transactions, rates), [entries, balancesCapped, transactions, rates]);

  // ---- Positions du jour (pages Investissements, Fiscalité) : calculs délégués à lib/finance/metrics ----
  // Ces valeurs sont « à aujourd'hui » : elles ne servent PAS au patrimoine net (daté `wealthAsOf`, plus bas).
  const positions = useSharedMemo("ws.positions", () => holdings(transactions, undefined, lotMethods(inv.instruments)), [transactions, inv.instruments]);
  const pricesReady = inv.ready;

  const invested = useSharedMemo("ws.invested", () => investedCapital(positions, rates), [positions, rates]);
  // Valeur de marché : instrument par instrument (cours, VNI, relevé), jamais sans prix valide
  const portfolio = useSharedMemo("ws.portfolio", () => portfolioAt(transactions, inv.instruments, inv.histories, rates, new Date()), [transactions, inv.instruments, inv.histories, rates]);
  const nameOf = useCallback((key: string) => inv.instruments.find((i) => i.id === key)?.name ?? positions.find((p) => p.key === key)?.ticker ?? key, [inv.instruments, positions]);

  const { prefs } = usePreferences();
  const includeUnvested = !!prefs.includeUnvested;
  // Actions de l'employeur (lots) : acquis au cours du jour, non acquis à part (valeur indicative)
  const employer = useSharedMemo("ws.employer", () => employerEquitySummary({ transactions, instruments: inv.instruments, histories: inv.histories, rates }), [transactions, inv.instruments, inv.histories, rates]);
  // Positions du jour (Fiscalité : valeur du compte-titres, plus-value latente) — pas la date du patrimoine net
  const listedInvestedCapital = invested.total;
  const listedMarketValue = portfolio.marketValue + portfolio.costOfUnvalued;

  // ---- Patrimoine net : UNE date de valeur pour toutes les composantes (lib/finance/wealth, source unique) ----
  const wealthData: WealthData = useMemo(() => ({ balances: balancesCapped, transactions, instruments: inv.instruments, histories: inv.histories, rates, privateInvestments, debts }),
    [balancesCapped, transactions, inv.instruments, inv.histories, rates, privateInvestments, debts]);
  const wealth = useSharedMemo("ws.wealth", () => headlineWealth(wealthData, referenceDate), [wealthData]);
  const liquidBalance = wealth.liquid;
  const wp = wealth.portfolio;
  // Détails de valorisation À LA MÊME DATE que le chiffre principal (prix manquants, périmés, devises sans taux)
  const market = useMemo(() => ({
    total: wealth.listedMarket,
    pricedTotal: wp.marketValue,
    unpriced: wp.items.filter((i) => i.status === "missing_price").map((i) => nameOf(i.key)),
    excluded: [...wp.items.filter((i) => i.status === "missing_rate").map((i) => nameOf(i.key)), ...wealth.unlistedExcluded],
    stale: wp.stale.map(nameOf),
    complete: wp.complete && wealth.unlistedExcluded.length === 0,
  }), [wealth, wp, nameOf]);
  const unvestedIncluded = includeUnvested ? wealth.unvested : 0;
  const listedPortfolioValue = wealth.listedMarket;
  const privateInvestedValue = wealth.unlisted;
  const portfolioValue = listedPortfolioValue + privateInvestedValue;
  const totalDebtRemaining = wealth.debts;

  // Patrimoine net = liquidités (dernier solde de fin de mois connu) + investissements (valeur actuelle)
  // + non coté − dettes, tout à la fin du mois de ce solde (`wealthAsOf`).
  // Sans aucun solde saisi : composantes valorisées à aujourd'hui, liquidités comptées 0 et signalées
  // (`liquidBalance` null → « solde non saisi »).
  // Lots non acquis : exclus par défaut ; inclus seulement si l'utilisateur l'a choisi (libellé dans l'interface)
  const totalWealth = wealth.netWorthMarket + unvestedIncluded;
  const netWorthCost = wealth.netWorthCost;
  const netWorthMarket = wealth.netWorthMarket;
  // Actifs (hors dettes) à la même date `wealthAsOf` — utilisés par les objectifs et le simulateur
  const grossAssets = (liquidBalance ?? 0) + portfolioValue;

  // Patrimoine net en fin d'un mois donné — MÊME fonction que totalWealth (lib/finance/wealth.netWorthOfMonth).
  // null si le solde de ce mois n'est pas saisi (jamais de repli silencieux sur un autre mois).
  const netWorthAt = useCallback((year: number, month: number) => {
    const { value, complete, reason } = netWorthOfMonth(wealthData, "market", year, month);
    return { value, complete, reason };
  }, [wealthData]);

  // Épargne moyenne : définition unique (mois avec soldes uniquement)
  const savings = useSharedMemo("ws.savings", () => savingsSummary(monthTotals), [monthTotals]);
  // null = aucun mois avec soldes : jamais un 0 présenté comme une donnée (simulateurs : champ vide + indication)
  const avgMonthlySavings = savings.avgMonthlySavings;

  // Compte neuf : aucun solde, aucun titre, aucun bien, aucun prêt — le patrimoine est à compléter, il ne vaut pas 0
  const nothingYet = liquidBalance == null && transactions.length === 0 && privateInvestments.length === 0 && debts.length === 0;
  // Instruments ou dividendes illisibles : erreur affichée (jamais un portefeuille vide pris pour réel)
  const allError = error ?? inv.error;
  const invRefresh = inv.refresh;
  const refreshAll = useCallback(() => { invRefresh(); return load(true); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    loading, error: allError, refresh: refreshAll, categories, entriesAll, entriesCommon, balances, entries, monthTotals, balancesCapped, transactions, privateInvestments, debts, rates,
    liquidBalance, nothingYet, liquidAsOf: wealth.liquidAsOf, wealthAsOf: wealth.asOf, wealth, unvestedIncluded, employerShareOfNetWorth: employerShareOfNetWorth(wealth),
    positions, pricesReady, portfolio, instruments: inv.instruments, histories: inv.histories, dividends: inv.dividends,
    priceErrors: inv.priceErrors, taxParams: inv.taxParams, taxParamsError: inv.taxParamsError, refreshPrices: inv.refresh,
    wealthData, listedInvestedCapital, listedMarketValue, marketValueInfo: market, investedInfo: invested,
    listedPortfolioValue, privateInvestedValue, portfolioValue, totalDebtRemaining,
    totalWealth, netWorthAt, employer, includeUnvested, netWorthCost, netWorthMarket, grossAssets, avgMonthlySavings, savings, referenceDate,
  };
}
