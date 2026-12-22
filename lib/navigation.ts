import { msg } from "@/lib/i18n/common";
// Architecture de navigation — source unique (barre principale, onglets, mobile, palette de commandes).
export type Tab = { href: string; label: string };
export type Section = { href: string; label: string; tabs?: Tab[]; base?: string; short?: string }; // base : préfixe d'URL de la section si différent de href ; short : libellé mobile

// Architecture : 5 sections + la Saisie (une action, à part).
//  Vue d'ensemble — où j'en suis ?   Flux — où va l'argent ce mois-ci ? (calendrier, analyse)
//  Patrimoine — qu'est-ce que je possède ?   Projets & objectifs — pour quoi je mets de côté ?
//  Projeter — et dans 10 ans ? (simulateur, fiscalité)
export const SECTIONS: Section[] = [
  { href: "/dashboard", label: msg("common.dashboardGeneral.vue_d_ensemble") },
  {
    href: "/budget", label: "Flux",
    tabs: [
      { href: "/budget", label: "Calendrier" },
      { href: "/budget/analyse", label: msg("common.analyseClient.analyse") },
    ],
  },
  {
    href: "/patrimoine", label: msg("common.patrimoineEnsemble.patrimoine"),
    tabs: [
      { href: "/patrimoine", label: msg("common.taxSheet.synthese") },
      { href: "/patrimoine/investissements", label: msg("common.adminDashboard.investissements") },
      { href: "/patrimoine/dettes", label: msg("common.debtsClient.dettes") },
    ],
  },
  { href: "/objectifs", label: "Projets & objectifs", short: "Objectifs" },
  {
    href: "/projeter/simulateur", base: "/projeter", label: msg("common.navigation.projeter"),
    tabs: [
      { href: "/projeter/simulateur", label: msg("common.projeter_simulateur.simulateur") },
      { href: "/projeter/fiscalite", label: msg("common.taxYearView.fiscalite") },
    ],
  },
];
// + Saisie : ouvre le calendrier en mode saisie, sur aujourd'hui
export const SAISIE: Section = { href: "/input", label: msg("common.navigation.saisie") };

// Menu du compte
export const SETTINGS: Section = {
  href: "/parametres", label: msg("common.taxLines.parametres"),
  tabs: [
    { href: "/parametres", label: msg("common.taxLines.parametres") },
    { href: "/parametres/categories", label: msg("common.nav.categories") },
    { href: "/parametres/charges-fixes", label: "Charges fixes" },
    { href: "/parametres/foyer", label: "Ménage" },
    { href: "/parametres/fiscalite", label: msg("common.nav.parametres_fiscaux") },
    { href: "/parametres/export", label: msg("common.nav.export") },
  ],
};
