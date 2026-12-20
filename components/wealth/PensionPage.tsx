"use client";

import { useMemo } from "react";
import PensionPanel from "@/components/investments/PensionPanel";
import PageHeader from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/States";
import { portfolioAt, DEFAULT_STALE_DAYS } from "@/lib/finance/valuation";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { msg } from "@/lib/i18n/wealth";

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
      <PageHeader title={msg("wealth.pensionPage.epargne_pension")} />
      <PensionPanel snapshot={s} items={current.items} prefs={prefs} update={update} />
    </div>
  );
}
