import { Suspense } from "react";
import GoalWizard from "@/components/goals/GoalWizard";
import AppShell from "@/components/layout/AppShell";
import { PageSkeleton } from "@/components/ui/States";

export default function NouvelObjectifPage() {
  return <AppShell><Suspense fallback={<PageSkeleton rows={3} />}><GoalWizard /></Suspense></AppShell>;
}
