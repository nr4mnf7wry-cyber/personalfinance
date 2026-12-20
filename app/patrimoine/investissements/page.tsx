import AppShell from "@/components/AppShell";
import InvestmentsClient from "@/components/InvestmentsClient";
import PrivateInvestments from "@/components/PrivateInvestments";

export default function PatrimoineInvestissementsPage() {
  return (
    <AppShell title="Investissements" subtitle="Positions, transactions et placements non cotés">
        <div className="space-y-12">
          <InvestmentsClient />
          <PrivateInvestments />
        </div>
      </AppShell>
  );
}
