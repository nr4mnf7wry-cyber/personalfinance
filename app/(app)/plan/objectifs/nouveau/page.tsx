import { Suspense } from "react";
import GoalWizard from "@/components/goals/GoalWizard";
import { PageSkeleton } from "@/components/ui/States";

export default function NouvelObjectifPage() {
  return <Suspense fallback={<PageSkeleton rows={3} />}><GoalWizard /></Suspense>;
}
