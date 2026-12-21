// Source unique de vérité pour les groupes / catégories / sous-catégories.
// Modifiable librement — tout le reste de l'app (formulaire, dashboard, import Excel) s'appuie dessus.

import { GROUP_PALETTE } from "@/lib/theme";

export type Group = "revenus" | "fixes" | "variables" | "epargne";

export const GROUP_LABELS: Record<Group, string> = {
  revenus: "Revenus",
  fixes: "Dépenses fixes",
  variables: "Dépenses variables",
  epargne: "Épargne",
};

export const GROUP_COLORS: Record<Group, string> = GROUP_PALETTE;

export const MONTH_LABELS = [
  "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
  "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre",
];

// Abréviations sans ambiguïté (juin ≠ juil.)
export const MONTH_SHORT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
