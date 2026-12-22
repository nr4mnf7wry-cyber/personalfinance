// Actions de l'employeur — vue d'ensemble calculée à partir des lots (lib/lots, source unique).
import { buildLots, lotMethods, EMPLOYER_ACQ, type Lot, type LotTx } from "@/lib/finance/lots";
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
