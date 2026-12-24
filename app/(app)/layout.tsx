import AppShell from "@/components/layout/AppShell";

// Cadre persistant : en-tête, navigation et fournisseurs restent montés d'une page à l'autre (seul le contenu change).
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
