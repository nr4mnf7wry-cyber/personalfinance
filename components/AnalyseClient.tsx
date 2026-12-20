"use client";
import DashboardAnalyse from "@/components/DashboardAnalyse";
import FlowsHistory from "@/components/FlowsHistory";
import PageHeader from "@/components/ui/PageHeader";
import MissingBalancesNotice from "@/components/MissingBalancesNotice";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";

// Budget → Analyse : analyse détaillée des flux + historique long terme
export default function AnalyseClient() {
  const { monthTotals, loading, savings, entries } = useWealthSnapshot();
  return (
    <div className="space-y-10">
      <div>
        <PageHeader title="Analyse" subtitle="Où va votre argent, comment il évolue et ce qui mérite votre attention" />
        {!loading && <div className="mb-6"><MissingBalancesNotice missing={savings.missingMonths} /></div>}
        <DashboardAnalyse />
      </div>
      {!loading && (
        <section className="space-y-3" aria-label="Historique des flux">
          <h2 className="text-h2 text-ink">Historique des flux</h2>
          <FlowsHistory monthTotals={monthTotals} entries={entries} />
        </section>
      )}
    </div>
  );
}
