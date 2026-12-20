import AppShell from "@/components/AppShell";
import TaxParameters from "@/components/TaxParameters";

export default function FiscalitePage() {
  return (
    <AppShell title="Paramètres fiscaux" subtitle="Belgique — valeurs, sources et dates de vérification">
      <TaxParameters />
    </AppShell>
  );
}
