import AppShell from "@/components/layout/AppShell";
import TaxParameters from "@/components/tax/TaxParameters";
import { msg } from "@/lib/i18n/app";

export default function FiscalitePage() {
  return (
    <AppShell title={msg("app.nav.parametres_fiscaux")}>
      <TaxParameters />
    </AppShell>
  );
}
