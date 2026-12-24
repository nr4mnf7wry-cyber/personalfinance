import CategoriesManager from "@/components/budget/CategoriesManager";
import PageHeader from "@/components/ui/PageHeader";
import { msg } from "@/lib/i18n/app";

export default function CategoriesPage() {
  return (
    <>
      <PageHeader title={msg("app.nav.categories")} />
      <CategoriesManager />
    </>
  );
}
