import Nav from "@/components/Nav";
import { BlurProvider } from "@/components/BlurToggle";
import PageHeader from "@/components/ui/PageHeader";

// Gabarit commun des pages connectées : navigation + zone de contenu (+ en-tête optionnel)
export default function AppShell({ title, subtitle, children }: { title?: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <BlurProvider>
      <Nav />
      <main id="main" className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 sm:pb-10">
        {title && <PageHeader title={title} subtitle={subtitle} />}
        {children}
      </main>
    </BlurProvider>
  );
}
