"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getJson, getDataVersion } from "@/lib/api";
import { Entry, computeMonthTotals, capToCurrentMonth, Balance, savingsSummary } from "@/lib/finance/aggregate";
import { employerEquitySummary } from "@/lib/finance/employerEquity";
import { lotMethods } from "@/lib/finance/lots";
import { holdings, investedCapital, privateValue, privateValueAt, debtRemaining, liquidBalanceAt, liquidBalanceOfMonth, netWorth } from "@/lib/finance/metrics";
import { portfolioAt } from "@/lib/finance/valuation";
import { currenciesOf } from "@/lib/fx/rates";
import { useInvestmentData } from "@/lib/hooks/useInvestmentData";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useRates } from "@/lib/hooks/useRates";
import { useSharedMemo } from "@/lib/hooks/useSharedMemo";
import { useValuationBasis } from "@/lib/hooks/useValuationBasis";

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
    }).catch(() => setError("Impossible de charger vos données. Vérifiez votre connexion puis réessayez."))
      .finally(() => setDataLoading(false));
  }, []);

  useEffect(() => { load(false); }, [load]);

  // Taux de change de TOUTES les devises utilisées (bourse + non coté)
  const inv = useInvestmentData();
  const currencies = useMemo(() => currenciesOf(transactions, privateInvestments, inv.instruments,
    Object.values(inv.histories).flat()), [transactions, privateInvestments, inv.instruments, inv.histories]);
  const { rates, ready: ratesReady } = useRates(currencies);
  const loading = dataLoading || !ratesReady;

  const entries = useSharedMemo("ws.entries", () => capToCurrentMonth(entriesRaw), [entriesRaw]);
  const balancesCapped = useSharedMemo("ws.balancesCapped", 
    () => balances.filter((b) => b.year < CURRENT_YEAR || (b.year === CURRENT_YEAR && b.month <= CURRENT_MONTH)),
    [balances]
  );
  const monthTotals = useSharedMemo("ws.monthTotals", () => computeMonthTotals(entries, balancesCapped, transactions, rates), [entries, balancesCapped, transactions, rates]);

  // ---- Patrimoine : calculs délégués à lib/metrics (source unique, testée) ----
  const liquid = useSharedMemo("ws.liquid", () => liquidBalanceAt(balancesCapped, referenceDate), [balancesCapped]);
  const liquidBalance = liquid?.amount ?? null;

  const positions = useSharedMemo("ws.positions", () => holdings(transactions, undefined, lotMethods(inv.instruments)), [transactions, inv.instruments]);
  const pricesReady = inv.ready;

  const invested = useSharedMemo("ws.invested", () => investedCapital(positions, rates), [positions, rates]);
  // Valeur de marché : instrument par instrument (cours, VNI, relevé), jamais sans prix valide
  const portfolio = useSharedMemo("ws.portfolio", () => portfolioAt(transactions, inv.instruments, inv.histories, rates, new Date()), [transactions, inv.instruments, inv.histories, rates]);
  const nameOf = useCallback((key: string) => inv.instruments.find((i) => i.id === key)?.name ?? positions.find((p) => p.key === key)?.ticker ?? key, [inv.instruments, positions]);
  const market = useMemo(() => ({
    total: portfolio.marketValue + portfolio.costOfUnvalued, // base « marché » : positions sans prix au coût, signalées
    pricedTotal: portfolio.marketValue,
    unpriced: portfolio.items.filter((i) => i.status === "missing_price").map((i) => nameOf(i.key)),
    excluded: portfolio.items.filter((i) => i.status === "missing_rate").map((i) => nameOf(i.key)),
    stale: portfolio.stale.map(nameOf),
    complete: portfolio.complete,
  }), [portfolio, nameOf]);
  const privateInvestedValue = useSharedMemo("ws.privateInvestedValue", () => privateValue(privateInvestments, rates), [privateInvestments, rates]);
  const totalDebtRemaining = useSharedMemo("ws.totalDebtRemaining", () => debtRemaining(debts), [debts]);

  const valuationBasis = useValuationBasis();
  const { prefs } = usePreferences();
  const includeUnvested = !!prefs.includeUnvested;
  // Actions de l'employeur (lots) : acquis au cours du jour, non acquis à part (valeur indicative)
  const employer = useSharedMemo("ws.employer", () => employerEquitySummary({ transactions, instruments: inv.instruments, histories: inv.histories, rates }), [transactions, inv.instruments, inv.histories, rates]);
  const unvestedIncluded = includeUnvested ? employer.unvestedValue : 0;
  const listedInvestedCapital = invested.total;
  const listedMarketValue = market.total;
  const listedPortfolioValue = valuationBasis === "market" ? listedMarketValue : listedInvestedCapital;
  const portfolioValue = listedPortfolioValue + privateInvestedValue;

  // Patrimoine net = liquidités (dernier solde de fin de mois connu) + investissements
  // (sur la base choisie) + non coté − dettes restantes à aujourd'hui
  // Lots non acquis : exclus par défaut ; inclus seulement si l'utilisateur l'a choisi (libellé dans l'interface)
  const totalWealth = netWorth({ liquid: liquidBalance ?? 0, listed: listedPortfolioValue + unvestedIncluded, unlisted: privateInvestedValue, debts: totalDebtRemaining });
  const netWorthCost = netWorth({ liquid: liquidBalance ?? 0, listed: listedInvestedCapital, unlisted: privateInvestedValue, debts: totalDebtRemaining });
  const netWorthMarket = netWorth({ liquid: liquidBalance ?? 0, listed: listedMarketValue, unlisted: privateInvestedValue, debts: totalDebtRemaining });
  // Actifs (hors dettes) — utilisés par les objectifs et le simulateur
  const grossAssets = (liquidBalance ?? 0) + portfolioValue;

  // Patrimoine net en fin d'un mois donné — MÊME définition que totalWealth, toutes composantes datées.
  // null si le solde de ce mois n'est pas saisi (jamais de repli silencieux sur un autre mois).
  const netWorthAt = useCallback((year: number, month: number) => {
    const end = new Date(year, month, 0, 23, 59, 59);
    const liquidM = liquidBalanceOfMonth(balancesCapped, year, month);
    if (liquidM == null) return { value: null as number | null, complete: false, reason: "solde du mois non saisi" };
    let listed: number, complete = true;
    if (valuationBasis === "market") {
      const p = portfolioAt(transactions, inv.instruments, inv.histories, rates, end);
      listed = p.marketValue + p.costOfUnvalued; complete = p.complete;
    } else listed = investedCapital(holdings(transactions, end, lotMethods(inv.instruments)), rates).total;
    const value = netWorth({ liquid: liquidM, listed, unlisted: privateValueAt(privateInvestments, rates, end), debts: debtRemaining(debts, end) });
    return { value, complete, reason: complete ? null : "prix manquants à cette date" };
  }, [balancesCapped, valuationBasis, transactions, inv.instruments, inv.histories, rates, privateInvestments, debts]);

  // Épargne moyenne : définition unique (mois avec soldes uniquement)
  const savings = useSharedMemo("ws.savings", () => savingsSummary(monthTotals), [monthTotals]);
  const avgMonthlySavings = savings.avgMonthlySavings ?? 0;

  // Instruments ou dividendes illisibles : erreur affichée (jamais un portefeuille vide pris pour réel)
  const allError = error ?? inv.error;
  const invRefresh = inv.refresh;
  const refreshAll = useCallback(() => { invRefresh(); return load(true); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    loading, error: allError, refresh: refreshAll, categories, entriesAll: entriesRaw, balances, entries, monthTotals, balancesCapped, transactions, privateInvestments, debts, rates,
    liquidBalance, liquidAsOf: liquid ? { year: liquid.year, month: liquid.month } : null,
    positions, pricesReady, portfolio, instruments: inv.instruments, histories: inv.histories, dividends: inv.dividends,
    priceErrors: inv.priceErrors, taxParams: inv.taxParams, taxParamsError: inv.taxParamsError, refreshPrices: inv.refresh,
    valuationBasis, listedInvestedCapital, listedMarketValue, marketValueInfo: market, investedInfo: invested,
    listedPortfolioValue, privateInvestedValue, portfolioValue, totalDebtRemaining,
    totalWealth, netWorthAt, employer, includeUnvested, netWorthCost, netWorthMarket, grossAssets, avgMonthlySavings, savings, referenceDate,
  };
}
