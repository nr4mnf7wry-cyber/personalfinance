import { MonthTotals, sum, savingsSummary } from "@/lib/finance/aggregate";
import { rateOf } from "@/lib/fx/rates";

export type Entry = { year: number; month: number; group: string; category: string; amount: number };
export type CategoryFlag = { name: string; group: string; isInvestment: boolean };
export type InvestmentTx = { date: string; amount: number; currency: string; type: string };

const hasEntries = (t: MonthTotals) => t.revenus !== 0 || t.fixes !== 0 || t.variables !== 0;

const HOUSING_KEYWORDS = ["rent", "loyer", "hypoth", "mortgage", "logement"];

// null = non calculable (aucun revenu, soldes manquants) ; jamais un 0 de remplacement.
// housingRatio : null aussi quand aucune dépense de logement n'est saisie (« non applicable »).
export type Ratios = {
  savingsRate: number | null;       // épargne / revenus (null : aucun mois avec soldes)
  fixedToIncome: number | null;     // dépenses fixes / revenus
  variableToIncome: number | null;  // dépenses variables / revenus
  investmentRate: number | null;    // votre argent investi net (achats − ventes) / revenus — même définition que l'épargne
  housingRatio: number | null;      // loyer / prêt hypothécaire / revenus
  housingApplicable: boolean;       // une catégorie de logement a des dépenses sur la période
  avgMonthlyIncome: number | null;  // revenu moyen mensuel, en € (mois avec saisies uniquement ; null sans saisie)
  avgSavings: number | null;        // épargne moyenne, en € (mois avec soldes uniquement)
  avgCostOfLiving: number | null;   // coût moyen de la vie (fixes + variables), en € (mêmes mois)
};

export type Benchmark = { good: number; warning: number; direction: "low" | "high" };

// Seuils de référence usuels en gestion de finances personnelles (règles générales,
// pas un conseil personnalisé) — utilisés pour juger si un ratio est sain ou non.
// direction "low" = plus bas est meilleur, "high" = plus haut est meilleur.
export const RATIO_BENCHMARKS: Partial<Record<keyof Ratios, Benchmark>> = {
  savingsRate: { good: 20, warning: 10, direction: "high" },
  fixedToIncome: { good: 50, warning: 65, direction: "low" },
  variableToIncome: { good: 30, warning: 45, direction: "low" },
  investmentRate: { good: 15, warning: 5, direction: "high" },
  housingRatio: { good: 30, warning: 40, direction: "low" },
};

/** Seuils effectifs : valeurs par défaut, remplacées par celles réglées par l'utilisateur. */
export function benchmarkOf(key: keyof Ratios, overrides?: Partial<Record<string, { good: number; warning: number }>>): Benchmark | null {
  const b = RATIO_BENCHMARKS[key];
  if (!b) return null;
  const o = overrides?.[key];
  return o ? { ...b, good: o.good, warning: o.warning } : b;
}

/** « Sain » / « À surveiller » / « Critique » selon des seuils documentés (et réglables). */
export function judgeRatio(key: keyof Ratios, value: number | null, overrides?: Partial<Record<string, { good: number; warning: number }>>): "good" | "neutral" | "warning" | null {
  const b = benchmarkOf(key, overrides);
  if (!b || value == null) return null;
  if (b.direction === "high") {
    if (value >= b.good) return "good";
    if (value >= b.warning) return "neutral";
    return "warning";
  } else {
    if (value <= b.good) return "good";
    if (value <= b.warning) return "neutral";
    return "warning";
  }
}

