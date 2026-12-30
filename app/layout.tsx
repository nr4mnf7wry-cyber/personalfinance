import { msg } from "@/lib/i18n/app";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import { THEME_SCRIPT } from "@/lib/themeScript";
import { cssVariables } from "@/lib/tokens";
import Providers from "./providers";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: BRAND,
  description: "Suivi mensuel des finances personnelles et des investissements",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        {/* Jetons de couleur (lib/tokens.ts) — source unique */}
        <style dangerouslySetInnerHTML={{ __html: cssVariables() }} />
        {/* Apparence choisie (Paramètres) appliquée avant le premier affichage */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <a href="#main" className="skip-link">{msg("app.layout.tsx.aller_au_contenu")}</a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
