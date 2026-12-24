// Données fiscales de paie d'un lot (Transaction) : avantage imposable reconnu, année de revenus et
// retenue via la paie — strictement personnelles. Chiffrées ensemble dans `lotTaxEnc` (JSON, v2,
// contexte = utilisateur : reste valable quand la ligne est modifiée). Colonnes en clair vidées.
// Anciennes lignes en clair : lues telles quelles, puis chiffrées à la première lecture si la clé
// est disponible. Les routes renvoient toujours le même JSON qu'avant (champs en clair, sans lotTaxEnc).
import { decrypt, encrypt, encryptionAvailable } from "@/lib/server/crypto";

export const LOT_TAX_KEYS = ["taxableBenefit", "benefitTaxYear", "payrollTaxWithheld"] as const;
export type LotTax = { taxableBenefit: number | null; benefitTaxYear: number | null; payrollTaxWithheld: number | null };
type Row = { userId: string; lotTaxEnc?: string | null } & Partial<Record<keyof LotTax, number | null>>;

export const lotTaxAad = (userId: string) => `Transaction:${userId}:lotTax`;
/** Colonnes en clair vidées une fois la ligne chiffrée. */
export const LOT_TAX_CLEARED = { taxableBenefit: null, benefitTaxYear: null, payrollTaxWithheld: null } as const;

/** Ligne chiffrée illisible : `noKey` = clé absente (sinon clé changée ou donnée altérée). */
export class LotTaxUnreadable extends Error {
  constructor(readonly noKey: boolean) { super("Données fiscales du lot chiffrées illisibles"); }
}

const isEmpty = (t: LotTax) => LOT_TAX_KEYS.every((k) => t[k] == null);
/** Au moins une valeur renseignée : son enregistrement exige la clé de chiffrement. */
export const lotTaxNeedsKey = (t: LotTax) => !isEmpty(t);

/** Données Prisma : tout en null (colonnes en clair et chiffré) si rien n'est renseigné, sinon chiffré. */
export function sealLotTax(userId: string, t: LotTax) {
  const plain: LotTax = { taxableBenefit: t.taxableBenefit ?? null, benefitTaxYear: t.benefitTaxYear ?? null, payrollTaxWithheld: t.payrollTaxWithheld ?? null };
  return { ...LOT_TAX_CLEARED, lotTaxEnc: isEmpty(plain) ? null : encrypt(JSON.stringify(plain), undefined, lotTaxAad(userId))! };
}

/** Valeurs en clair d'une ligne (chiffrée ou ancienne ligne en clair). Lève LotTaxUnreadable si illisible. */
export function readLotTax(r: Row): LotTax {
  if (r.lotTaxEnc) {
    if (!encryptionAvailable()) throw new LotTaxUnreadable(true);
    try {
      const p = JSON.parse(decrypt(r.lotTaxEnc, undefined, lotTaxAad(r.userId)) ?? "null") as LotTax;
      return { taxableBenefit: p.taxableBenefit ?? null, benefitTaxYear: p.benefitTaxYear ?? null, payrollTaxWithheld: p.payrollTaxWithheld ?? null };
    } catch {
      throw new LotTaxUnreadable(false);
    }
  }
  return { taxableBenefit: r.taxableBenefit ?? null, benefitTaxYear: r.benefitTaxYear ?? null, payrollTaxWithheld: r.payrollTaxWithheld ?? null };
}

/** Vue renvoyée par l'API : même forme qu'avant le chiffrement (champs en clair, sans lotTaxEnc). */
export function openLotTax<T extends Row>(r: T, t: LotTax = readLotTax(r)): Omit<T, "lotTaxEnc"> & LotTax {
  const { lotTaxEnc: _enc, ...rest } = r;
  return { ...rest, ...t };
}

/** Champs fiscaux présents dans une requête (undefined = non fournis). */
export function providedLotTax(d: Record<string, unknown>): Partial<LotTax> | null {
  const out: Partial<LotTax> = {};
  for (const k of LOT_TAX_KEYS) if (d[k] !== undefined) out[k] = d[k] as number | null;
  return Object.keys(out).length ? out : null;
}

/** Ancienne ligne en clair avec au moins une valeur : à chiffrer à la lecture. */
export const needsLotTaxMigration = (r: Row) => !r.lotTaxEnc && LOT_TAX_KEYS.some((k) => r[k] != null);

export const LOT_TAX_UNREADABLE_MSG = "Données fiscales des lots chiffrées illisibles : clé de chiffrement indisponible ou modifiée.";
export { encryptionAvailable };
