"use client";
// Plan › Projection : une seule projection, selon le plan. Hypothèses : le même jeu que les objectifs et le plan
// (chargées à l'ouverture seulement : la page reste légère).
import dynamic from "next/dynamic";
import { useState } from "react";
import PlanProjection from "@/components/plan/PlanProjection";
import PageHeader from "@/components/ui/PageHeader";
import { useAssumptionsFrom } from "@/lib/hooks/useAssumptions";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

const AssumptionsPanel = dynamic(() => import("@/components/plan/AssumptionsPanel"));

export default function ProjectionClient() {
  const s = useWealthSnapshot(); const a = useAssumptionsFrom(s); const [open, setOpen] = useState(false);
  return (
    <div className="space-y-8">
      <PageHeader title="Projection" />
      <PlanProjection s={s} A={a} />
      <details onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}><summary className="cursor-pointer text-h2 text-ink">Hypothèses</summary>{open && <div className="mt-4"><AssumptionsPanel a={a} compact /></div>}</details>
    </div>
  );
}
