"use client";
import DashboardAnalyse from "@/components/DashboardAnalyse";
import FlowsHistory from "@/components/FlowsHistory";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";

// Budget → Analyse : analyse détaillée des flux + historique long terme
export default function AnalyseClient() {
  const { monthTotals, loading } = useWealthSnapshot();
  return (
    <div className="space-y-10">
      <DashboardAnalyse />
      {!loading && (
        <section className="space-y-3" aria-label="Historique des flux">
          <h2 className="text-lg font-semibold">Historique des flux</h2>
          <FlowsHistory monthTotals={monthTotals} />
        </section>
      )}
    </div>
  );
}
