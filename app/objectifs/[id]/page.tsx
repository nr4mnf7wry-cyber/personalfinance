import GoalDetail from "@/components/goals/GoalDetail";
import AppShell from "@/components/layout/AppShell";

export default function GoalPage({ params }: { params: { id: string } }) {
  return <AppShell><GoalDetail id={params.id} /></AppShell>;
}
