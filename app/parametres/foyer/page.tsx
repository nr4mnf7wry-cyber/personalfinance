import AppShell from "@/components/AppShell";
import HouseholdSettings from "@/components/HouseholdSettings";

export default function FoyerPage() {
  return (
    <AppShell title="Foyer" subtitle="Partage volontaire, module par module, avec les membres de votre foyer">
      <HouseholdSettings />
    </AppShell>
  );
}
