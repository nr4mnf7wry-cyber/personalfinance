// Jetons de design — SOURCE UNIQUE des couleurs et de la typographie.
// Utilisés par : tailwind.config.ts (classes), app/layout.tsx (variables CSS :root),
// lib/theme.ts (graphiques Recharts). Aucune couleur ne doit être écrite en dur ailleurs.
//
// Contrastes vérifiés (WCAG 2.2 AA) : tout texte ≥ 4,5:1 sur surface et sur canvas ;
// séries de graphiques ≥ 3:1 sur blanc (WCAG 1.4.11).

type Palette = Record<string, string>;

export const light: Palette = {
  ink: "#12233f",            // texte fort, titres, structure
  muted: "#5b6b82",          // texte secondaire
  accent: "#a8823c",         // or — décoratif (traits, puces, état actif)
  "accent-strong": "#7f6128", // or foncé — texte et boutons sur fond clair
  cream: "#f5f0e6",          // fond d'accent léger
  canvas: "#f8f8f6",         // fond de page
  surface: "#ffffff",
  line: "#e6e4de",           // bordures, séparateurs
  positive: "#2f6f52", "positive-soft": "#eef5f1",
  negative: "#9b3b3b", "negative-soft": "#fbf1f1",
  warning: "#6b5426", "warning-soft": "#fbf6ec", "warning-line": "#e9dcc0",
  caution: "#a8650f",   // ambre des barres de statut (≥ 3:1), distinct de l'or de la marque
  info: "#36526f", "info-soft": "#eef2f6",
  employer: "#5a3591", "employer-soft": "#f1ecf8",   // lots reçus de l'employeur (accent neutre, pas un gain)
  "gray-50": "#f8f8f6", "gray-100": "#efede8", "gray-200": "#e6e4de", "gray-300": "#d6d2c8",
  "gray-400": "#636e7f", "gray-500": "#5b6b82", "gray-600": "#46546a", "gray-700": "#34425a",
  "gray-800": "#1f2d45", "gray-900": "#12233f",
};

// Mode sombre : jetons PRÉPARÉS, contrastes vérifiés, mais le thème n'est pas encore activé
// (pas de bascule). Ils s'appliqueront sous [data-theme="dark"] quand il le sera.
export const dark: Palette = {
  ink: "#e9edf3", muted: "#a3b1c4", accent: "#c9a45e", "accent-strong": "#d8b672",
  cream: "#2a2516", canvas: "#0d1522", surface: "#141e2e", line: "#2a3a52",
  positive: "#71c29b", "positive-soft": "#14291f",
  negative: "#ec9a9a", "negative-soft": "#2e1818",
  warning: "#e2c27f", "warning-soft": "#2a2312", "warning-line": "#4a3d1f",
  caution: "#e0a24a",
  info: "#9fbad6", "info-soft": "#16233a",
  employer: "#c3a6ec", "employer-soft": "#24183a",
  "gray-50": "#111a29", "gray-100": "#18233a", "gray-200": "#22304a", "gray-300": "#2f3f5a",
  "gray-400": "#94a2b6", "gray-500": "#a3b1c4", "gray-600": "#b9c4d3", "gray-700": "#cfd7e2",
  "gray-800": "#e1e6ee", "gray-900": "#e9edf3",
};

// Palette des séries de graphiques : 8 teintes sourdes, distinctes pour les daltonismes
// protan / deutan / tritan (écart ΔE ≥ 14 entre chaque paire, simulation Machado 2009),
// contraste ≥ 3:1 sur blanc, et éloignées du vert et du rouge sémantiques : une série
// neutre ne doit jamais ressembler à un gain ou une perte.
export const viz = ["#1F3A64", "#A8823C", "#3E9CA3", "#60689F", "#76542D", "#7446B9", "#8C8154", "#2D5E76"] as const;