export function computeRatios(
  monthTotals: MonthTotals[],
  entries: Entry[],
  categories: CategoryFlag[],
  _transactions: InvestmentTx[] = [],
  _rates: Record<string, number> = { EUR: 1 }
): Ratios {
  if (monthTotals.length === 0) {
    return {
      savingsRate: null, fixedToIncome: null, variableToIncome: null, investmentRate: null,
      housingRatio: null, housingApplicable: false, avgMonthlyIncome: null, avgSavings: null, avgCostOfLiving: null,
    };
  }

  const totalRevenus = sum(monthTotals.map((t) => t.revenus));
  const totalFixes = sum(monthTotals.map((t) => t.fixes));
  const totalVariables = sum(monthTotals.map((t) => t.variables));
  const savings = savingsSummary(monthTotals);

  // Votre argent investi net sur la période : MÊME définition que dans l'épargne (monthTotals.netInvested) —
  // les actions reçues de l'employeur et les dividendes réinvestis n'en font pas partie.
  const totalInvested = sum(monthTotals.map((t) => t.netInvested));

  const housingCategoryNames = new Set(
    categories.filter((c) => HOUSING_KEYWORDS.some((k) => c.name.toLowerCase().includes(k))).map((c) => c.name)
  );
  const totalHousing = entries
    .filter((e) => housingCategoryNames.has(e.category))
    .reduce((s, e) => s + e.amount, 0);

  // Moyennes : mois avec des saisies (revenus ou dépenses) — un mois créé seulement par une transaction
  // d'investissement (aggregate) n'est pas un mois de budget et ne doit pas diviser les moyennes.
  const n = monthTotals.filter(hasEntries).length;

  const housingApplicable = totalHousing > 0;
  return {
    savingsRate: savings.savingsRate,
    fixedToIncome: totalRevenus > 0 ? (totalFixes / totalRevenus) * 100 : null,
    variableToIncome: totalRevenus > 0 ? (totalVariables / totalRevenus) * 100 : null,
    investmentRate: totalRevenus > 0 ? (totalInvested / totalRevenus) * 100 : null,
    housingRatio: totalRevenus > 0 && housingApplicable ? (totalHousing / totalRevenus) * 100 : null,
    housingApplicable,
    avgMonthlyIncome: n > 0 ? totalRevenus / n : null,
    avgSavings: savings.avgMonthlySavings,
    avgCostOfLiving: n > 0 ? (totalFixes + totalVariables) / n : null,
  };
}

// Pourcentages null quand il n'y a aucun revenu sur la période (non calculable, affiché « — »), jamais 0 %.
export type IncomeAllocation = {
  fixedPct: number | null;
  variablePct: number | null;
  investedPct: number | null;
  cashSavingsPct: number | null; // épargne bancaire NON investie (pour ne pas compter deux fois avec investedPct)
  remainderPct: number | null; // écart résiduel (devrait être ~0 si le solde début/fin est bien suivi chaque mois)
  fixedAmt: number;
  variableAmt: number;
  investedAmt: number;
  cashSavingsAmt: number;
  remainderAmt: number;
  totalRevenus: number;
};

// Où va chaque euro de revenu : fixes + variables + investi + épargne cash NON investie
// (+ un écart résiduel, affiché plutôt que masqué). Conçu pour toujours sommer à 100%.
// L'argent investi a déjà quitté le compte en banque, donc on le SOUSTRAIT de l'épargne
// bancaire brute pour ne pas le compter deux fois.
export function computeIncomeAllocation(
  monthTotals: MonthTotals[],
  transactions: InvestmentTx[] = [],
  rates: Record<string, number> = { EUR: 1 }
): IncomeAllocation {
  const totalRevenus = sum(monthTotals.map((t) => t.revenus));
  const totalFixes = sum(monthTotals.map((t) => t.fixes));
  const totalVariables = sum(monthTotals.map((t) => t.variables));
  // Épargne connue seulement (mois avec soldes) ; l'inconnu tombe dans l'« écart non expliqué »
  const totalEpargne = savingsSummary(monthTotals).totalSavings;
  const totalInvested = sum(monthTotals.map((t) => t.netInvested)); // votre argent investi (définition de l'épargne)
  // Épargne cash = épargne − investi sur les MÊMES mois (ceux dont les soldes sont connus) ; l'investi des autres
  // mois reste dans « investi » et l'inconnu dans l'écart non expliqué.
  const investedKnown = sum(monthTotals.filter((t) => t.epargne != null).map((t) => t.netInvested));
  const cashSavings = totalEpargne - investedKnown;
  const remainder = totalRevenus - totalFixes - totalVariables - totalInvested - cashSavings;

  if (totalRevenus <= 0) {
    return {
      fixedPct: null, variablePct: null, investedPct: null, cashSavingsPct: null, remainderPct: null,
      fixedAmt: totalFixes, variableAmt: totalVariables, investedAmt: totalInvested, cashSavingsAmt: cashSavings, remainderAmt: remainder,
      totalRevenus,
    };
  }

  return {
    fixedPct: (totalFixes / totalRevenus) * 100,
    variablePct: (totalVariables / totalRevenus) * 100,
    investedPct: (totalInvested / totalRevenus) * 100,
    cashSavingsPct: (cashSavings / totalRevenus) * 100,
    remainderPct: (remainder / totalRevenus) * 100,
    fixedAmt: totalFixes, variableAmt: totalVariables, investedAmt: totalInvested, cashSavingsAmt: cashSavings, remainderAmt: remainder,
    totalRevenus,
  };
}
