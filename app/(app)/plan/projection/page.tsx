import SimulatorTabs from "@/components/planning/SimulatorTabs";
import PageHeader from "@/components/ui/PageHeader";
import { msg } from "@/lib/i18n/app";

export default function ProjeterSimulateurPage() {
  return (
    <>
      <PageHeader title={msg("app.projeter_simulateur.simulateur")} />
      <SimulatorTabs />
    </>
  );
}
