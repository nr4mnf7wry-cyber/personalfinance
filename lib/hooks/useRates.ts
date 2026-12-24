"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getRateInfos, getServerRateInfos, loadRate, subscribeRates, toRates, Rates } from "@/lib/fx/rates";

/** Charge les taux des devises demandées et renvoie les taux utilisables + `ready`. */
const stable = new Map<string, Rates>();
export function useRates(currencies: string[]): { rates: Rates; ready: boolean } {
  const all = useSyncExternalStore(subscribeRates, getRateInfos, getServerRateInfos);
  const key = currencies.join(",");
  // Déjà connus (page précédente) : prêts tout de suite, sans squelette ni nouvelle requête
  const known = () => currencies.every((c) => all.some((i) => i.currency === c.toUpperCase()));
  const [ready, setReady] = useState(currencies.length === 0 || known());
  useEffect(() => {
    let cancelled = false;
    if (currencies.length === 0 || known()) { setReady(true); if (currencies.length === 0) return; }
    else setReady(false);
    Promise.all(currencies.map(loadRate)).then(() => { if (!cancelled) setReady(true); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // Même objet pour les mêmes taux (d'une page à l'autre) : les résultats dérivés mémorisés restent valables
  const rates = useMemo(() => { const r = toRates(all.filter((i) => currencies.includes(i.currency))); const k = JSON.stringify(r); const c = stable.get(k); if (c) return c; stable.set(k, r); return r; }, [all, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { rates, ready };
}

export function useRateIssues() {
  const all = useSyncExternalStore(subscribeRates, getRateInfos, getServerRateInfos);
  return all.filter((i) => i.status !== "live");
}
