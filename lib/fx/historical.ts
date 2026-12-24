// Taux de change historiques (BCE) figés sur chaque transaction / dividende à sa création (fxRateToEur).
// Règle : jamais de valeur de repli. Un taux introuvable reste null ; le calcul utilise alors le taux du
// jour (lib/fx/rates.ts) et le signale (source « today »).
// Utilisé pour l'épargne mensuelle (montant investi) et la taxe sur les plus-values (cours du jour de l'achat et
// de la vente, art. 102, § 1er, al. 5 CIR 92) ; PAS encore pour les dividendes (règle légale de conversion non confirmée).
import { rateOf, type Rates } from "@/lib/fx/rates";

export type FxSource = "historical" | "today" | "missing";
export type FxAmount = { amount: number; currency?: string | null; fxRateToEur?: number | null };

/** Montant en EUR : taux du jour de l'opération s'il est connu, sinon taux du jour ; null si aucun taux. */
export function eurAmountOf(tx: FxAmount, rates: Rates): { value: number | null; source: FxSource } {
  if (!tx.currency || tx.currency.toUpperCase() === "EUR") return { value: tx.amount, source: "historical" };
  if (tx.fxRateToEur != null && tx.fxRateToEur > 0) return { value: tx.amount * tx.fxRateToEur, source: "historical" };
  const r = rateOf(rates, tx.currency);
  return r > 0 ? { value: tx.amount * r, source: "today" } : { value: null, source: "missing" };
}

type FetchLike = (url: string) => Promise<{ ok: boolean; json: () => Promise<any> }>;

/**
 * Taux BCE (Frankfurter) devise → EUR au jour donné (AAAA-MM-JJ ; un jour sans cotation renvoie la
 * dernière cotation antérieure). EUR = 1 sans appel. Échec, devise invalide ou date future : null.
 */
const defaultFetch: FetchLike = (url) => fetch(url, { signal: AbortSignal.timeout(5000) }) as any; // la création n'attend pas plus de 5 s

export async function fetchEcbRateToEur(currency: string, day: string, fetchImpl: FetchLike = defaultFetch): Promise<number | null> {
  const cur = (currency ?? "").toUpperCase();
  if (cur === "EUR") return 1;
  if (!/^[A-Z]{3}$/.test(cur) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  if (day > new Date().toISOString().slice(0, 10)) return null; // pas encore de cours pour une date future
  try {
    const res = await fetchImpl(`https://api.frankfurter.app/${day}?from=${cur}&to=EUR`);
    if (!res.ok) return null;
    const rate = (await res.json())?.rates?.EUR;
    return typeof rate === "number" && Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

/** Jour (AAAA-MM-JJ) utilisé pour chercher le taux d'une opération. */
export const fxDay = (d: Date | string) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

/** Rattrapage : un seul appel par devise et par jour ; renvoie les lignes pour lesquelles un taux a été trouvé. */
export async function fillFxRates(rows: { id: string; currency: string; date: Date | string }[], fetchRate: (currency: string, day: string) => Promise<number | null>) {
  const cache = new Map<string, Promise<number | null>>();
  const out: { id: string; fxRateToEur: number }[] = [];
  for (const r of rows) {
    const k = `${(r.currency ?? "").toUpperCase()}@${fxDay(r.date)}`;
    if (!cache.has(k)) cache.set(k, fetchRate((r.currency ?? "").toUpperCase(), fxDay(r.date)));
    const rate = await cache.get(k)!;
    if (rate != null) out.push({ id: r.id, fxRateToEur: rate });
  }
  return out;
}
