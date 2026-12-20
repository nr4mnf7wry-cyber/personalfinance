import CategoriesManager from "@/components/budget/CategoriesManager";
import AppShell from "@/components/layout/AppShell";
import { msg } from "@/lib/i18n/app";

export default function CategoriesPage() {
  return (
    <AppShell title={msg("app.nav.categories")}>
      <CategoriesManager />
    </AppShell>
  );
}
