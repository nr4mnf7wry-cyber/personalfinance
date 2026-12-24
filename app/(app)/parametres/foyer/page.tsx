import HouseholdSettings from "@/components/settings/HouseholdSettings";
import PageHeader from "@/components/ui/PageHeader";
import { msg } from "@/lib/i18n/app";

export default function FoyerPage() {
  return (
    <>
      <PageHeader title={msg("app.estateClient.foyer")} />
      <HouseholdSettings />
    </>
  );
}
