import { lotMethods } from "@/lib/finance/lots";
import { holdings, Position, Tx } from "@/lib/finance/metrics";
import { formatDate } from "@/lib/format";
// Valorisation instrument par instrument — SOURCE UNIQUE pour actions, ETF, fonds (VNI)
// et épargne-pension. Règle : jamais de valeur de marché sans prix valide.
import { rateOf, Rates } from "@/lib/fx/rates";

export type InstrumentType = "share" | "etf" | "fund" | "pension_fund" | "pension_insurance" | "bond" | "cash" | "unclassified";
export type PriceFrequency = "live" | "daily" | "manual";
export type InstrumentLike = { id: string; type: string; currency: string; priceFrequency: string; ticker?: string | null; name?: string; isin?: string | null; lotMethod?: string | null; isEmployer?: boolean };
export type PricePoint = { date: string; price: number; currency: string; source: string }; // date = AAAA-MM-JJ

/** Ancienneté maximale (en jours calendaires) avant qu'un prix soit « périmé ». Réglable. */
export const DEFAULT_STALE_DAYS: Record<PriceFrequency, number> = { live: 4, daily: 7, manual: 120 };

export const TYPE_LABEL: Record<InstrumentType, string> = {
  share: "Action", etf: "ETF", fund: "Fonds", pension_fund: "Fonds d'épargne-pension",
  pension_insurance: "Assurance épargne-pension", bond: "Obligation", cash: "Liquidités", unclassified: "À classer",
};

// Jour calendaire AAAA-MM-JJ. Une date à minuit UTC pile est un « jour » interne ; toute autre
// date est lue dans le fuseau local (sinon minuit à Bruxelles deviendrait la veille en UTC).
export function dayKey(d: string | Date): string {
  if (typeof d === "string") return d.slice(0, 10);
  const utcMidnight = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  if (utcMidnight) return d.toISOString().slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const day = dayKey;

/** Dernier prix connu à une date (incluse). Historique dans n'importe quel ordre. */
export function priceAt(history: PricePoint[], date: string | Date): PricePoint | null {
  const target = day(date);
  let best: PricePoint | null = null;
  for (const p of history) {
    if (p.date.slice(0, 10) <= target && (!best || p.date > best.date || (p.date === best.date && p.source === "manual"))) best = p;
  }
  return best;
}

export function ageInDays(point: PricePoint, now: Date) {
  return Math.round((Date.parse(dayKey(now) + "T00:00:00Z") - Date.parse(point.date.slice(0, 10) + "T00:00:00Z")) / 86_400_000);
}

export function isStale(point: PricePoint, frequency: string, now: Date, thresholds = DEFAULT_STALE_DAYS) {
  const f = (["live", "daily", "manual"].includes(frequency) ? frequency : "live") as PriceFrequency;
  return ageInDays(point, now) > thresholds[f];
}

export type HoldingValue = {
  key: string;
  status: "ok" | "stale" | "missing_price" | "missing_rate";
  valueEur: number | null;   // null = valeur de marché indisponible
  costEur: number | null;
  price: PricePoint | null;
  reason?: string;
};

/**
 * Valeur d'une position à une date. Assurance épargne-pension : le « prix » est la valeur
 * totale du contrat (relevé), pas un prix unitaire.
 */
export function valueHolding(pos: Position, inst: InstrumentLike | undefined, history: PricePoint[], rates: Rates, at: Date, thresholds = DEFAULT_STALE_DAYS): HoldingValue {
  const costRate = rateOf(rates, pos.currency);
  const costEur = costRate ? pos.cost * costRate : null;
  const point = priceAt(history, at);
  if (!point) {
    return { key: pos.key, status: "missing_price", valueEur: null, costEur, price: null,
      reason: inst?.priceFrequency === "manual" ? "Aucune valeur saisie : ajoutez une VNI ou un relevé." : "Aucun cours disponible pour cet instrument." };
  }
  const r = rateOf(rates, point.currency);
  if (r === 0) return { key: pos.key, status: "missing_rate", valueEur: null, costEur, price: point, reason: `Taux de change ${point.currency} indisponible.` };
  const local = inst?.type === "pension_insurance" ? point.price : point.price * pos.quantity;
  const stale = isStale(point, inst?.priceFrequency ?? "live", at, thresholds);
  return { key: pos.key, status: stale ? "stale" : "ok", valueEur: local * r, costEur, price: point,
    reason: stale ? `Prix du ${formatDate(point.date)}, plus ancien que le seuil de fraîcheur.` : undefined };
}

export function portfolioAt(transactions: Tx[], instruments: InstrumentLike[], histories: Record<string, PricePoint[]>, rates: Rates, at: Date, thresholds = DEFAULT_STALE_DAYS) {
  // positions détenues à la fin de la journée `at`
  const k = dayKey(at);
  const cutoff = new Date(Date.parse(k + "T00:00:00Z") + 86_400_000);
  const pos = holdings(transactions, cutoff, lotMethods(instruments));
  const byId = new Map(instruments.map((i) => [i.id, i]));
  const items = pos.map((p) => valueHolding(p, byId.get(p.key), histories[p.key] ?? [], rates, at, thresholds));
  const valued = items.filter((i) => i.valueEur != null);
  return {
    positions: pos,
    items,
    marketValue: valued.reduce((s, i) => s + (i.valueEur as number), 0),
    costOfUnvalued: items.filter((i) => i.valueEur == null).reduce((s, i) => s + (i.costEur ?? 0), 0),
    unavailable: items.filter((i) => i.valueEur == null).map((i) => i.key),
    stale: items.filter((i) => i.status === "stale").map((i) => i.key),
    complete: items.every((i) => i.valueEur != null),
  };
}

/** Versements par année de revenus pour les produits d'épargne-pension. */
export function pensionContributionsByYear(transactions: (Tx & { amount: number })[], pensionInstrumentIds: Set<string>) {
  const out: Record<number, number> = {};
  for (const t of transactions) {
    if (t.type === "vente" || !t.instrumentId || !pensionInstrumentIds.has(t.instrumentId)) continue;
    const y = new Date(t.date).getFullYear();
    out[y] = (out[y] ?? 0) + t.amount;
  }
  return out;
}
