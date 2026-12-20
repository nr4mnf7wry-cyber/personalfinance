"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Entry, computeMonthTotals, capToCurrentMonth, Balance, savingsSummary } from "@/lib/aggregate";
import { currenciesOf } from "@/lib/rates";
import { holdings, investedCapital, privateValue, debtRemaining, liquidBalanceAt, netWorth } from "@/lib/metrics";
import { portfolioAt } from "@/lib/valuation";
import { useInvestmentData } from "@/lib/useInvestmentData";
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
  const inv = useInvestmentData();
  const currencies = useMemo(() => currenciesOf(transactions, privateInvestments, inv.instruments,
    Object.values(inv.histories).flat()), [transactions, privateInvestments, inv.instruments, inv.histories]);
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
  const pricesReady = inv.ready;

  const invested = useMemo(() => investedCapital(positions, rates), [positions, rates]);
  // Valeur de marché : instrument par instrument (cours, VNI, relevé), jamais sans prix valide
  const portfolio = useMemo(() => portfolioAt(transactions, inv.instruments, inv.histories, rates, new Date()), [transactions, inv.instruments, inv.histories, rates]);
  const nameOf = useCallback((key: string) => inv.instruments.find((i) => i.id === key)?.name ?? positions.find((p) => p.key === key)?.ticker ?? key, [inv.instruments, positions]);
  const market = useMemo(() => ({
    total: portfolio.marketValue + portfolio.costOfUnvalued, // base « marché » : positions sans prix au coût, signalées
    pricedTotal: portfolio.marketValue,
    unpriced: portfolio.items.filter((i) => i.status === "missing_price").map((i) => nameOf(i.key)),
    excluded: portfolio.items.filter((i) => i.status === "missing_rate").map((i) => nameOf(i.key)),
    stale: portfolio.stale.map(nameOf),
    complete: portfolio.complete,
  }), [portfolio, nameOf]);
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
    positions, pricesReady, portfolio, instruments: inv.instruments, histories: inv.histories, dividends: inv.dividends,
    priceErrors: inv.priceErrors, taxParams: inv.taxParams, refreshPrices: inv.refresh,
    valuationBasis, listedInvestedCapital, listedMarketValue, marketValueInfo: market, investedInfo: invested,
    listedPortfolioValue, privateInvestedValue, portfolioValue, totalDebtRemaining,
    totalWealth, netWorthCost, netWorthMarket, grossAssets, avgMonthlySavings, savings, referenceDate,
  };
}
