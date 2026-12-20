import AppShell from "@/components/AppShell";
import CategoriesManager from "@/components/CategoriesManager";

export default function CategoriesPage() {
  return (
    <AppShell title="Catégories" subtitle="Renommer, regrouper ou arrêter vos catégories — l'historique est conservé">
      <CategoriesManager />
    </AppShell>
  );
}
