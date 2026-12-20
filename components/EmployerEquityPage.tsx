"use client";

import { useRouter } from "next/navigation";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePreferences } from "@/lib/usePreferences";
import EmployerEquityPanel from "@/components/investments/EmployerEquityPanel";
import PageHeader from "@/components/ui/PageHeader";
import { PageSkeleton, ErrorState } from "@/components/ui/States";

// Patrimoine → Actions de l'employeur : page à part entière (plus un 3e niveau d'onglets dans Investissements).
export default function EmployerEquityPage() {
  const s = useWealthSnapshot();
  const { prefs, ready, update } = usePreferences();
  const router = useRouter();
  if (s.loading || !ready) return <PageSkeleton rows={4} />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  return (
    <div>
      <PageHeader title="Actions de l'employeur" subtitle="Ce qui est à vous, ce que vous avez payé, ce que l'employeur vous a donné"
        menu={[{ label: "Ajouter un lot (transactions)", href: "/patrimoine/investissements?vue=transactions" }]} />
      <EmployerEquityPanel snapshot={s} prefs={prefs} update={update} onAddLot={() => router.push("/patrimoine/investissements?vue=transactions")} />
    </div>
  );
}
