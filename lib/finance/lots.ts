// Lots d'investissement — SOURCE UNIQUE pour distinguer l'argent de l'utilisateur de ce que
// l'employeur lui a donné (fonctions pures, testées).
//
// Définitions (identiques partout dans l'application) :
//  • Capital propre investi  = ce que l'utilisateur a réellement payé : achats + achats via le plan
//                              d'entreprise + frais et taxes de ces opérations.
//  • Apport de l'employeur   = valeur de marché à l'acquisition des actions de matching, gratuites
//                              et RSU/PSU acquises, + la décote obtenue sur les achats via le plan.
//  • Revenus réinvestis      = dividendes réinvestis (ni argent propre, ni apport employeur).
//  • Valeur d'acquisition    = capital propre + apport employeur + revenus réinvestis.
//                              (base « au prix d'acquisition » du patrimoine net)
//  • Un lot n'est détenu qu'à partir de sa date d'acquisition (date de vesting pour une RSU) ;
//    avant, il est « non acquis » : exclu du patrimoine par défaut. Un lot perdu est « forfeited ».
//  • Ventes : lots consommés en FIFO (défaut) ou LIFO selon l'instrument. Compte à deux : d'abord les titres de la personne
//    qui vend, puis ceux du couple, puis ceux de l'autre (jamais une vente ignorée faute de titres à son nom).
import { dayKey, localToday } from "@/lib/dates";

export type AcquisitionType = "purchase" | "plan_purchase" | "matching" | "free_grant" | "rsu_vest" | "dividend_reinvest";
export const ACQUISITION_TYPES: AcquisitionType[] = ["purchase", "plan_purchase", "matching", "free_grant", "rsu_vest", "dividend_reinvest"];

export const ACQ_LABEL: Record<AcquisitionType, string> = {
  purchase: "Achat",
  plan_purchase: "Plan salarié",
  matching: "Matching",
  free_grant: "Gratuites",
  rsu_vest: "RSU/PSU",
  dividend_reinvest: "Dividende réinvesti",
};
export const ACQ_HELP: Record<AcquisitionType, string> = {
  purchase: "Achetées avec votre argent, en bourse ou chez votre courtier.",
  plan_purchase: "Achetées avec votre argent via le plan de votre employeur, souvent avec une décote.",
  matching: "Offertes par l'employeur en proportion des actions que vous avez achetées via le plan.",
  free_grant: "Attribuées gratuitement par l'employeur, sans paiement de votre part.",
  rsu_vest: "Actions promises (RSU/PSU) qui vous appartiennent à la date d'acquisition définitive (vesting).",
  dividend_reinvest: "Dividende réinvesti automatiquement en actions.",
};

/** Lots dont la valeur (ou la décote) est un apport de l'employeur. */
export const EMPLOYER_ACQ = new Set<AcquisitionType>(["plan_purchase", "matching", "free_grant", "rsu_vest"]);
/** Lots reçus sans argent propre de l'employé (prix payé prérempli à 0). */
export const RECEIVED_ACQ = new Set<AcquisitionType>(["matching", "free_grant", "rsu_vest"]);

export const asAcq = (v: string | null | undefined): AcquisitionType =>
  (ACQUISITION_TYPES as string[]).includes(v ?? "") ? (v as AcquisitionType) : "purchase";

export type LotTx = {
  id?: string; date: string; ticker: string; type: string; quantity: number; amount: number;
  currency?: string | null; instrumentId?: string | null;
  fees?: number | null; tob?: number | null; otherTaxes?: number | null;
  acquisitionType?: string | null; fmvAtAcquisition?: number | null; lockUntil?: string | null; grantDate?: string | null;
  lotStatus?: string | null; planName?: string | null; employer?: string | null; ownerId?: string | null;
};

export type LotStatus = "unvested" | "locked" | "available" | "sold" | "forfeited";

