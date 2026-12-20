// Cours de bourse — store partagé côté navigateur (une requête par ticker et par session,
// même principe que les taux de change). Un cours manquant n'est jamais inventé.
export type PriceInfo = { price?: number; changePercent?: number; error?: string; at: number };

const infos = new Map<string, PriceInfo>();
const inflight = new Map<string, Promise<PriceInfo>>();
const listeners = new Set<() => void>();
let snapshot: Record<string, PriceInfo> = {};
const EMPTY: Record<string, PriceInfo> = {};

function emit() { snapshot = Object.fromEntries(infos); listeners.forEach((l) => l()); }

export function loadPrice(ticker: string): Promise<PriceInfo> {
  const known = infos.get(ticker);
  if (known && Date.now() - known.at < 5 * 60_000) return Promise.resolve(known);
  const pending = inflight.get(ticker);
  if (pending) return pending;
  const p = fetch(`/api/stock-price?ticker=${encodeURIComponent(ticker)}`)
    .then(async (r) => {
      const data = await r.json().catch(() => null);
      if (r.ok && typeof data?.price === "number") return { price: data.price, changePercent: data.changePercent, at: Date.now() };
      return { error: data?.error ?? "Cours indisponible pour ce ticker", at: Date.now() };
    })
    .catch(() => ({ error: "Erreur réseau lors de la récupération du cours", at: Date.now() }))
    .then((info: PriceInfo) => { infos.set(ticker, info); inflight.delete(ticker); emit(); return info; });
  inflight.set(ticker, p);
  return p;
}

export function subscribePrices(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export function getPrices() { return snapshot; }
export function getServerPrices() { return EMPTY; }
