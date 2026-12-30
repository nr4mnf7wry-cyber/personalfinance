import { msg } from "@/lib/i18n/common";
// Architecture de navigation — source unique (barre principale, onglets, mobile, palette de commandes).
export type Tab = { href: string; label: string };
export type Section = { href: string; label: string; tabs?: Tab[]; base?: string; short?: string }; // base : préfixe d'URL de la section si différent de href ; short : libellé mobile

// Architecture : 3 sections + la Saisie (une action, à part).
//  Vue d'ensemble — où j'en suis ?
//  Patrimoine — actifs − dettes (une fiche par actif et par prêt), placements et impôts
//  Plan — plan annuel (3 ans, avec les objectifs), ce mois (planificateur), projection : un modèle et un jeu d'hypothèses communs
export const SECTIONS: Section[] = [
  { href: "/dashboard", label: msg("common.dashboardGeneral.vue_d_ensemble") },
  {
    href: "/patrimoine", label: msg("common.patrimoineEnsemble.patrimoine"),
    tabs: [
      { href: "/patrimoine", label: "Actifs et dettes" },
      { href: "/patrimoine/investissements", label: "Placements" },
      { href: "/patrimoine/fiscalite", label: "Impôts" },
    ],
  },
  {
    href: "/plan", label: "Plan",
    tabs: [
      { href: "/plan/annuel", label: "Plan annuel" },
      { href: "/plan", label: "Ce mois" },
      { href: "/plan/projection", label: "Projection" },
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
    { href: "/parametres/foyer", label: "Compte à deux" },
    { href: "/parametres/profil-fiscal", label: "Profil fiscal" },
    { href: "/parametres/fiscalite", label: msg("common.nav.parametres_fiscaux") },
    { href: "/parametres/export", label: msg("common.nav.export") },
  ],
};
