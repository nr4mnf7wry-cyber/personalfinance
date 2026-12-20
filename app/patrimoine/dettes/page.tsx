import AppShell from "@/components/AppShell";
import DebtsClient from "@/components/DebtsClient";

export default function PatrimoineDettesPage() {
  return (
    <AppShell title="Dettes" subtitle="Capital restant dû, échéancier et remboursements anticipés">
        <DebtsClient />
      </AppShell>
  );
}
