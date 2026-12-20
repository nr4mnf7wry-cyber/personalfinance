// Couleurs des graphiques — dérivées de lib/tokens.ts (source unique).
// Règle : le vert et le rouge sont réservés aux signaux financiers (gain/perte, dépassement) ;
// les séries neutres utilisent la palette `viz`.
import { light, viz } from "@/lib/tokens";

export const INK = light.ink;
export const SLATE = light.muted;
export const GOLD = light.accent;
export const POSITIVE = light.positive;
export const NEGATIVE = light.negative;
export const WARNING = light.warning;
export const CAUTION = light.caution;

// Éléments de structure des graphiques
export const GRID = light["gray-100"];
export const AXIS_TEXT = light.muted;
export const AXIS_LINE = light.line;
export const CURSOR_FILL = light.canvas;
export const UNKNOWN = light["gray-300"];   // « non renseigné » / statut inconnu (jamais une série)

// Lots reçus de l'employeur : accent neutre dédié (jamais le vert des gains)
export const EMPLOYER = viz[5];

export const CATEGORICAL_PALETTE: readonly string[] = viz;
export const VIZ = viz;

// Patrimoine : liquidités, investissements cotés, non coté
export const WEALTH_PALETTE = [viz[0], viz[1], viz[2]];

// Groupes budgétaires : séries neutres (pas de vert pour les revenus)
export const GROUP_PALETTE = {
  revenus: viz[0],
  fixes: viz[3],
  variables: viz[1],
  epargne: viz[2],
};

// Style commun des infobulles de graphiques
export const TOOLTIP_STYLE = { fontSize: 13, borderRadius: 8, border: "1px solid var(--border)", boxShadow: "0 4px 16px rgba(18,35,63,0.08)" };

export const AXIS_TICK = { fontSize: 11, fill: AXIS_TEXT } as const;

export { axisEuro } from "@/lib/format";
