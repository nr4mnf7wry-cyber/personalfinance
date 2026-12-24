import GeneralSettings from "@/components/settings/GeneralSettings";
import PageHeader from "@/components/ui/PageHeader";
import { msg } from "@/lib/i18n/app";

export default function ParametresPage() {
  return (
    <>
      <PageHeader title={msg("app.taxLines.parametres")} />
      <GeneralSettings />
    </>
  );
}
