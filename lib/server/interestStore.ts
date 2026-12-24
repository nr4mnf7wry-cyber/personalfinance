// Intérêts déclarés (InterestIncome) : établissement, titulaire, libellé et montants sont
// chiffrés dans `dataEnc` (v2, contexte = utilisateur + année). Seuls l'année et le caractère
// réglementé restent en clair (filtres). Anciennes lignes en clair : lues telles quelles, puis
// chiffrées à la première lecture si la clé est disponible (colonnes en clair vidées).
import { decrypt, encrypt, encryptionAvailable } from "@/lib/server/crypto";

export type InterestPlain = { institution: string; accountLabel: string | null; holder: string; grossInterest: number; withholdingTax: number };
export type InterestView = InterestPlain & { id: string; incomeYear: number; isRegulated: boolean; createdAt: Date };
type Row = Partial<InterestPlain> & { id: string; userId: string; incomeYear: number; isRegulated: boolean; createdAt: Date; dataEnc?: string | null;
  institution?: string | null; holder?: string | null; grossInterest?: number | null; withholdingTax?: number | null };

export const interestAad = (userId: string, incomeYear: number) => `InterestIncome:${userId}:${incomeYear}`;
/** Colonnes en clair vidées une fois la ligne chiffrée. */
export const CLEARED = { institution: null, accountLabel: null, holder: null, grossInterest: null, withholdingTax: null } as const;

export function sealInterest(userId: string, incomeYear: number, p: InterestPlain) {
  const plain: InterestPlain = { institution: p.institution, accountLabel: p.accountLabel ?? null, holder: p.holder, grossInterest: p.grossInterest, withholdingTax: p.withholdingTax };
  return { ...CLEARED, dataEnc: encrypt(JSON.stringify(plain), undefined, interestAad(userId, incomeYear))! };
}

/** Vue en clair d'une ligne ; null si elle est chiffrée et illisible (clé absente ou invalide). */
export function openInterest(r: Row): InterestView | null {
  const base = { id: r.id, incomeYear: r.incomeYear, isRegulated: r.isRegulated, createdAt: r.createdAt };
  if (r.dataEnc) {
    if (!encryptionAvailable()) return null;
    try {
      const p = JSON.parse(decrypt(r.dataEnc, undefined, interestAad(r.userId, r.incomeYear)) ?? "null") as InterestPlain;
      return { ...base, ...p };
    } catch {
      console.error(`InterestIncome ${r.id} : déchiffrement impossible`);
      return null;
    }
  }
  return { ...base, institution: r.institution ?? "", accountLabel: r.accountLabel ?? null, holder: r.holder ?? "Moi", grossInterest: r.grossInterest ?? 0, withholdingTax: r.withholdingTax ?? 0 };
}

export const sortInterest = (a: InterestView, b: InterestView) => b.incomeYear - a.incomeYear || a.institution.localeCompare(b.institution);
export { encryptionAvailable };
