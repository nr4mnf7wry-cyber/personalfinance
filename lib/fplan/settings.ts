// Plan pluriannuel — réglages par défaut du plan (pur). Aucune valeur externe ici (indexation, inflation : hypothèses
// sourcées et datées, gérées à part) ; seuls des choix d'outil documentés par le cahier des charges :
// horizon 3 ans (fixe : le plan préparé en N couvre N+1 à N+3, revu chaque fin d'année), préparation en octobre, arrondi à 10 €, ordre d'allocation réserve → pension → objectifs → investissements →
// remboursement anticipé. Mois de réserve, montant d'épargne-pension et remboursement anticipé : null = à compléter
// (l'épargne-pension prend alors le montant fiscalement optimal de Fiscalité).
import type { PlanSettings } from "@/lib/fplan/types";

/** Horizon du plan : 3 ans, fixe (le plan glisse d'un an chaque fin d'année). */
export const PLAN_HORIZON = 3;

export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  horizon: PLAN_HORIZON, planningMonth: 10,
  defaultMethod: { salary: "schedule", revenus: "seasonal", fixes: "schedule", variables: "seasonal", projets: "schedule" },
  runRateMonths: 6, incompleteMonths: "exclude", seasonality: true, seasonalityRefYear: null, roundTo: 10,
  allocation: { reserveMonths: null, order: ["reserve", "pension", "goals", "investments", "prepayment"], pensionAmount: null, prepayment: null },
};

/** Réglages enregistrés (partiels) complétés par les défauts — jamais de valeur inventée pour un champ inconnu. */
export function planSettingsOf(stored: Partial<PlanSettings> | null | undefined): PlanSettings {
  const s = stored ?? {};
  return { ...DEFAULT_PLAN_SETTINGS, ...s, horizon: PLAN_HORIZON,
    defaultMethod: { ...DEFAULT_PLAN_SETTINGS.defaultMethod, ...(s.defaultMethod ?? {}) }, allocation: { ...DEFAULT_PLAN_SETTINGS.allocation, ...(s.allocation ?? {}) } };
}
