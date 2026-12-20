import AppShell from "@/components/AppShell";
import DataExport from "@/components/DataExport";

export default function ExportPage() {
  return (
    <AppShell title="Export" subtitle="Vos données, dans un format ouvert">
      <DataExport />
    </AppShell>
  );
}
