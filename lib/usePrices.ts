"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getPrices, getServerPrices, loadPrice, subscribePrices, PriceInfo } from "@/lib/prices";

export function usePrices(tickers: string[]): { prices: Record<string, PriceInfo>; ready: boolean } {
  const all = useSyncExternalStore(subscribePrices, getPrices, getServerPrices);
  const key = tickers.join(",");
  const [ready, setReady] = useState(tickers.length === 0);
  useEffect(() => {
    let cancelled = false;
    if (tickers.length === 0) { setReady(true); return; }
    setReady(false);
    Promise.all(tickers.map(loadPrice)).then(() => { if (!cancelled) setReady(true); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const prices = useMemo(() => Object.fromEntries(tickers.filter((t) => all[t]).map((t) => [t, all[t]])), [all, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { prices, ready };
}
