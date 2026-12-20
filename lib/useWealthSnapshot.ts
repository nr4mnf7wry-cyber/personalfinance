"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Entry, computeMonthTotals, capToCurrentMonth, Balance } from "@/lib/aggregate";
import { computeLoanState } from "@/lib/loan";
import { currenciesOf, rateOf } from "@/lib/rates";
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

  // Solde liquide au dernier jour du mois précédent (le solde de fin de ce mois-là)
  const liquidBalance = useMemo(() => {
    const b = balancesCapped.find((b) => b.year === referenceDate.getFullYear() && b.month === referenceDate.getMonth() + 1);
    if (b?.endBalance != null) return b.endBalance;
    const valid = balancesCapped.filter((b) => b.endBalance != null && (b.year < referenceDate.getFullYear() || (b.year === referenceDate.getFullYear() && b.month <= referenceDate.getMonth() + 1)));
    const latest = [...valid].sort((a, b) => (a.year - b.year) || (a.month - b.month)).pop();
    return latest?.endBalance ?? null;
  }, [balancesCapped]);

  // Investissements cotés : MONTANT INVESTI NET (achats - ventes, au coût d'acquisition
  // de ce qui reste détenu), à AUJOURD'HUI — comme sur /investments. PAS une valorisation
  // au cours du marché (plus fiable qu'un cours historique par ticker qui peut échouer
  // silencieusement), et PAS limité au mois précédent (contrairement au solde du compte,
  // on connaît le portefeuille exact à l'instant présent, pas seulement à la clôture d'un mois).
  const listedPortfolioValue = useMemo(() => {
    const byTicker = new Map<string, { buyQty: number; buyAmount: number; sellQty: number; currency: string }>();
    for (const t of transactions) {
      const cur = byTicker.get(t.ticker) ?? { buyQty: 0, buyAmount: 0, sellQty: 0, currency: t.currency ?? "EUR" };
      if (t.type === "vente") cur.sellQty += t.quantity;
      else { cur.buyQty += t.quantity; cur.buyAmount += t.amount; }
      byTicker.set(t.ticker, cur);
    }
    let total = 0;
    for (const { buyQty, buyAmount, sellQty, currency } of byTicker.values()) {
      const avgPrice = buyQty > 0 ? buyAmount / buyQty : 0;
      const remainingQty = Math.max(buyQty - sellQty, 0);
      total += avgPrice * remainingQty * rateOf(rates, currency);
    }
    return total;
  }, [transactions, rates]);

  // Investissements non cotés : dernière valorisation connue, à AUJOURD'HUI — comme
  // sur /investments (page "Investissements non cotés"), pas limité au mois précédent.
  const privateInvestedValue = useMemo(() => {
    return privateInvestments.filter((inv) => !inv.closedAt).reduce((s, inv) => {
      const last = [...(inv.valuations ?? [])].sort((a: any, b: any) => a.date.localeCompare(b.date)).pop();
      const value = last?.estimatedValue ?? inv.amountInvested;
      return s + value * rateOf(rates, inv.currency);
    }, 0);
  }, [privateInvestments, rates]);

  const portfolioValue = listedPortfolioValue + privateInvestedValue;

  // Solde restant dû des dettes, à AUJOURD'HUI (formule d'amortissement — comme /dettes),
  // pas limité au mois précédent non plus.
  const totalDebtRemaining = useMemo(() => {
    return debts.reduce((s, d) => {
      const prepaid = (d.prepayments ?? []).reduce((ps: number, p: any) => ps + p.amount, 0);
      const state = computeLoanState(d.amount, d.interestRatePct, d.durationMonths, d.monthlyPayment, new Date(d.startDate), prepaid);
      return s + state.remainingBalance;
    }, 0);
  }, [debts]);

  // Patrimoine NET = solde du compte (connu au dernier mois clos, on ne connaît pas le
  // solde exact d'aujourd'hui sans saisie) + portefeuille et dettes (calculés à l'instant
  // présent, à partir des transactions/mensualités — ces derniers n'ont pas cette limite).
  const totalWealth = (liquidBalance ?? 0) + portfolioValue - totalDebtRemaining;
  // "Ce que j'ai effectivement" (compte + investissements, SANS déduire les dettes) —
  // utilisé pour les objectifs, qui parlent d'actifs accumulés, pas de patrimoine net
  const grossAssets = (liquidBalance ?? 0) + portfolioValue;

  const avgMonthlySavings = useMemo(() => {
    if (monthTotals.length === 0) return 0;
    return monthTotals.reduce((s, t) => s + t.epargne, 0) / monthTotals.length;
  }, [monthTotals]);

  return {
    loading, error, refresh, categories, entriesAll: entriesRaw, balances, entries, monthTotals, balancesCapped, transactions, privateInvestments, debts, rates,
    liquidBalance, listedPortfolioValue, privateInvestedValue, portfolioValue, totalDebtRemaining,
    totalWealth, grossAssets, avgMonthlySavings, referenceDate,
  };
}
