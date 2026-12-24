// Actions de l'employeur — vue d'ensemble calculée à partir des lots (lib/lots, source unique).
import { buildLots, lotMethods, EMPLOYER_ACQ, type Lot, type LotTx } from "@/lib/finance/lots";
import { xirr, type Flow } from "@/lib/finance/performance";
import { priceAt, type PricePoint, type InstrumentLike } from "@/lib/finance/valuation";
import { rateOf, Rates } from "@/lib/fx/rates";

export type EmployerLotView = Lot & {
  name: string;
  /** valeur actuelle : lots détenus = quantité restante × cours ; lots non acquis = valeur indicative */
  currentValueEur: number | null;
  priceDate: string | null;
};

export type TimelineEvent = { date: string; kind: "vesting" | "lockup_end"; lotId: string; name: string; quantity: number; planName: string | null };

/** Instruments « employeur » : marqués comme tels, ou ayant au moins un lot reçu de l'employeur. */
export function employerInstrumentIds(transactions: LotTx[], instruments: (InstrumentLike & { isEmployer?: boolean })[]) {
  const ids = new Set<string>(instruments.filter((i) => i.isEmployer).map((i) => i.id));
  for (const t of transactions) if (t.instrumentId && EMPLOYER_ACQ.has((t.acquisitionType ?? "purchase") as any)) ids.add(t.instrumentId);
  return ids;
}

export function employerEquitySummary(input: {
  transactions: LotTx[]; instruments: (InstrumentLike & { isEmployer?: boolean })[];
  histories: Record<string, PricePoint[]>; rates: Rates; at?: Date;
}) {
  const at = input.at ?? new Date();
  const ids = employerInstrumentIds(input.transactions, input.instruments);
  const { lots } = buildLots(input.transactions, { before: new Date(at.getTime() + 1), methods: lotMethods(input.instruments) });
  const nameOf = (k: string) => input.instruments.find((i) => i.id === k)?.name ?? k;
  const views: EmployerLotView[] = lots.filter((l) => ids.has(l.key)).map((l) => {
    const p = priceAt(input.histories[l.key] ?? [], at);
    const r = p ? rateOf(input.rates, p.currency) : 0;
    const qty = l.status === "unvested" ? l.quantity : l.status === "locked" || l.status === "available" ? l.remaining : 0;
    return { ...l, name: nameOf(l.key), currentValueEur: p && r ? qty * p.price * r : null, priceDate: p?.date ?? null };
  });

  const held = views.filter((l) => l.status === "locked" || l.status === "available");
  const unvested = views.filter((l) => l.status === "unvested");
  const rate = (l: Lot) => rateOf(input.rates, l.currency);
  const share = (l: Lot) => l.remaining / l.quantity;

  const vestedValue = held.every((l) => l.currentValueEur != null) ? held.reduce((s, l) => s + (l.currentValueEur as number), 0) : null;
  const ownPaid = held.reduce((s, l) => s + l.own * share(l) * rate(l), 0);
  const employerIncomplete = held.some((l) => l.employer == null);
  const employerContribution = held.reduce((s, l) => s + (l.employer ?? 0) * share(l) * rate(l), 0);
  const reinvested = held.reduce((s, l) => s + l.reinvested * share(l) * rate(l), 0);
  const marketGain = vestedValue != null && !employerIncomplete ? vestedValue - ownPaid - employerContribution - reinvested : null;
  const lockedValue = held.filter((l) => l.status === "locked").reduce((s, l) => s + (l.currentValueEur ?? 0), 0);
  const unvestedValue = unvested.reduce((s, l) => s + (l.currentValueEur ?? 0), 0);
  const unvestedUnpriced = unvested.filter((l) => l.currentValueEur == null).map((l) => l.name);

  const timeline: TimelineEvent[] = [];
  for (const l of unvested) timeline.push({ date: l.date.slice(0, 10), kind: "vesting", lotId: l.id, name: l.name, quantity: l.quantity, planName: l.planName });
  for (const l of held) if (l.lockUntil && Date.parse(l.lockUntil) >= at.getTime()) timeline.push({ date: l.lockUntil.slice(0, 10), kind: "lockup_end", lotId: l.id, name: l.name, quantity: l.remaining, planName: l.planName });
  timeline.sort((a, b) => a.date.localeCompare(b.date));

  return {
    instrumentIds: ids, lots: views, held, unvested,
    vestedValue, ownPaid, employerContribution, employerIncomplete, reinvested, marketGain,
    lockedValue, unvestedValue, unvestedUnpriced, timeline,
    missingAcquisitionValue: held.filter((l) => l.employer == null).map((l) => l.name),
  };
}

/** Part (en %) des actions de l'employeur dans un total ; null si inconnue. */
export function concentrationPct(employerValue: number | null, total: number | null) {
  if (employerValue == null || total == null || total <= 0) return null;
  return (employerValue / total) * 100;
}

