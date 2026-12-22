"use client";
import DashboardAnalyse from "@/components/budget/DashboardAnalyse";
import FlowsHistory from "@/components/budget/FlowsHistory";
import MissingBalancesNotice from "@/components/layout/MissingBalancesNotice";
import PageHeader from "@/components/ui/PageHeader";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/budget";

// Budget → Analyse : analyse détaillée des flux + historique long terme
export default function AnalyseClient() {
  const { monthTotals, loading, savings, entries } = useWealthSnapshot();
  return (
    <div className="space-y-10">
      <div>
        <PageHeader title={msg("budget.analyseClient.analyse")} />
        {!loading && <div className="mb-6"><MissingBalancesNotice missing={savings.missingMonths} /></div>}
        <DashboardAnalyse />
      </div>
      {!loading && (
        <section className="space-y-3" aria-label={msg("budget.analyseClient.historique_des_flux")}>
          <h2 className="text-h2 text-ink">{msg("budget.analyseClient.historique_des_flux")}</h2>
          <FlowsHistory monthTotals={monthTotals} entries={entries} />
        </section>
      )}
    </div>
  );
}
