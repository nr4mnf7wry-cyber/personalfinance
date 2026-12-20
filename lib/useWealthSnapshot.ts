"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Entry, computeMonthTotals, capToCurrentMonth, Balance, savingsSummary } from "@/lib/aggregate";
import { currenciesOf } from "@/lib/rates";
import { holdings, investedCapital, marketValue, privateValue, debtRemaining, liquidBalanceAt, netWorth } from "@/lib/metrics";
import { usePrices } from "@/lib/usePrices";
import { useValuationBasis } from "@/lib/useValuationBasis";
import { useRates } from "@/lib/useRates";

const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_MONTH = new Date().getMonth() + 1;

// Dernier jour du mois précédent — la date de référence pour le calcul du patrimoine
// net (pas "aujourd'hui" : on veut une valeur figée et cohérente avec le dernier
// mois clos, pas un mélange entre soldes de fin de mois et cours boursiers du jour).
const now = new Date();
const referenceDate = new Date(now.getFullYear(), now.getMonth(), 0);

// Cache partagé : plusieurs composants d'une même page (ou une navigation rapide entre
// pages) réutilisent la même requête au lieu de tout recharger.
type Raw = [Entry[], Balance[], any[], any[], any[], any[]];
let shared: { at: number; promise: Promise<Raw> } | null = null;
const FRESH_MS = 15_000;
function loadAll(force: boolean): Promise<Raw> {
  if (!force && shared && Date.now() - shared.at < FRESH_MS) return shared.promise;
  const get = (url: string) => fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.json(); });
  const promise = Promise.all([
    get("/api/entries"), get("/api/balances"), get("/api/investments"),
    get("/api/private-investments"), get("/api/debts"), get("/api/categories"),
  ]) as Promise<Raw>;
  shared = { at: Date.now(), promise };
  promise.catch(() => { shared = null; });
  return promise;
}

export function useWealthSnapshot() {
  const [entriesRaw, setEntriesRaw] = useState<Entry[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [privateInvestments, setPrivateInvestments] = useState<any[]>([]);
  const [debts, setDebts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Source unique des données financières : toutes les pages d'analyse passent par ici,
  // pour que chaque chiffre soit calculé de la même façon partout.
  const load = useCallback((force: boolean) => {
    return loadAll(force).then(([e, b, t, pi, d, c]) => {
      setEntriesRaw(e); setBalances(b); setTransactions(t); setPrivateInvestments(pi); setDebts(d); setCategories(c);
      setError(null);
    }).catch(() => setError("Impossible de charger vos données. Vérifiez votre connexion puis réessayez."))
      .finally(() => setDataLoading(false));
  }, []);

  const refresh = useCallback(() => load(true), [load]);
  useEffect(() => { load(false); }, [load]);

  // Taux de change de TOUTES les devises utilisées (bourse + non coté)
  const currencies = useMemo(() => currenciesOf(transactions, privateInvestments), [transactions, privateInvestments]);
  const { rates, ready: ratesReady } = useRates(currencies);
  const loading = dataLoading || !ratesReady;

  const entries = useMemo(() => capToCurrentMonth(entriesRaw), [entriesRaw]);
  const balancesCapped = useMemo(
    () => balances.filter((b) => b.year < CURRENT_YEAR || (b.year === CURRENT_YEAR && b.month <= CURRENT_MONTH)),
    [balances]
  );
  const monthTotals = useMemo(() => computeMonthTotals(entries, balancesCapped, transactions, rates), [entries, balancesCapped, transactions, rates]);

  // ---- Patrimoine : calculs délégués à lib/metrics (source unique, testée) ----
  const liquid = useMemo(() => liquidBalanceAt(balancesCapped, referenceDate), [balancesCapped]);
  const liquidBalance = liquid?.amount ?? null;

  const positions = useMemo(() => holdings(transactions), [transactions]);
  const tickers = useMemo(() => positions.map((p) => p.ticker), [positions]);
  const { prices: priceInfos, ready: pricesReady } = usePrices(tickers);
  const priceMap = useMemo(() => Object.fromEntries(Object.entries(priceInfos).map(([t, i]) => [t, i.price ?? null])), [priceInfos]);

  const invested = useMemo(() => investedCapital(positions, rates), [positions, rates]);
  const market = useMemo(() => marketValue(positions, priceMap, rates), [positions, priceMap, rates]);
  const privateInvestedValue = useMemo(() => privateValue(privateInvestments, rates), [privateInvestments, rates]);
  const totalDebtRemaining = useMemo(() => debtRemaining(debts), [debts]);

  const valuationBasis = useValuationBasis();
  const listedInvestedCapital = invested.total;
  const listedMarketValue = market.total;
  const listedPortfolioValue = valuationBasis === "market" ? listedMarketValue : listedInvestedCapital;
  const portfolioValue = listedPortfolioValue + privateInvestedValue;

  // Patrimoine net = liquidités (dernier solde de fin de mois connu) + investissements
  // (sur la base choisie) + non coté − dettes restantes à aujourd'hui
  const totalWealth = netWorth({ liquid: liquidBalance ?? 0, listed: listedPortfolioValue, unlisted: privateInvestedValue, debts: totalDebtRemaining });
  const netWorthCost = netWorth({ liquid: liquidBalance ?? 0, listed: listedInvestedCapital, unlisted: privateInvestedValue, debts: totalDebtRemaining });
  const netWorthMarket = netWorth({ liquid: liquidBalance ?? 0, listed: listedMarketValue, unlisted: privateInvestedValue, debts: totalDebtRemaining });
  // Actifs (hors dettes) — utilisés par les objectifs et le simulateur
  const grossAssets = (liquidBalance ?? 0) + portfolioValue;

  // Épargne moyenne : définition unique (mois avec soldes uniquement)
  const savings = useMemo(() => savingsSummary(monthTotals), [monthTotals]);
  const avgMonthlySavings = savings.avgMonthlySavings ?? 0;

  return {
    loading, error, refresh, categories, entriesAll: entriesRaw, balances, entries, monthTotals, balancesCapped, transactions, privateInvestments, debts, rates,
    liquidBalance, liquidAsOf: liquid ? { year: liquid.year, month: liquid.month } : null,
    positions, priceInfos, pricesReady,
    valuationBasis, listedInvestedCapital, listedMarketValue, marketValueInfo: market, investedInfo: invested,
    listedPortfolioValue, privateInvestedValue, portfolioValue, totalDebtRemaining,
    totalWealth, netWorthCost, netWorthMarket, grossAssets, avgMonthlySavings, savings, referenceDate,
  };
}
