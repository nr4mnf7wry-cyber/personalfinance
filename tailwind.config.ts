import type { Config } from "tailwindcss";

// Jetons de design — source unique des couleurs (voir aussi lib/theme.ts pour les graphiques).
// L'échelle « gray » est redéfinie en neutres chauds de la marque, avec des contrastes
// conformes WCAG AA pour le texte (gray-400 et plus foncé ≥ 4.5:1 sur blanc).
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#12233f",        // texte fort, structure
        muted: "#5b6b82",      // texte secondaire
        accent: "#a8823c",     // or — action principale, accent signature
        "accent-strong": "#7f6128", // or foncé pour texte sur fond clair (contraste AA)
        cream: "#f5f0e6",      // fond d'accent léger
        canvas: "#f8f8f6",     // fond de page
        surface: "#ffffff",
        line: "#e6e4de",       // bordures
        positive: { DEFAULT: "#2f6f52", soft: "#eef5f1" },
        negative: { DEFAULT: "#9b3b3b", soft: "#fbf1f1" },
        warning: { DEFAULT: "#6b5426", soft: "#fbf6ec", line: "#e9dcc0" },
        // alias historiques
        green: { DEFAULT: "#2f6f52", 50: "#eef5f1" },
        red: { DEFAULT: "#9b3b3b", 50: "#fbf1f1" },
        gray: {
          50: "#f8f8f6",
          100: "#efede8",
          200: "#e6e4de",
          300: "#d6d2c8",
          400: "#6b7686",
          500: "#5b6b82",
          600: "#46546a",
          700: "#34425a",
          800: "#1f2d45",
          900: "#12233f",
        },
      },
      fontSize: {
        kpi: ["2.25rem", { lineHeight: "2.5rem", letterSpacing: "-0.02em", fontWeight: "600" }],
      },
    },
  },
  plugins: [],
};
export default config;
