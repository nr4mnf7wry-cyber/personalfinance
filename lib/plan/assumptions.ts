// Hypothèses — UN seul jeu, partagé par Objectifs, Projection et la Vue d'ensemble (pur, testé).
//  • Rendement et volatilité par classe d'actifs, inflation, hausse des salaires : valeurs par défaut ILLUSTRATIVES
//    (celles du simulateur), affichées comme « par défaut » tant que vous ne les avez pas modifiées.
//  • Capacité d'épargne mensuelle : par défaut = épargne réelle moyenne des 6 derniers mois complets (définition unique
//    de l'épargne : variation des soldes + net investi) ; modifiable. Moins de 3 mois connus → inconnue (jamais 0).
import type { MonthTotals } from "@/lib/finance/aggregate";
import { DEFAULT_ASSUMPTIONS, type AssetKey, type Assumption } from "@/lib/finance/montecarlo";

export type StoredAssumptions = {
  assets?: Partial<Record<AssetKey, Assumption>>; inflationPct?: number; salaryGrowthPct?: number;
  savingsCapacity?: number | null; allocationMode?: "priority" | "fixed"; updatedAt?: string;
};
export const ASSUMPTION_DEFAULTS = { assets: DEFAULT_ASSUMPTIONS, inflationPct: 2, salaryGrowthPct: 0 } as const;
const ASSETS: AssetKey[] = ["equity", "bond", "cash", "real_estate"];
const r2 = (x: number) => Math.round(x * 100) / 100;

/** Épargne réelle moyenne des n derniers mois complets avant le mois courant (mois sans soldes ignorés). */
export function averageRealSavings(months: Pick<MonthTotals, "year" | "month" | "epargne">[], today: Date, n = 6, min = 3) {
  const cur = today.getFullYear() * 12 + today.getMonth();
  const done = months.filter((m) => m.year * 12 + m.month - 1 < cur && m.epargne != null).sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month)).slice(0, n);
  return { value: done.length >= min ? r2(done.reduce((a, m) => a + (m.epargne as number), 0) / done.length) : null, months: done.length,
    from: done.length ? done[done.length - 1] : null, to: done.length ? done[0] : null };
}

/** Rendement moyen pondéré par l'allocation (en %). */
export function blendedReturn(assets: Record<AssetKey, Assumption>, allocation: Record<AssetKey, number>) {
  const tot = ASSETS.reduce((a, k) => a + (allocation[k] ?? 0), 0);
  return tot > 0 ? r2(ASSETS.reduce((a, k) => a + assets[k].expectedReturnPct * (allocation[k] ?? 0), 0) / tot) : null;
}

export function effectiveAssumptions(stored: StoredAssumptions | undefined, auto: { savings: ReturnType<typeof averageRealSavings> }) {
  const s = stored ?? {};
  const assets = Object.fromEntries(ASSETS.map((k) => [k, { ...ASSUMPTION_DEFAULTS.assets[k], ...(s.assets?.[k] ?? {}) }])) as Record<AssetKey, Assumption>;
  const capacitySource: "saisie" | "moyenne" | null = s.savingsCapacity != null ? "saisie" : auto.savings.value != null ? "moyenne" : null;
  return {
    assets, inflationPct: s.inflationPct ?? ASSUMPTION_DEFAULTS.inflationPct, salaryGrowthPct: s.salaryGrowthPct ?? ASSUMPTION_DEFAULTS.salaryGrowthPct,
    savingsCapacity: s.savingsCapacity ?? auto.savings.value, capacitySource, autoCapacity: auto.savings,
    allocationMode: s.allocationMode ?? "priority",
    isDefault: { assets: !s.assets || Object.keys(s.assets).length === 0, inflation: s.inflationPct == null, salary: s.salaryGrowthPct == null },
    updatedAt: s.updatedAt ?? null,
  };
}
export type Assumptions = ReturnType<typeof effectiveAssumptions>;
