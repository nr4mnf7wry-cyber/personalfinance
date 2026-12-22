"use client";

import { useRouter } from "next/navigation";
import EmployerEquityPanel from "@/components/investments/EmployerEquityPanel";
import PageHeader from "@/components/ui/PageHeader";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/wealth";

// Patrimoine → Actions de l'employeur : page à part entière (plus un 3e niveau d'onglets dans Investissements).
export default function EmployerEquityPage() {
  const s = useWealthSnapshot();
  const { prefs, ready, update } = usePreferences();
  const router = useRouter();
  if (s.loading || !ready) return <PageSkeleton rows={4} />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  return (
    <div>
      <PageHeader title={msg("wealth.patrimoineEnsemble.actions_de_l_employeur")}
        menu={[{ label: msg("wealth.employerEquityPage.ajouter_un_lot_transactions"), href: "/patrimoine/investissements?vue=transactions" }]} />
      <EmployerEquityPanel snapshot={s} prefs={prefs} update={update} onAddLot={() => router.push("/patrimoine/investissements?vue=transactions")} />
    </div>
  );
}
