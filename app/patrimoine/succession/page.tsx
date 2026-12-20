import AppShell from "@/components/layout/AppShell";
import EstateClient from "@/components/wealth/EstateClient";
import { msg } from "@/lib/i18n/app";

export default function SuccessionPage() {
  return (
    <AppShell title={msg("app.patrimoine_succession.succession")}>
      <EstateClient />
    </AppShell>
  );
}
