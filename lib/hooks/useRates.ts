"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getRateInfos, getServerRateInfos, loadRate, subscribeRates, toRates, Rates } from "@/lib/fx/rates";

/** Charge les taux des devises demandées et renvoie les taux utilisables + `ready`. */
export function useRates(currencies: string[]): { rates: Rates; ready: boolean } {
  const all = useSyncExternalStore(subscribeRates, getRateInfos, getServerRateInfos);
  const key = currencies.join(",");
  const [ready, setReady] = useState(currencies.length === 0);
  useEffect(() => {
    let cancelled = false;
    if (currencies.length === 0) { setReady(true); return; }
    setReady(false);
    Promise.all(currencies.map(loadRate)).then(() => { if (!cancelled) setReady(true); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const rates = useMemo(() => toRates(all.filter((i) => currencies.includes(i.currency))), [all, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { rates, ready };
}

export function useRateIssues() {
  const all = useSyncExternalStore(subscribeRates, getRateInfos, getServerRateInfos);
  return all.filter((i) => i.status !== "live");
}
