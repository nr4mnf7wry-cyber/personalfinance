"use client";
// Placements : valeur, gain et trois vues (positions, opérations, répartition). Épargne-pension et actions de
// l'employeur ont leur propre fiche ; toutes leurs opérations restent dans la même liste (Opérations).
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import AllocationPanel from "@/components/investments/AllocationPanel";
import FundCosts from "@/components/investments/FundCosts";
import { HoldingsHero, scopeOf } from "@/components/investments/HoldingsHero";
import IncomePanel from "@/components/investments/IncomePanel";
import PositionsPanel from "@/components/investments/PositionsPanel";
import TransactionsPanel from "@/components/investments/TransactionsPanel";
import Button from "@/components/ui/Button";
import PageHeader from "@/components/ui/PageHeader";
import Segmented from "@/components/ui/Segmented";
import { EmptyState, ErrorState, PageSkeleton } from "@/components/ui/States";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

const TABS = [{ id: "positions", label: "Positions" }, { id: "operations", label: "Opérations" }, { id: "repartition", label: "Répartition" }] as const;
type TabId = (typeof TABS)[number]["id"];
// Anciennes vues (?vue= ou ?onglet=) → où elles vivent désormais
const OLD: Record<string, TabId | `/${string}`> = { synthese: "positions", transactions: "operations", revenus: "operations", allocation: "repartition",
  pension: "/patrimoine/epargne-pension", noncote: "/patrimoine", employeur: "/patrimoine/actions-employeur" };

export default function InvestmentsPage() {
  const s = useWealthSnapshot(); const { prefs, update } = usePreferences(); const router = useRouter();
  const [tab, setTab] = useState<TabId>("positions"); const [adding, setAdding] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search); const v = q.get("vue") ?? q.get("onglet"); if (!v) return;
    const to = q.get("origine") === "employeur" ? "/patrimoine/actions-employeur" : OLD[v] ?? v;
    if (to.startsWith("/")) { router.replace(to); return; }
    if (TABS.some((t) => t.id === to)) setTab(to as TabId);
    if (q.get("nouveau")) setAdding(true);
  }, [router]);
  const select = (t: TabId) => {
    setTab(t); const u = new URL(window.location.href); ["onglet", "origine", "nouveau"].forEach((k) => u.searchParams.delete(k)); u.searchParams.set("vue", t);
    window.history.replaceState(window.history.state, "", u.toString());
  };
  const scope = useMemo(() => scopeOf(s, "listed"), [s]);
  if (s.loading) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  const changed = () => { s.refresh(); s.refreshPrices(); };
  return (
    <div className="rise space-y-8">
      <PageHeader title="Placements" />
      <HoldingsHero s={s} scope={scope} onFix={() => select("positions")} />
      <Segmented label="Vues" items={TABS} value={tab} onChange={select} />
      {tab === "positions" && <PositionsPanel snapshot={s} items={scope.items} emptyAction={<Button data-edit variant="primary" onClick={() => { setAdding(true); select("operations"); }}>Ajouter une opération</Button>} />}
      {tab === "operations" && <div className="space-y-10"><TransactionsPanel instruments={s.instruments} transactions={s.transactions} plans={prefs.employerPlans ?? []} onChanged={changed} startOpen={adding} /><IncomePanel snapshot={s} onChanged={s.refreshPrices} /></div>}
      {tab === "repartition" && s.portfolio.items.length === 0 && <EmptyState title="Aucune position détenue" />}
      {tab === "repartition" && s.portfolio.items.length > 0 && <div className="space-y-10"><AllocationPanel snapshot={s} items={s.portfolio.items} prefs={prefs} update={update} /><FundCosts snapshot={s} items={s.portfolio.items} /></div>}
    </div>
  );
}
