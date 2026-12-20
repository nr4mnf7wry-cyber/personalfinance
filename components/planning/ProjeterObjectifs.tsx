"use client";

import GoalsSection from "@/components/planning/GoalsSection";
import { PageSkeleton } from "@/components/ui/States";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

export default function ProjeterObjectifs() {
  const { loading, grossAssets, avgMonthlySavings } = useWealthSnapshot();
  if (loading) return <PageSkeleton />;
  return <GoalsSection currentWealth={grossAssets} avgMonthlySavings={avgMonthlySavings} />;
}
