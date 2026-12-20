import AppShell from "@/components/layout/AppShell";
import SimulatorTabs from "@/components/planning/SimulatorTabs";
import { msg } from "@/lib/i18n/app";

export default function ProjeterSimulateurPage() {
  return (
    <AppShell title={msg("app.projeter_simulateur.simulateur")}>
      <SimulatorTabs />
    </AppShell>
  );
}
