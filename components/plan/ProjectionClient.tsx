"use client";
// Plan › Projection : une seule projection, selon le plan. Hypothèses : le même jeu que les objectifs et le plan.
import AssumptionsPanel from "@/components/plan/AssumptionsPanel";
import PlanProjection from "@/components/plan/PlanProjection";
import PageHeader from "@/components/ui/PageHeader";
import { useAssumptionsFrom } from "@/lib/hooks/useAssumptions";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

export default function ProjectionClient() {
  const s = useWealthSnapshot(); const a = useAssumptionsFrom(s);
  return (
    <div className="space-y-8">
      <PageHeader title="Projection" />
      <PlanProjection s={s} A={a} />
      <details><summary className="cursor-pointer text-h2 text-ink">Hypothèses</summary><div className="mt-4"><AssumptionsPanel a={a} compact /></div></details>
    </div>
  );
}
