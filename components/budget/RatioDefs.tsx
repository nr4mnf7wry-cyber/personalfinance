import type { Ratios } from "@/lib/finance/ratios";
import { msg } from "@/lib/i18n/budget";

export type RatioKey = Exclude<keyof Ratios, "housingApplicable">;
export type RatioDef = { key: RatioKey; label: string; isPct: boolean; higherIsBetter: boolean; help: string };

export const RATIO_GROUPS: { title: string; items: RatioDef[] }[] = [
  { title: msg("budget.ratioDefs.epargne_et_investissement"), items: [
    { key: "savingsRate", label: msg("budget.analyseParts.taux_d_epargne"), isPct: true, higherIsBetter: true, help: "Épargne (variation des soldes + argent investi) ÷ revenus." },
    { key: "investmentRate", label: msg("budget.analyseParts.taux_d_investissement"), isPct: true, higherIsBetter: true, help: "Votre argent investi net (achats − ventes) ÷ revenus. Les actions reçues de l'employeur n'y sont pas." },
    { key: "avgSavings", label: msg("budget.ratioDefs.epargne_moyenne_par_mois"), isPct: false, higherIsBetter: true, help: "Moyenne sur les mois dont les soldes sont saisis." },
  ] },
  { title: msg("budget.ratioDefs.structure_des_depenses"), items: [
    { key: "fixedToIncome", label: msg("budget.analyseParts.charges_fixes_revenus"), isPct: true, higherIsBetter: false, help: "Dépenses fixes ÷ revenus." },
    { key: "variableToIncome", label: msg("budget.analyseParts.charges_variables_revenus"), isPct: true, higherIsBetter: false, help: "Dépenses variables ÷ revenus." },
    { key: "housingRatio", label: msg("budget.analyseParts.ratio_logement"), isPct: true, higherIsBetter: false, help: "Loyer ou prêt hypothécaire ÷ revenus (catégories dont le nom contient loyer, hypothèque, logement…)." },
    { key: "avgCostOfLiving", label: msg("budget.ratioDefs.cout_de_la_vie"), isPct: false, higherIsBetter: false, help: "Dépenses fixes + variables, en moyenne par mois." },
  ] },
];

export const JUDGMENT_STYLE: Record<string, { label: string; className: string }> = {
  good: { label: msg("budget.analyseParts.sain"), className: "bg-positive-soft text-positive" },
  neutral: { label: msg("budget.ratioDefs.a_surveiller"), className: "bg-warning-soft text-warning" },
  warning: { label: msg("budget.analyseParts.critique"), className: "bg-negative-soft text-negative" },
};
