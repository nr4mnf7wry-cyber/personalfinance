import AppShell from "@/components/AppShell";
import GeneralSettings from "@/components/GeneralSettings";

export default function ParametresPage() {
  return (
    <AppShell title="Paramètres" subtitle="Compte et préférences d'affichage">
      <GeneralSettings />
    </AppShell>
  );
}
