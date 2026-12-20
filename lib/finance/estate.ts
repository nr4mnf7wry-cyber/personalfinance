// Inventaire successoral — logique pure (valeurs, quote-parts). Aperçu informatif uniquement :
// le droit successoral et les droits de succession sont régionaux (Flandre, Bruxelles, Wallonie).
export type EstateAsset = {
  id: string; kind: string; label: string; institution: string | null; linkedType: string | null; linkedId: string | null;
  valueEstimate: number | null; ownershipType: "full" | "joint" | "usufruct" | "bare"; ownershipPct: number;
  coOwners: string | null; contact: string | null; documentLocation: string | null; notes: string | null;
  beneficiaries: { id?: string; name: string; relation: string | null; sharePct: number | null; rank: number }[];
};
export const KIND_LABEL: Record<string, string> = {
  bank_account: "Compte bancaire", investment_account: "Compte-titres", employer_plan: "Plan d'actionnariat salarié", insurance: "Assurance (vie, décès…)", pension: "Épargne-pension",
  real_estate: "Immobilier", debt: "Dette", other: "Autre bien", instruction: "Instruction / information",
};
export const OWNERSHIP_LABEL: Record<string, string> = { full: "Pleine propriété", joint: "Indivision / compte joint", usufruct: "Usufruit", bare: "Nue-propriété" };

/** Valeur du bien : reprise de l'application si lié, sinon estimation saisie. Dettes en négatif. */
export function assetValue(a: EstateAsset, linked: { instruments: Record<string, number | null>; privates: Record<string, number>; debts: Record<string, number> }): number | null {
  if (a.linkedType === "instrument" && a.linkedId) return linked.instruments[a.linkedId] ?? null;
  if (a.linkedType === "private_investment" && a.linkedId) return linked.privates[a.linkedId] ?? null;
  if (a.linkedType === "debt" && a.linkedId) return linked.debts[a.linkedId] != null ? -linked.debts[a.linkedId] : null;
  if (a.valueEstimate == null) return null;
  return a.kind === "debt" ? -Math.abs(a.valueEstimate) : a.valueEstimate;
}

/**
 * Quote-part : pleine propriété et indivision au prorata du pourcentage détenu.
 * Usufruit / nue-propriété : la valeur économique dépend de l'âge de l'usufruitier et de barèmes
 * régionaux → non calculée (null), signalée.
 */
export function ownedShare(a: EstateAsset, value: number | null): number | null {
  if (value == null) return null;
  if (a.ownershipType === "usufruct" || a.ownershipType === "bare") return null;
  return value * (a.ownershipPct / 100);
}

/** Contrôles de cohérence des bénéficiaires (par rang). */
export function beneficiaryIssues(a: EstateAsset): string[] {
  const issues: string[] = [];
  const byRank = new Map<number, number>();
  for (const b of a.beneficiaries) if (b.sharePct != null) byRank.set(b.rank, (byRank.get(b.rank) ?? 0) + b.sharePct);
  byRank.forEach((sum, rank) => { if (Math.abs(sum - 100) > 0.01) issues.push(`Rang ${rank} : parts totales ${sum} % (≠ 100 %).`); });
  if ((a.kind === "insurance" || a.kind === "pension") && a.beneficiaries.length === 0) issues.push("Aucun bénéficiaire désigné pour ce contrat.");
  return issues;
}

export function estateTotals(assets: EstateAsset[], valueOf: (a: EstateAsset) => number | null) {
  let gross = 0, debts = 0, unknown = 0;
  for (const a of assets) {
    if (a.kind === "instruction") continue;
    const share = ownedShare(a, valueOf(a));
    if (share == null) { unknown++; continue; }
    if (share < 0) debts += -share; else gross += share;
  }
  return { gross, debts, net: gross - debts, unknown };
}
