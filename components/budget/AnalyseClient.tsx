"use client";
import Link from "next/link";
import DashboardAnalyse from "@/components/budget/DashboardAnalyse";
import FlowsHistory from "@/components/budget/FlowsHistory";
import MissingBalancesNotice from "@/components/layout/MissingBalancesNotice";
import { buttonClass } from "@/components/ui/Button";
import PageHeader from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/States";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/budget";

// Budget → Analyse : analyse détaillée des flux + historique long terme
export default function AnalyseClient() {
  const { monthTotals, loading, savings, entries } = useWealthSnapshot();
  // Rien à analyser : une phrase et une action, pas de graphique vide
  if (!loading && entries.length === 0) return (
    <div className="space-y-6">
      <PageHeader title={msg("budget.analyseClient.analyse")} />
      <EmptyState title="Rien à analyser pour l'instant" hint="L'analyse apparaît dès que vous avez noté des dépenses ou des revenus pour au moins un mois."
        action={<Link href="/input" className={buttonClass("primary")}>Ouvrir la saisie</Link>} />
    </div>
  );
  return (
    <div className="space-y-8">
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
