import AppShell from "@/components/AppShell";
import InputHistorique from "@/components/InputHistorique";

export default function InputHistoriquePage() {
  return (
    <AppShell title="Historique des saisies" subtitle="Tous les mois, catégorie par catégorie — modifiable">
        <InputHistorique />
      </AppShell>
  );
}
