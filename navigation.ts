import { msg } from "@/lib/i18n/common";
// Architecture de navigation — source unique (barre principale, onglets, mobile, palette de commandes).
export type Tab = { href: string; label: string };
export type Section = { href: string; label: string; tabs?: Tab[]; base?: string; short?: string }; // base : préfixe d'URL de la section si différent de href ; short : libellé mobile

// Architecture : 5 questions, 5 sections.
//  Vue d'ensemble — où j'en suis ?   Flux — où va l'argent ce mois-ci ?
//  Projets & objectifs — pour quoi je mets de côté ?   Patrimoine — qu'est-ce que je possède ? (stock)
//  Projeter — et dans 10 ans ? (simulateur, fiscalité)
// La Saisie est une action, à part.
export const SECTIONS: Section[] = [
  {
    href: "/dashboard", label: msg("common.dashboardGeneral.vue_d_ensemble"),
    tabs: [
      { href: "/dashboard", label: msg("common.navigation.tableau_de_bord") },
      { href: "/dashboard/signaux", label: msg("common.insightsClient.signaux") },
      { href: "/dashboard/revues", label: msg("common.reviewsClient.revues_mensuelles") },
    ],
  },
  {
    href: "/budget", label: "Flux",
    tabs: [
      { href: "/budget", label: msg("common.navigation.ce_mois") },
      { href: "/budget/analyse", label: msg("common.analyseClient.analyse") },
      { href: "/budget/recurrents", label: msg("common.navigation.recurrents") },
    ],
  },
  {
    href: "/objectifs", label: "Projets & objectifs", short: "Objectifs",
    tabs: [
      { href: "/objectifs", label: "En cours" },
      { href: "/objectifs/nouveau", label: "Nouvel objectif" },
    ],
  },
  {
    href: "/patrimoine", label: msg("common.patrimoineEnsemble.patrimoine"),
    tabs: [
      { href: "/patrimoine", label: msg("common.taxSheet.synthese") },
      { href: "/patrimoine/investissements", label: msg("common.adminDashboard.investissements") },
      { href: "/patrimoine/epargne-pension", label: msg("common.pensionPage.epargne_pension") },
      { href: "/patrimoine/actions-employeur", label: msg("common.navigation.actions_employeur") },
      { href: "/patrimoine/dettes", label: msg("common.debtsClient.dettes") },
      { href: "/patrimoine/succession", label: msg("common.patrimoine_succession.succession") },
    ],
  },
  {
    href: "/projeter/simulateur", base: "/projeter", label: msg("common.navigation.projeter"),
    tabs: [
      { href: "/projeter/simulateur", label: msg("common.projeter_simulateur.simulateur") },
      { href: "/projeter/fiscalite", label: msg("common.taxYearView.fiscalite") },
    ],
  },
];
export const SAISIE: Section = {
  href: "/input", label: msg("common.navigation.saisie"),
  tabs: [
    { href: "/input", label: msg("common.navigation.ce_mois_ci") },
    { href: "/input/historique", label: msg("common.dashboardGeneral.historique") },
  ],
};

export const SETTINGS: Section = {
  href: "/parametres", label: msg("common.taxLines.parametres"),
  tabs: [
    { href: "/parametres", label: msg("common.navigation.general") },
    { href: "/parametres/categories", label: msg("common.nav.categories") },
    { href: "/parametres/foyer", label: msg("common.estateClient.foyer") },
    { href: "/parametres/export", label: msg("common.nav.export") },
    { href: "/parametres/signaux", label: msg("common.insightsClient.signaux") },
    { href: "/parametres/fiscalite", label: msg("common.nav.parametres_fiscaux") },
  ],
};

