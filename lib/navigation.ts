import { msg } from "@/lib/i18n/common";
// Architecture de navigation — source unique (barre principale, onglets, mobile, palette de commandes).
export type Tab = { href: string; label: string };
export type Section = { href: string; label: string; tabs?: Tab[]; base?: string; short?: string }; // base : préfixe d'URL de la section si différent de href ; short : libellé mobile

// Architecture : 3 sections + la Saisie (une action, à part).
//  Vue d'ensemble — où j'en suis ?
//  Plan — plan annuel (pluriannuel), ce mois (planificateur), objectifs, projection : un modèle et un jeu d'hypothèses communs
//  Patrimoine — ce que je possède, mes dettes et ma fiscalité
export const SECTIONS: Section[] = [
  { href: "/dashboard", label: msg("common.dashboardGeneral.vue_d_ensemble") },
  {
    href: "/plan", label: "Plan",
    tabs: [
      { href: "/plan/annuel", label: "Plan annuel" },
      { href: "/plan", label: "Ce mois" },
      { href: "/plan/objectifs", label: "Objectifs" },
      { href: "/plan/projection", label: "Projection" },
    ],
  },
  {
    href: "/patrimoine", label: msg("common.patrimoineEnsemble.patrimoine"),
    tabs: [
      { href: "/patrimoine", label: msg("common.taxSheet.synthese") },
      { href: "/patrimoine/investissements", label: msg("common.adminDashboard.investissements") },
      { href: "/patrimoine/dettes", label: msg("common.debtsClient.dettes") },
      { href: "/patrimoine/fiscalite", label: msg("common.taxYearView.fiscalite") },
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
    { href: "/parametres/planification", label: "Planification" },
    { href: "/parametres/foyer", label: "Ménage" },
    { href: "/parametres/profil-fiscal", label: "Profil fiscal" },
    { href: "/parametres/fiscalite", label: msg("common.nav.parametres_fiscaux") },
    { href: "/parametres/export", label: msg("common.nav.export") },
  ],
};
