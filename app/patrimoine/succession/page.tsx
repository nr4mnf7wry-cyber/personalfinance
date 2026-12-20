import AppShell from "@/components/AppShell";
import EstateClient from "@/components/EstateClient";

export default function SuccessionPage() {
  return (
    <AppShell title="Succession" subtitle="Où se trouvent vos biens, qui en hérite et qui contacter — pour vos proches">
      <EstateClient />
    </AppShell>
  );
}
