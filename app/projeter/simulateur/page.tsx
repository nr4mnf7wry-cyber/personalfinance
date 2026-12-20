import AppShell from "@/components/AppShell";
import DashboardSimulator from "@/components/DashboardSimulator";

export default function ProjeterSimulateurPage() {
  return (
    <AppShell title="Simulateur" subtitle="Trajectoire de vos actifs selon votre rythme d'épargne">
        <DashboardSimulator />
      </AppShell>
  );
}