export type Lot = {
  id: string; key: string; ticker: string; currency: string; acquisitionType: AcquisitionType; ownerId?: string | null;
  date: string; quantity: number; remaining: number;
  // montants du lot ENTIER, en devise du lot
  own: number;                 // argent propre (prix payé + frais)
  employer: number | null;     // apport employeur ; null = valeur à l'acquisition manquante
  reinvested: number;
  acquisition: number | null;  // own + employer + reinvested
  unitPricePaid: number; fmv: number | null;
  lockUntil: string | null; grantDate: string | null; planName: string | null; employer_name: string | null;
  status: LotStatus;
};

export type LotSale = {
  saleId?: string; date: string; key: string; quantity: number; netProceeds: number; costs: number; currency: string;
  consumed: { lotId: string; acquisitionType: AcquisitionType; quantity: number; acquisition: number | null; own: number; employer: number | null }[];
  /** résultat réalisé = produit net − valeur d'acquisition des lots vendus ; null si une valeur manque */
  result: number | null;
};

const costsOf = (t: LotTx) => (t.fees ?? 0) + (t.tob ?? 0) + (t.otherTaxes ?? 0);

/** Décomposition d'un lot entier (devise du lot). */
export function lotParts(t: LotTx): { own: number; employer: number | null; reinvested: number } {
  const type = asAcq(t.acquisitionType);
  const costs = costsOf(t);
  if (type === "dividend_reinvest") return { own: 0, employer: 0, reinvested: t.amount + costs };
  const own = t.amount + costs;
  if (!EMPLOYER_ACQ.has(type)) return { own, employer: 0, reinvested: 0 };
  if (t.fmvAtAcquisition == null || !Number.isFinite(t.fmvAtAcquisition)) return { own, employer: null, reinvested: 0 };
  // apport = valeur de marché à l'acquisition − prix payé (la décote, ou tout pour des actions reçues)
  return { own, employer: Math.max(t.fmvAtAcquisition * t.quantity - t.amount, 0), reinvested: 0 };
}


/**
 * Construit les lots et attribue les ventes (FIFO par défaut).
 * `before` : seules les opérations strictement antérieures comptent. Sans `before` : opérations
 * jusqu'à aujourd'hui inclus (jour calendaire à Bruxelles — un achat du jour compte dès minuit).
 */
