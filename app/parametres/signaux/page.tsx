import AppShell from "@/components/layout/AppShell";
import InsightSettings from "@/components/settings/InsightSettings";
import { msg } from "@/lib/i18n/app";

export default function SignauxPage() {
  return (<AppShell title={msg("app.insightsClient.signaux")}><InsightSettings /></AppShell>);
}
