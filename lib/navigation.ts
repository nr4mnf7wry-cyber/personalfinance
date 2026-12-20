// Architecture de navigation — source unique (barre principale, onglets, mobile, palette de commandes).
export type Tab = { href: string; label: string };
export type Section = { href: string; label: string; tabs?: Tab[] };

// Architecture : 4 questions, 4 sections.
//  Vue d'ensemble — où j'en suis ?   Budget — comment je dépense ? (flux)
//  Patrimoine — qu'est-ce que je possède ? (stock)   Projeter — où je vais ?
// La Saisie est une action, à part.
export const SECTIONS: Section[] = [
  {
    href: "/dashboard", label: "Vue d'ensemble",
    tabs: [
      { href: "/dashboard", label: "Tableau de bord" },
      { href: "/dashboard/signaux", label: "Signaux" },
      { href: "/dashboard/revues", label: "Revues mensuelles" },
    ],
  },
  {
    href: "/budget", label: "Budget",
    tabs: [
      { href: "/budget", label: "Ce mois" },
      { href: "/budget/analyse", label: "Analyse" },
      { href: "/budget/recurrents", label: "Récurrents" },
    ],
  },
  {
    href: "/patrimoine", label: "Patrimoine",
    tabs: [
      { href: "/patrimoine", label: "Synthèse" },
      { href: "/patrimoine/investissements", label: "Investissements" },
      { href: "/patrimoine/epargne-pension", label: "Épargne-pension" },
      { href: "/patrimoine/actions-employeur", label: "Actions employeur" },
      { href: "/patrimoine/dettes", label: "Dettes" },
      { href: "/patrimoine/succession", label: "Succession" },
    ],
  },
  {
    href: "/projeter", label: "Projeter",
    tabs: [
      { href: "/projeter", label: "Objectifs" },
      { href: "/projeter/simulateur", label: "Simulateur" },
      { href: "/projeter/fiscalite", label: "Fiscalité" },
    ],
  },
];
export const SAISIE: Section = {
  href: "/input", label: "Saisie",
  tabs: [
    { href: "/input", label: "Ce mois-ci" },
    { href: "/input/historique", label: "Historique" },
  ],
};

export const SETTINGS: Section = {
  href: "/parametres", label: "Paramètres",
  tabs: [
    { href: "/parametres", label: "Général" },
    { href: "/parametres/categories", label: "Catégories" },
    { href: "/parametres/foyer", label: "Foyer" },
    { href: "/parametres/export", label: "Export" },
    { href: "/parametres/signaux", label: "Signaux" },
    { href: "/parametres/fiscalite", label: "Paramètres fiscaux" },
  ],
};

export const ADMIN: Tab = { href: "/admin", label: "Admin" };
