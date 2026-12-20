"use client";

import { useMemo } from "react";
import { useWealthSnapshot } from "@/lib/useWealthSnapshot";
import { usePreferences } from "@/lib/usePreferences";
import { portfolioAt, DEFAULT_STALE_DAYS } from "@/lib/valuation";
import PensionPanel from "@/components/investments/PensionPanel";
import PageHeader from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/States";

// Patrimoine → Épargne-pension : page dédiée (auparavant un onglet des investissements).
export default function PensionPage() {
  const s = useWealthSnapshot();
  const { prefs, ready, update } = usePreferences();
  const now = useMemo(() => new Date(), []);
  const current = useMemo(() => portfolioAt(s.transactions, s.instruments, s.histories, s.rates, now, prefs.staleDays ?? DEFAULT_STALE_DAYS),
    [s.transactions, s.instruments, s.histories, s.rates, now, prefs.staleDays]);
  if (s.loading || !ready) return <PageSkeleton rows={4} />;
  return (
    <div>
      <PageHeader title="Épargne-pension" subtitle="Versements de l'année, plafond et avantage fiscal (3e pilier)" />
      <PensionPanel snapshot={s} items={current.items} prefs={prefs} update={update} />
    </div>
  );
}
