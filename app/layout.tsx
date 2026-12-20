import "./globals.css";
import type { Metadata } from "next";
import Providers from "./providers";
import { cssVariables } from "@/lib/tokens";

export const metadata: Metadata = {
  title: "Budget & Patrimoine",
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
        <a href="#main" className="skip-link">Aller au contenu</a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
