import type { Ratios } from "@/lib/finance/ratios";
import { msg } from "@/lib/i18n/budget";

export type RatioKey = Exclude<keyof Ratios, "housingApplicable">;
export type RatioDef = { key: RatioKey; label: string; isPct: boolean; higherIsBetter: boolean };

export const RATIO_GROUPS: { title: string; items: RatioDef[] }[] = [
  { title: msg("budget.ratioDefs.epargne_et_investissement"), items: [
    { key: "savingsRate", label: msg("budget.analyseParts.taux_d_epargne"), isPct: true, higherIsBetter: true },
    { key: "investmentRate", label: msg("budget.analyseParts.taux_d_investissement"), isPct: true, higherIsBetter: true },
    { key: "avgSavings", label: msg("budget.ratioDefs.epargne_moyenne_par_mois"), isPct: false, higherIsBetter: true },
  ] },
  { title: msg("budget.ratioDefs.structure_des_depenses"), items: [
    { key: "fixedToIncome", label: msg("budget.analyseParts.charges_fixes_revenus"), isPct: true, higherIsBetter: false },
    { key: "variableToIncome", label: msg("budget.analyseParts.charges_variables_revenus"), isPct: true, higherIsBetter: false },
    { key: "housingRatio", label: msg("budget.analyseParts.ratio_logement"), isPct: true, higherIsBetter: false },
    { key: "avgCostOfLiving", label: msg("budget.ratioDefs.cout_de_la_vie"), isPct: false, higherIsBetter: false },
  ] },
];

export const JUDGMENT_STYLE: Record<string, { label: string; className: string }> = {
  good: { label: msg("budget.analyseParts.sain"), className: "bg-positive-soft text-positive" },
  neutral: { label: msg("budget.ratioDefs.a_surveiller"), className: "bg-warning-soft text-warning" },
  warning: { label: msg("budget.analyseParts.critique"), className: "bg-negative-soft text-negative" },
};
