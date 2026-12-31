// Outils internes du moteur : lecture des paramètres versionnés, statut d'une ligne, contexte de calcul.
import type { AppTaxData, Line, LineStatus, UsedParam } from "@/lib/tax/engine/types";
import type { TaxParam } from "@/lib/tax/params";
import type { TaxProfile, Person, Dependant } from "@/lib/tax/profile";

// ───────────────────────── Paramètres ─────────────────────────
export class Params {
  used = new Map<string, UsedParam>();
  missing = new Set<string>();
  provisional = false;
  constructor(private list: TaxParam[], private year: number, private allowProvisional: boolean) {}
  get(key: string, region = ""): { v: number | null; p: UsedParam | null } {
    const find = (y: number) => this.list.find((x) => x.key === key && x.incomeYear === y && (x.region ?? "") === region && (((x as any).municipality ?? "") === ""));
    let p = find(this.year); let prov = false;
    if ((!p || p.value == null) && this.allowProvisional) {
      const prev = find(this.year - 1);
      if (prev && prev.value != null) { p = prev; prov = true; this.provisional = true; }
    }
    if (!p) { this.missing.add(key); return { v: null, p: null }; }
    const up: UsedParam = { key, label: p.label, value: p.value, status: prov ? "provisional" : p.status, sourceLabel: p.sourceLabel, sourceUrl: p.sourceUrl, checkedAt: p.checkedAt, provisional: prov };
    this.used.set(key + region, up);
    if (p.value == null) this.missing.add(key);
    return { v: p.value, p: up };
  }
}
export const ps = (...xs: ({ p: UsedParam | null })[]) => xs.map((x) => x.p).filter((x): x is UsedParam => !!x);
export const statusOf = (params: UsedParam[], base: LineStatus): LineStatus =>
  params.some((p) => p.value == null) ? "manquant" : params.some((p) => p.provisional) ? "provisoire" : params.some((p) => p.status !== "checked") && base === "calcule" ? "a_verifier" : base;
export const sum = (xs: (number | null | undefined)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);

/** Versements d'épargne-pension repris de Placements, pour une personne du profil. */
export const pensionOf = (app: AppTaxData, i: number): number | null => (app.pensionSavingsByPerson ? app.pensionSavingsByPerson[i] ?? null : i === 0 ? app.pensionSavingsFromInvestments : null);

export function marginalBracket(amount: number, br: number[], rates: number[]): number {
  for (let i = 0; i < br.length; i++) if (amount <= br[i]) return rates[i];
  return rates[rates.length - 1];
}

/** Âge atteint pendant l'année de revenus (null si l'année de naissance manque). */
export const ageOf = (d: Dependant, incomeYear: number) => d.birthYear == null ? null : incomeYear - d.birthYear;

export function annualFactor(profile: TaxProfile, person: Person): number {
  const m = person.employee?.monthsCovered;
  return profile.annualize && m != null && m >= 1 && m < 12 ? 12 / m : 1;
}

/** Contexte partagé par les étapes du calcul : entrées, paramètres lus et sorties accumulées (lignes, avertissements). */
export type Ctx = {
  profile: TaxProfile; params: TaxParam[]; incomeYear: number; app: AppTaxData;
  P: Params; lines: Line[]; warnings: { text: string; step?: string }[];
  region: string; isJointCalc: boolean;
  /** quotient conjugal écarté : il augmenterait l'impôt */ noQuotient?: boolean;
};
