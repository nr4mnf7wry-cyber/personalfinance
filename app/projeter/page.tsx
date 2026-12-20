import AppShell from "@/components/layout/AppShell";
import ProjeterObjectifs from "@/components/planning/ProjeterObjectifs";
import { msg } from "@/lib/i18n/app";

export default function ProjeterPage() {
  return (
    <AppShell title={msg("app.goalsSection.objectifs")}>
        <ProjeterObjectifs />
      </AppShell>
  );
}
