import type { Config } from "tailwindcss";
import { tw, type } from "./lib/tokens";

// Toutes les couleurs viennent de lib/tokens.ts via des variables CSS (prêtes pour le mode sombre).
// L'échelle « gray » est redéfinie en neutres de la marque (texte gray-400+ ≥ 4,5:1).
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      boxShadow: { "elev-1": "var(--elev-1)", "elev-2": "var(--elev-2)" },
      colors: {
        ink: tw("ink"),
        muted: tw("muted"),
        accent: tw("accent"),
        "accent-strong": tw("accent-strong"),
        cream: tw("cream"),
        canvas: tw("canvas"),
        surface: tw("surface"),
        line: tw("line"),
        positive: { DEFAULT: tw("positive"), soft: tw("positive-soft") },
        negative: { DEFAULT: tw("negative"), soft: tw("negative-soft") },
        warning: { DEFAULT: tw("warning"), soft: tw("warning-soft"), line: tw("warning-line") },
        info: { DEFAULT: tw("info"), soft: tw("info-soft") },
        caution: tw("caution"),
        employer: { DEFAULT: tw("employer"), soft: tw("employer-soft") },
        // alias historiques
        green: { DEFAULT: tw("positive"), 50: tw("positive-soft") },
        red: { DEFAULT: tw("negative"), 50: tw("negative-soft") },
        gray: Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map((n) => [n, tw(`gray-${n}`)])),
      },
      fontSize: {
        kpi: type.display as any,
        display: type.display as any,
        h1: type.h1 as any,
        h2: type.h2 as any,
        h3: type.h3 as any,
        body: type.body as any,
        small: type.small as any,
        caption: type.caption as any,
      },
      spacing: { 18: "4.5rem" },
      maxWidth: { content: "72rem", form: "40rem" },
    },
  },
  plugins: [],
};
export default config;
