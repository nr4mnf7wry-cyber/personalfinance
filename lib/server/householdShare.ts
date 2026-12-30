// Données qu'un membre partage avec son foyer : LISTES BLANCHES de champs, par module.
// Seul ce qu'affiche le patrimoine du foyer (components/wealth/HouseholdWealth.tsx) sort.
// Jamais : revenus (salaire), champs fiscaux ou de paie (avantage imposable, retenues, précompte,
// taxe Reynders, TOB détaillée), employeur ou plan, notes libres, répartition du salaire.

/** Saisie mensuelle : hors groupe « revenus » (salaire strictement personnel). */
export const SHARED_ENTRY_WHERE_GROUP = { not: "revenus" } as const;
export const SHARED_ENTRY_SELECT = { id: true, year: true, month: true, group: true, category: true, subCategory: true, amount: true } as const;
export const SHARED_BALANCE_SELECT = { year: true, month: true, endBalance: true } as const;
/** Lots : de quoi reconstruire le capital investi (lib/finance/lots), rien de fiscal. */
export const SHARED_TX_SELECT = {
  id: true, date: true, ticker: true, type: true, quantity: true, amount: true, currency: true, instrumentId: true,
  acquisitionType: true, fmvAtAcquisition: true, lotStatus: true,
} as const;
/** Frais lus pour le coût d'acquisition, renvoyés en une seule somme (`fees`) : pas de détail TOB / taxes. */
export const TX_COST_SELECT = { fees: true, tob: true, otherTaxes: true } as const;
export const SHARED_PRIVATE_SELECT = {
  id: true, name: true, amountInvested: true, currency: true, startDate: true, closedAt: true,
  kind: true, evolutionPct: true, ownershipPct: true, // même valeur que chez son propriétaire (lib/finance/assets)
  valuations: { select: { date: true, estimatedValue: true } },
} as const;
export const SHARED_DEBT_SELECT = {
  id: true, name: true, type: true, startDate: true, amount: true, interestRatePct: true, durationMonths: true, monthlyPayment: true,
  prepayments: { select: { date: true, amount: true } },
} as const;
export const SHARED_ACCOUNT_SELECT = { id: true, name: true, balance: true } as const;
export const SHARED_GOAL_SELECT = { id: true, name: true, type: true, targetAmount: true, targetDate: true, status: true } as const;

type Costs = { fees?: number | null; tob?: number | null; otherTaxes?: number | null };
/** Regroupe frais + TOB + autres taxes en `fees` (même coût total pour lib/finance/lots). */
export function foldCosts<T extends Costs>(t: T): Omit<T, "fees" | "tob" | "otherTaxes"> & { fees: number } {
  const { fees, tob, otherTaxes, ...rest } = t;
  return { ...rest, fees: (fees ?? 0) + (tob ?? 0) + (otherTaxes ?? 0) };
}

// ---------- Module « plan » : salaire net planifié, et RIEN d'autre ----------
// Seule la version de plan ACTIVE (type « plan ») la plus récente est lue. Seule la ligne de salaire du membre lui-même
// (revenus, source « salary », ligne principale sans parent, personne « 0 » ou non précisée) sort : chiffre retenu par an
// (chiffre de l'utilisateur, sinon référence) et objectifs mensuels s'ils ont été enregistrés. Jamais : brut, retenues,
// précompte, notes, autres lignes, hypothèses, contrôles, instantané des réglages, identifiants.
export const SHARED_PLAN_VERSION_WHERE = { type: "plan", status: "active" } as const;
export const SHARED_PLAN_SELECT = {
  baseYear: true,
  lines: {
    where: { group: "revenus", sourceKind: "salary", parentKey: null },
    select: { person: true, cells: { select: { year: true, refValue: true, userValue: true, overridden: true, months: true } } },
  },
} as const;

type SharedPlanRow = { baseYear: number; lines: { person: string | null; cells: { year: number; refValue: number | null; userValue: number | null; overridden: boolean; months: unknown }[] }[] } | null;
export type SharedPlanSalary = { baseYear: number; salary: { year: number; annual: number | null; months: (number | null)[] | null }[] } | null;

const monthsOf = (m: unknown): (number | null)[] | null =>
  Array.isArray(m) && m.length === 12 && m.every((x) => x === null || (typeof x === "number" && Number.isFinite(x))) ? (m as (number | null)[]) : null;
const sumOrNull = (xs: (number | null)[]) => (xs.some((x) => x == null) ? null : xs.reduce((s: number, x) => s + (x as number), 0));

/** Salaire net planifié par année (somme des lignes de salaire du membre ; null si une valeur manque, jamais 0). */
export function sharedPlanSalary(v: SharedPlanRow): SharedPlanSalary {
  if (!v) return null;
  const own = v.lines.filter((l) => l.person == null || l.person === "0");
  const years = Array.from(new Set(own.flatMap((l) => l.cells.map((c) => c.year)))).sort((a, b) => a - b);
  const salary = years.map((year) => {
    const cells = own.map((l) => l.cells.find((c) => c.year === year) ?? null);
    const annual = sumOrNull(cells.map((c) => (c ? (c.overridden ? c.userValue : c.userValue ?? c.refValue) : null)));
    const ms = cells.map((c) => (c ? monthsOf(c.months) : null));
    const months = ms.some((m) => m == null) ? null : Array.from({ length: 12 }, (_, i) => sumOrNull(ms.map((m) => (m as (number | null)[])[i])));
    return { year, annual, months };
  });
  return { baseYear: v.baseYear, salary };
}
