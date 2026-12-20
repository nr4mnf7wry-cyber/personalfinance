import AppShell from "@/components/layout/AppShell";
import DataExport from "@/components/settings/DataExport";
import { msg } from "@/lib/i18n/app";

export default function ExportPage() {
  return (
    <AppShell title={msg("app.nav.export")}>
      <DataExport />
    </AppShell>
  );
}
