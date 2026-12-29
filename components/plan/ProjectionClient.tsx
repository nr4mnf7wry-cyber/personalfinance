"use client";
// Plan › Projection : « Selon le plan » (patrimoine net actuel + capacité d'épargne du plan + effet marché, objectifs en jalons)
// par défaut quand un plan actif existe ; éventail Monte Carlo libre, comparaison de scénarios et projection simple restent
// disponibles. Hypothèses du Plan : le même jeu que les objectifs et le plan.
import AssumptionsPanel from "@/components/plan/AssumptionsPanel";
import SimulatorTabs from "@/components/planning/SimulatorTabs";
import PageHeader from "@/components/ui/PageHeader";
import { useAssumptions } from "@/lib/hooks/useAssumptions";

export default function ProjectionClient() {
  const a = useAssumptions();
  return (
    <div className="space-y-6">
      <PageHeader title="Projection" subtitle="Patrimoine net projeté selon le plan, objectifs en jalons" />
      <details className="group">
        <summary className="cursor-pointer text-sm font-medium inline-flex items-center gap-2">Hypothèses du Plan<span className="text-caption font-normal text-muted">capacité, rendements, inflation — partagées avec vos objectifs</span></summary>
        <div className="mt-3"><AssumptionsPanel a={a} /></div>
      </details>
      <SimulatorTabs />
    </div>
  );
}
