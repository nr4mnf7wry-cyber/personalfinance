import AppShell from "@/components/AppShell";
import SimulatorTabs from "@/components/SimulatorTabs";

export default function ProjeterSimulateurPage() {
  return (
    <AppShell title="Simulateur" subtitle="Projection simple ou probabiliste de vos actifs">
      <SimulatorTabs />
    </AppShell>
  );
}
