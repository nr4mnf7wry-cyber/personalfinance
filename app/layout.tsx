import { msg } from "@/lib/i18n/app";
import "./globals.css";
import { cssVariables } from "@/lib/tokens";
import Providers from "./providers";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: msg("app.nav.budget_patrimoine"),
  description: "Suivi mensuel des finances personnelles et des investissements",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        {/* Jetons de couleur (lib/tokens.ts) — source unique */}
        <style dangerouslySetInnerHTML={{ __html: cssVariables() }} />
      </head>
      <body>
        <a href="#main" className="skip-link">{msg("app.layout.tsx.aller_au_contenu")}</a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
