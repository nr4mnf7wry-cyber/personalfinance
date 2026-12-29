"use client";
// Hypothèses de placement PARTAGÉES (les mêmes que Projection et Objectifs) : affichées ici, jamais copiées.
import AssumptionsPanel from "@/components/plan/AssumptionsPanel";
import { useAssumptions } from "@/lib/hooks/useAssumptions";

export default function PlanSharedAssumptions() {
  const a = useAssumptions();
  return <AssumptionsPanel a={a} compact />;
}