// Échelle typographique (taille, interlignage, graisse).
export const type = {
  // Échelle « relevé » : 44 (chiffre principal) · 20 (titres) · 15 · 13 · 12
  display: ["2.75rem", { lineHeight: "3rem", letterSpacing: "-0.03em", fontWeight: "600" }],
  h1: ["1.25rem", { lineHeight: "1.75rem", letterSpacing: "-0.01em", fontWeight: "600" }],
  h2: ["1.0625rem", { lineHeight: "1.5rem", letterSpacing: "-0.005em", fontWeight: "600" }],
  h3: ["0.9375rem", { lineHeight: "1.375rem", fontWeight: "600" }],
  body: ["0.875rem", { lineHeight: "1.375rem" }],
  small: ["0.8125rem", { lineHeight: "1.25rem" }],
  caption: ["0.75rem", { lineHeight: "1rem" }],
} as const;

// Mouvement : durées, courbes et distances — aucune valeur en dur dans les composants.
export const motion = {
  fast: "150ms", base: "220ms", slow: "300ms", reveal: "600ms", number: "400ms",
  easeStandard: "cubic-bezier(0.2, 0, 0, 1)", easeEmphasized: "cubic-bezier(0.3, 0, 0, 1.15)",
  revealDistance: "12px", stagger: "40ms", press: "0.98",
} as const;
// Élévation : deux niveaux seulement.
export const elevation = { 1: "0 1px 2px rgba(18,35,63,0.04), 0 1px 3px rgba(18,35,63,0.04)", 2: "0 8px 24px rgba(18,35,63,0.10), 0 2px 6px rgba(18,35,63,0.06)" } as const;

const channels = (hex: string) => {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(" ");
};

/** Variables CSS (canaux RVB) injectées dans <head> : clair sur :root, sombre préparé. */
export function cssVariables(): string {
  const block = (p: Palette) => Object.entries(p).map(([k, v]) => `--c-${k}:${channels(v)};`).join("");
  const vizVars = viz.map((v, i) => `--viz-${i + 1}:${v};`).join("");
  const m = `--motion-fast:${motion.fast};--motion-base:${motion.base};--motion-slow:${motion.slow};--motion-reveal:${motion.reveal};--motion-number:${motion.number};--ease-standard:${motion.easeStandard};--ease-emphasized:${motion.easeEmphasized};--reveal-distance:${motion.revealDistance};--stagger:${motion.stagger};--press-scale:${motion.press};--elev-1:${elevation[1]};--elev-2:${elevation[2]};`;
  return `:root{${m}${block(light)}${vizVars}--bg:${light.canvas};--surface:${light.surface};--border:${light.line};--text:${light.ink};--text-muted:${light.muted};--accent:${light.accent};--ink:${light.ink};--green:${light.positive};--red:${light.negative};}`
    + `:root[data-theme="dark"]{${block(dark)}--bg:${dark.canvas};--surface:${dark.surface};--border:${dark.line};--text:${dark.ink};--text-muted:${dark.muted};--accent:${dark.accent};--ink:${dark.ink};--green:${dark.positive};--red:${dark.negative};}`
    + `.on-navy{${block(navy)}--bg:${navy.canvas};--surface:${navy.surface};--border:${navy.line};--text:${navy.ink};--text-muted:${navy.muted};--accent:${navy.accent};--ink:${navy.ink};--green:${navy.positive};--red:${navy.negative};color:${navy.ink};}`;
}

/** Panneaux bleu nuit (menu latéral, en-tête de la Vue d'ensemble) : jetons du mode sombre sur fond marine, dans les deux thèmes. */
export const navy: Palette = { ...dark, canvas: "#12233f", surface: "#1a2d4c", line: "#2c4063", "gray-50": "#1d3153", "gray-100": "#22375a", "gray-200": "#2c4063", "gray-300": "#38507a" };

/** Couleur Tailwind adossée à une variable (supporte l'opacité : bg-ink/10). */
export const tw = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;
