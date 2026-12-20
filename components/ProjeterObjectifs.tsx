"use client";

import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { PageSkeleton } from "@/components/ui/States";
import GoalsSection from "@/components/GoalsSection";

export default function ProjeterObjectifs() {
  const { loading, grossAssets, avgMonthlySavings } = useWealthSnapshot();
  if (loading) return <PageSkeleton />;
  return <GoalsSection currentWealth={grossAssets} avgMonthlySavings={avgMonthlySavings} />;
}
