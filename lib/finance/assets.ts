// Actifs saisis à la main (immobilier, véhicule, prêt accordé, parts…) — valeur dans le temps, source unique.
//  • Points connus : prix d'achat à la date d'achat, puis chaque estimation datée.
//  • Entre deux points connus : ligne droite (l'écart n'arrive pas d'un coup le jour de l'estimation).
//  • Après le dernier point : évolution annuelle saisie (intérêts composés) ; sans évolution saisie, valeur stable —
//    aucun pourcentage par défaut.
//  • Part détenue : appliquée à la valeur (100 % par défaut).
//  • Avant l'achat ou après la clôture : l'actif n'est pas détenu (exclu par l'appelant, ownedAt).
import { dayText } from "@/lib/couple/period";
import type { PrivateInv } from "@/lib/finance/metrics";

export const ASSET_KINDS = ["real_estate", "vehicle", "private_loan", "company", "other"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];
export const ASSET_KIND_LABEL: Record<AssetKind, string> = { real_estate: "Immobilier", vehicle: "Véhicule", private_loan: "Prêt accordé", company: "Parts de société", other: "Autre" };
export const asKind = (k: string | null | undefined): AssetKind => (ASSET_KINDS as readonly string[]).includes(k ?? "") ? (k as AssetKind) : "other";

const DAY = 86_400_000; const YEAR = 365.25 * DAY; // valeur au jour près : une estimation vaut exactement son montant ce jour-là
const dayOf = (t: number) => Math.floor(t / DAY) * DAY;
export type AssetPoint = { at: number; value: number };

/** Points connus, dans l'ordre (achat puis estimations) ; une estimation du même jour que l'achat remplace le prix d'achat. */
export function assetPoints(a: Pick<PrivateInv, "amountInvested" | "startDate" | "valuations">): AssetPoint[] {
  const pts: AssetPoint[] = a.startDate ? [{ at: dayOf(Date.parse(a.startDate)), value: a.amountInvested }] : [];
  const sorted = [...(a.valuations ?? [])].map((v) => ({ at: dayOf(Date.parse(v.date)), value: v.estimatedValue })).sort((x, y) => x.at - y.at);
  for (const v of sorted) { const last = pts[pts.length - 1]; if (last && last.at === v.at) last.value = v.value; else pts.push(v); }
  return pts.sort((x, y) => x.at - y.at);
}

/** Part détenue à une date (elle change une fois, à la mise en commun, dans la vue d'un prénom d'un compte à deux). */
export const pctAt = (a: Pick<PrivateInv, "ownershipPct" | "pastPct" | "sharedFrom">, at: Date) => (a.sharedFrom && dayText(at) < a.sharedFrom ? a.pastPct ?? 100 : a.ownershipPct ?? 100);

/** Valeur (devise de l'actif, part détenue) à une date. */
export function assetValueAt(a: PrivateInv, at: Date): number {
  const share = pctAt(a, at) / 100; const t = dayOf(at.getTime());
  const pts = assetPoints(a);
  if (!pts.length) return a.amountInvested * share;
  if (t <= pts[0].at) return pts[0].value * share;
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i].at) { const p = pts[i - 1], n = pts[i]; return (p.value + (n.value - p.value) * ((t - p.at) / (n.at - p.at))) * share; }
  }
  const last = pts[pts.length - 1];
  return last.value * Math.pow(1 + (a.evolutionPct ?? 0) / 100, (t - last.at) / YEAR) * share;
}

/** Détenu à cette date : acheté au plus tard à cette date, pas encore clôturé. */
export const ownedAt = (a: Pick<PrivateInv, "startDate" | "closedAt" | "ownershipPct" | "pastPct" | "sharedFrom">, at: Date) => {
  const iso = at.toISOString();
  return !(a.sharedFrom && pctAt(a, at) === 0) && (!a.startDate || a.startDate <= iso) && (!a.closedAt || a.closedAt > iso);
};
