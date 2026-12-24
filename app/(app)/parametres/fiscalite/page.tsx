import TaxParameters from "@/components/tax/TaxParameters";
import PageHeader from "@/components/ui/PageHeader";
import { msg } from "@/lib/i18n/app";

export default function FiscalitePage() {
  return (
    <>
      <PageHeader title={msg("app.nav.parametres_fiscaux")} />
      <TaxParameters />
    </>
  );
}
