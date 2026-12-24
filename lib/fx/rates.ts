// Taux de change — source unique pour toute l'application.
//
// Règle : on ne remplace JAMAIS en silence un taux manquant par 1.
//  1. taux du jour (API BCE via /api/exchange-rate)            -> "live"
//  2. sinon, dernier taux connu enregistré sur cet appareil      -> "cached" (+ avertissement daté)
//  3. sinon, le montant est EXCLU des totaux (taux 0)           -> "missing" (+ avertissement)
// Les avertissements sont affichés en haut de chaque page via <RatesNotice />.

export type RateStatus = "live" | "cached" | "missing";
export type RateInfo = { currency: string; rate: number; status: RateStatus; date: string | null };
export type Rates = Record<string, number>;

/** Taux utilisable pour une devise : 1 pour l'euro, 0 (= montant exclu) si inconnu. */
export function rateOf(rates: Rates, currency: string | null | undefined): number {
  if (!currency || currency.toUpperCase() === "EUR") return 1;
  const r = rates[currency.toUpperCase()];
  return typeof r === "number" && Number.isFinite(r) && r > 0 ? r : 0;
}

/** Décision pure (testable) : quel taux utiliser selon ce qui est disponible. */
export function resolveRate(
  currency: string,
  live: { rate: number; date?: string | null } | null,
  cached: { rate: number; date?: string | null } | null
): RateInfo {
  if (live && live.rate > 0) return { currency, rate: live.rate, status: "live", date: live.date ?? null };
  if (cached && cached.rate > 0) return { currency, rate: cached.rate, status: "cached", date: cached.date ?? null };
  return { currency, rate: 0, status: "missing", date: null };
}

export function toRates(infos: RateInfo[]): Rates {
  const out: Rates = { EUR: 1 };
  for (const i of infos) if (i.status !== "missing") out[i.currency] = i.rate;
  return out;
}

/** Devises (hors EUR) utilisées par une liste d'objets ayant un champ `currency`. */
export function currenciesOf(...lists: { currency?: string | null }[][]): string[] {
  const s = new Set<string>();
  for (const l of lists) for (const x of l ?? []) if (x?.currency && x.currency.toUpperCase() !== "EUR") s.add(x.currency.toUpperCase());
  return Array.from(s).sort();
}

// ---------- Store partagé côté navigateur (une seule requête par devise et par session) ----------
const infos = new Map<string, RateInfo>();
const inflight = new Map<string, Promise<RateInfo>>();
const listeners = new Set<() => void>();
let snapshot: RateInfo[] = [];

function emit() {
  snapshot = Array.from(infos.values());
  listeners.forEach((l) => l());
}

function readCache(currency: string): { rate: number; date: string | null } | null {
  try {
    const raw = localStorage.getItem(`fx:${currency}`);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function writeCache(currency: string, rate: number, date: string | null) {
  try { localStorage.setItem(`fx:${currency}`, JSON.stringify({ rate, date })); } catch { /* stockage indisponible */ }
}

const triedAt = new Map<string, number>();
export function loadRate(currency: string): Promise<RateInfo> {
  const c = currency.toUpperCase();
  const known = infos.get(c);
  // Taux en direct : gardé ; taux de secours : pas de nouvel essai avant 10 min (pas de requête à chaque page)
  if (known && (known.status === "live" || Date.now() - (triedAt.get(c) ?? 0) < 600_000)) return Promise.resolve(known);
  const pending = inflight.get(c);
  if (pending) return pending;
  const p = fetch(`/api/exchange-rate?from=${encodeURIComponent(c)}&to=EUR`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((data) => {
      const live = data && typeof data.rate === "number" ? { rate: data.rate, date: data.date ?? null } : null;
      const info = resolveRate(c, live, live ? null : readCache(c));
      if (info.status === "live") writeCache(c, info.rate, info.date);
      infos.set(c, info); triedAt.set(c, Date.now());
      inflight.delete(c);
      emit();
      return info;
    });
  inflight.set(c, p);
  return p;
}

export function subscribeRates(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export function getRateInfos(): RateInfo[] { return snapshot; }
const EMPTY: RateInfo[] = [];
export function getServerRateInfos(): RateInfo[] { return EMPTY; }
