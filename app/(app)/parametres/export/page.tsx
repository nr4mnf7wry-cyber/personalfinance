import DataExport from "@/components/settings/DataExport";
import PageHeader from "@/components/ui/PageHeader";
import { msg } from "@/lib/i18n/app";

export default function ExportPage() {
  return (
    <>
      <PageHeader title={msg("app.nav.export")} />
      <DataExport />
    </>
  );
}
