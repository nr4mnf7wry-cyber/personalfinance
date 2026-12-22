"use client";
import { useCallback, useEffect, useState } from "react";
import { getJson, getDataVersion, sendJson } from "@/lib/api";
import type { PricePoint } from "@/lib/finance/valuation";
import type { TaxParam } from "@/lib/tax/params";

export type Instrument = {
  id: string; name: string; isin: string | null; ticker: string | null; type: string; currency: string;
  priceSource: string; priceFrequency: string; ter: number | null; assetClass: string | null; region: string | null;
  sector: string | null; isPensionSavings: boolean; tobClass?: string | null; reyndersApplicable?: boolean;
  isEmployer?: boolean; lotMethod?: string;
};
export type Dividend = { id: string; instrumentId: string; date: string; gross: number; withholdingTax: number; net: number; currency: string; note: string | null };
type Data = { instruments: Instrument[]; dividends: Dividend[]; histories: Record<string, PricePoint[]>; priceErrors: Record<string, string>; taxParams: TaxParam[]; refreshedAt: string | null };

// Cache partagé (une seule mise à jour des prix par session et par minute)
let shared: { at: number; version: number; promise: Promise<Data> } | null = null;
function load(force: boolean): Promise<Data> {
  if (!force && shared && shared.version === getDataVersion() && Date.now() - shared.at < 60_000) return shared.promise;
  const j = (r: Response) => (r.ok ? r.json() : Promise.reject(new Error(r.url)));
  const promise = Promise.all([
    getJson("/api/instruments"),
    getJson("/api/dividends"),
    sendJson("/api/prices/refresh", "POST").then(j).catch(() => ({ histories: {}, errors: {}, refreshedAt: null })),
    getJson("/api/tax-parameters", []),
  ]).then(([instruments, dividends, prices, taxParams]) => ({
    instruments, dividends: dividends.map((d: any) => ({ ...d, date: String(d.date).slice(0, 10) })),
    histories: prices.histories ?? {}, priceErrors: prices.errors ?? {}, taxParams, refreshedAt: prices.refreshedAt ?? null,
  }));
  shared = { at: Date.now(), version: getDataVersion(), promise };
  promise.catch(() => { shared = null; });
  return promise;
}

const EMPTY: Data = { instruments: [], dividends: [], histories: {}, priceErrors: {}, taxParams: [], refreshedAt: null };

export function useInvestmentData() {
  const [data, setData] = useState<Data>(EMPTY);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback((force: boolean) => load(force).then((d) => { setData(d); setError(null); })
    .catch(() => setError("Impossible de charger les instruments et les prix.")).finally(() => setReady(true)), []);
  useEffect(() => { run(false); }, [run]);
  return { ...data, ready, error, refresh: () => run(true) };
}
