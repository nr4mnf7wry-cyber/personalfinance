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
// taxParamsError : paramètres fiscaux INDISPONIBLES (erreur de lecture) — à ne pas confondre avec un paramètre absent pour l'année
type Data = { instruments: Instrument[]; dividends: Dividend[]; histories: Record<string, PricePoint[]>; priceErrors: Record<string, string>; taxParams: TaxParam[]; taxParamsError: string | null; refreshedAt: string | null };
export const TAX_PARAMS_UNAVAILABLE = "Paramètres fiscaux indisponibles (erreur de lecture) : le calcul fiscal ne peut pas être fait pour l'instant. Ce n'est pas un paramètre manquant — réessayez.";

// Cache partagé : une mise à jour des prix (cours de clôture quotidiens) au plus toutes les 5 minutes ;
// d'une page à l'autre, les mêmes objets sont rendus tout de suite (aucun recalcul des résultats dérivés).
const TTL = 5 * 60_000;
let shared: { at: number; version: number; promise: Promise<Data> } | null = null;
let resolved: { at: number; version: number; data: Data } | null = null;
const fresh = () => (resolved && resolved.version === getDataVersion() && Date.now() - resolved.at < TTL ? resolved.data : null);
/** Mise à jour des cours en échec (refreshedAt null) : l'historique déjà enregistré est relu (GET, sans appel
 *  externe) et l'erreur est signalée globalement dans `priceErrors._global` — jamais tout un portefeuille
 *  « sans prix » sans cause. */
export async function withStoredPrices<T extends Pick<Data, "histories" | "priceErrors" | "refreshedAt">>(d: T): Promise<T> {
  if (d.refreshedAt != null) return d;
  const stored = await getJson<{ histories?: Record<string, PricePoint[]> }>("/api/prices").catch(() => null);
  return { ...d, histories: stored?.histories ?? d.histories,
    priceErrors: { ...d.priceErrors, _global: stored ? "Mise à jour des cours impossible : derniers cours enregistrés affichés." : "Cours indisponibles (erreur technique) : positions valorisées au prix d'acquisition." } };
}
function load(force: boolean): Promise<Data> {
  if (!force && shared && shared.version === getDataVersion() && Date.now() - shared.at < TTL) return shared.promise;
  const j = (r: Response) => (r.ok ? r.json() : Promise.reject(new Error(r.url)));
  const promise = Promise.all([
    getJson("/api/instruments"),
    getJson("/api/dividends"),
    sendJson("/api/prices/refresh", "POST").then(j).catch(() => ({ histories: {}, errors: {}, refreshedAt: null })),
    // Paramètres fiscaux lus à part : leur absence ne bloque pas les placements, mais elle est signalée (jamais une liste vide muette)
    getJson("/api/tax-parameters").then((p) => ({ list: p as TaxParam[], error: null }), () => ({ list: [] as TaxParam[], error: TAX_PARAMS_UNAVAILABLE })),
  ]).then(([instruments, dividends, prices, tax]) => ({
    instruments, dividends: dividends.map((d: any) => ({ ...d, date: String(d.date).slice(0, 10) })),
    histories: prices.histories ?? {}, priceErrors: prices.errors ?? {}, taxParams: tax.list, taxParamsError: tax.error, refreshedAt: prices.refreshedAt ?? null,
  })).then(withStoredPrices);
  const at = Date.now(), version = getDataVersion();
  shared = { at, version, promise };
  promise.then((data) => { resolved = { at, version, data }; }).catch(() => {});
  promise.catch(() => { shared = null; });
  return promise;
}

const EMPTY: Data = { instruments: [], dividends: [], histories: {}, priceErrors: {}, taxParams: [], taxParamsError: null, refreshedAt: null };

export function useInvestmentData() {
  const [data, setData] = useState<Data>(() => fresh() ?? EMPTY);
  const [ready, setReady] = useState(() => fresh() != null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback((force: boolean) => load(force).then((d) => { setData(d); setError(null); })
    .catch(() => setError("Impossible de charger les instruments et les prix.")).finally(() => setReady(true)), []);
  useEffect(() => { const f = fresh(); if (f) { setData(f); setReady(true); } else run(false); }, [run]);
  return { ...data, ready, error, refresh: () => run(true) };
}
