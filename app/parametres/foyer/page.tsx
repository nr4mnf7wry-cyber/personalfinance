import AppShell from "@/components/layout/AppShell";
import HouseholdSettings from "@/components/settings/HouseholdSettings";
import { msg } from "@/lib/i18n/app";

export default function FoyerPage() {
  return (
    <AppShell title={msg("app.estateClient.foyer")}>
      <HouseholdSettings />
    </AppShell>
  );
}
