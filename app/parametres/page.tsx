import AppShell from "@/components/layout/AppShell";
import GeneralSettings from "@/components/settings/GeneralSettings";
import { msg } from "@/lib/i18n/app";

export default function ParametresPage() {
  return (
    <AppShell title={msg("app.taxLines.parametres")}>
      <GeneralSettings />
    </AppShell>
  );
}