/** Répartition d'un portefeuille : capital propre · apport employeur · revenus réinvestis · gain/perte de marché. */
export function capitalSplit(positions: { own?: number; employer?: number; reinvested?: number; currency: string; acquisitionComplete?: boolean }[], marketValueEur: number | null, rates: Rates) {
  let own = 0, employer = 0, reinvested = 0, complete = true;
  for (const p of positions) {
    const r = rateOf(rates, p.currency);
    own += (p.own ?? 0) * r; employer += (p.employer ?? 0) * r; reinvested += (p.reinvested ?? 0) * r;
    if (p.acquisitionComplete === false) complete = false;
  }
  return { own, employer, reinvested, gain: marketValueEur != null && complete ? marketValueEur - own - employer - reinvested : null, complete };
}

// ── Rendement sur l'argent réellement investi (définition unique, brief « Simplification » §2.2) ──
//  Plus-value      = valeur actuelle de TOUS les lots détenus (achetés + matching + gratuits) − argent propre payé
//  Plus-value %    = plus-value ÷ argent propre payé (null si 0 € payé : un % sur 0 n'a pas de sens)
//  Argent propre   = prix payé + frais propres des lots encore détenus (au prorata après une vente partielle)
//  XIRR propre     = flux : − argent propre payé (tous les lots, même vendus), + produits nets des ventes, + valeur actuelle
//  La fiscalité de l'avantage reçu reste dans Fiscalité : elle ne change pas ce calcul.

export type OwnReturn = { value: number | null; ownPaid: number | null; gain: number | null; pct: number | null; received: boolean };

/** Prix ou taux de change manquant → valeur, argent propre et gain null (jamais « Reçu gratuitement » par défaut). */
export function ownMoneyReturn(lots: Lot[], priceEur: number | null, rates: Rates): OwnReturn {
  const held = lots.filter((l) => l.status === "locked" || l.status === "available");
  const qty = held.reduce((s, l) => s + l.remaining, 0);
  if (held.some((l) => rateOf(rates, l.currency) === 0)) return { value: null, ownPaid: null, gain: null, pct: null, received: false };
  const value = priceEur == null ? null : qty * priceEur;
  const ownPaid = held.reduce((s, l) => s + (l.quantity > 0 ? l.own * (l.remaining / l.quantity) : 0) * rateOf(rates, l.currency), 0);
  const gain = value == null ? null : value - ownPaid;
  return { value, ownPaid, gain, pct: gain != null && ownPaid > 0 ? gain / ownPaid : null, received: ownPaid === 0 && qty > 0 };
}

/** Cours en EUR d'une position (dernier prix × taux) ; null si prix ou taux de change manquant (jamais 0). */
export function employerPriceEur(items: { key: string; price: PricePoint | null }[], rates: Rates) {
  return (key: string): number | null => {
    const it = items.find((i) => i.key === key);
    if (!it?.price) return null;
    const r = rateOf(rates, it.price.currency);
    return r ? it.price.price * r : null;
  };
}

/** Lot : acheté → % sur le prix payé ; reçu (0 € payé) → gain en € seulement, « Reçu gratuitement ». */
export function lotReturn(l: Lot, priceEur: number | null, rates: Rates) {
  const r = ownMoneyReturn([l], priceEur, rates);
  // Mesure secondaire : évolution depuis la réception (valeur actuelle vs valeur au jour de réception)
  const atReceipt = l.fmv != null ? l.fmv * l.remaining * rateOf(rates, l.currency) : null;
  const sinceReceipt = r.value != null && atReceipt != null && atReceipt > 0 ? r.value / atReceipt - 1 : null;
  return { ...r, sinceReceipt };
}

export function ownMoneyXirr(lots: Lot[], sales: { date: string; netProceeds: number; currency: string }[], priceEur: number | null, rates: Rates, at = new Date()): number | null {
  if (priceEur == null) return null;
  const flows: Flow[] = [];
  for (const l of lots) if (l.status !== "unvested" && l.status !== "forfeited" && l.own > 0) flows.push({ date: l.date.slice(0, 10), amount: -l.own * rateOf(rates, l.currency) });
  for (const s of sales) flows.push({ date: s.date.slice(0, 10), amount: s.netProceeds * rateOf(rates, s.currency) });
  const end = ownMoneyReturn(lots, priceEur, rates).value;
  if (end) flows.push({ date: at.toISOString().slice(0, 10), amount: end });
  return xirr(flows);
}

/** Toutes les positions « employeur » : somme des valeurs et de l'argent propre (le % global suit la même définition). */
export function employerOwnTotals(lots: Lot[], ids: Set<string>, priceEurOf: (key: string) => number | null, rates: Rates) {
  const per = Array.from(ids).map((k) => ({ key: k, ...ownMoneyReturn(lots.filter((l) => l.key === k), priceEurOf(k), rates) }))
    .filter((p) => p.value !== 0 || p.ownPaid == null || p.ownPaid > 0);
  const complete = per.every((p) => p.value != null);
  const value = complete ? per.reduce((s, p) => s + (p.value ?? 0), 0) : null;
  const ownPaid = per.every((p) => p.ownPaid != null) ? per.reduce((s, p) => s + (p.ownPaid ?? 0), 0) : null;
  const gain = value == null || ownPaid == null ? null : value - ownPaid;
  return { per, value, ownPaid, gain, pct: gain != null && ownPaid != null && ownPaid > 0 ? gain / ownPaid : null };
}