export function buildLots(transactions: LotTx[], opts: { before?: Date; methods?: Record<string, string | undefined> } = {}) {
  const before = opts.before?.getTime();
  const today = localToday();
  const isPast = (date: string) => (before != null ? Date.parse(date) < before : dayKey(date) <= today);
  const isOwnedAt = (t: LotTx) => t.lotStatus !== "forfeited" && isPast(t.date);
  const ordered = [...transactions].sort((a, b) => a.date.localeCompare(b.date) || (a.type === "vente" ? 1 : 0) - (b.type === "vente" ? 1 : 0));
  const lots: Lot[] = [];
  const sales: LotSale[] = [];
  const open = new Map<string, Lot[]>();
  let n = 0;
  for (const t of ordered) {
    const key = t.instrumentId ?? t.ticker;
    const currency = (t.currency ?? "EUR").toUpperCase();
    if (t.type !== "vente") {
      const parts = lotParts(t);
      const lot: Lot = {
        id: t.id ?? `lot${n++}`, key, ticker: t.ticker, currency, acquisitionType: asAcq(t.acquisitionType),
        date: t.date, quantity: t.quantity, remaining: t.quantity,
        own: parts.own, employer: parts.employer, reinvested: parts.reinvested,
        acquisition: parts.employer == null ? null : parts.own + parts.employer + parts.reinvested,
        unitPricePaid: t.quantity > 0 ? t.amount / t.quantity : 0, fmv: t.fmvAtAcquisition ?? null,
        lockUntil: t.lockUntil ?? null, grantDate: t.grantDate ?? null, planName: t.planName ?? null, employer_name: t.employer ?? null,
        status: t.lotStatus === "forfeited" ? "forfeited" : "available", ...(t.ownerId ? { ownerId: t.ownerId } : {}),
      };
      lots.push(lot);
      if (isOwnedAt(t)) { const l = open.get(key) ?? []; l.push(lot); open.set(key, l); }
      continue;
    }
    if (!isPast(t.date)) continue;
    const pool = open.get(key) ?? [];
    const lifo = opts.methods?.[key] === "lifo";
    let left = t.quantity;
    const consumed: LotSale["consumed"] = [];
    const age = lifo ? [...pool].reverse() : pool;
    const rank = (l: Lot) => ((l.ownerId ?? null) === (t.ownerId ?? null) ? 0 : l.ownerId == null ? 1 : 2);
    const order = pool.some((l) => rank(l) > 0) ? [0, 1, 2].flatMap((r) => age.filter((l) => rank(l) === r)) : age;
    for (const lot of order) {
      if (left <= 1e-12) break;
      if (lot.remaining <= 1e-12) continue;
      const q = Math.min(lot.remaining, left);
      const share = q / lot.quantity;
      consumed.push({ lotId: lot.id, acquisitionType: lot.acquisitionType, quantity: q,
        acquisition: lot.acquisition == null ? null : lot.acquisition * share, own: lot.own * share, employer: lot.employer == null ? null : lot.employer * share });
      lot.remaining -= q; left -= q;
    }
    const costs = costsOf(t);
    const netProceeds = t.amount - costs;
    const soldQty = t.quantity - Math.max(left, 0);
    // produit net attribué aux quantités réellement détenues (vente excédentaire ignorée)
    const proceedsHeld = t.quantity > 0 ? netProceeds * (soldQty / t.quantity) : 0;
    const acq = consumed.some((c) => c.acquisition == null) ? null : consumed.reduce((s, c) => s + (c.acquisition as number), 0);
    sales.push({ saleId: t.id, date: t.date, key, quantity: soldQty, netProceeds: proceedsHeld, costs, currency, consumed, result: acq == null ? null : proceedsHeld - acq });
  }
  for (const lot of lots) {
    if (lot.status === "forfeited") continue;
    if (!isPast(lot.date)) lot.status = "unvested";
    else if (lot.remaining <= 1e-9) lot.status = "sold";
    else if (lot.lockUntil && !isPast(lot.lockUntil)) lot.status = "locked";
    else lot.status = "available";
  }
  return { lots, sales };
}

/**
 * Apports nets cumulés jusqu'au jour `until` inclus (EUR via `rate`) : votre argent seulement — achats frais
 * compris − ventes nettes de frais et taxes (comme computePerformance). Comparaison par jour : un achat du
 * dernier jour du mois est dans le point de fin de mois, comme la valeur de marché (portfolioAt).
 */
export function netContributionsUntil(transactions: LotTx[], rate: (currency: string | null | undefined) => number, until: Date | string): number {
  const end = dayKey(until);
  return transactions.filter((t) => dayKey(t.date) <= end && t.lotStatus !== "forfeited").reduce((sum, t) =>
    sum + (t.type === "vente" ? -(t.amount - costsOf(t)) : lotParts(t).own) * rate(t.currency), 0);
}

/** Lots détenus (acquis, non perdus, non entièrement vendus) à la date. */
export const heldLots = (lots: Lot[]) => lots.filter((l) => l.status === "locked" || l.status === "available");

export const LOT_STATUS_LABEL: Record<LotStatus, string> = {
  unvested: "Non acquis", locked: "Bloqué", available: "Disponible", sold: "Vendu", forfeited: "Perdu",
};

/** Méthode d'identification des lots vendus, par instrument (fifo par défaut). */
export const lotMethods = (instruments: { id: string; lotMethod?: string | null }[]) =>
  Object.fromEntries(instruments.map((i) => [i.id, i.lotMethod ?? "fifo"])) as Record<string, string>;
