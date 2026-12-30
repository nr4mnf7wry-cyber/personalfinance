"use client";
// Actions de l'employeur : valeur de tous les lots détenus, gain sur l'argent réellement payé, dates de blocage et
// d'acquisition, plans d'entreprise. Calculs : lib/finance/employerEquity.
import Link from "next/link";
import { useMemo } from "react";
import { HoldingsHero, scopeOf } from "@/components/investments/HoldingsHero";
import PlansEditor from "@/components/investments/PlansEditor";
import PositionsPanel from "@/components/investments/PositionsPanel";
import SplitBar from "@/components/investments/SplitBar";
import Amount from "@/components/ui/Amount";
import { buttonClass } from "@/components/ui/Button";
import Facts from "@/components/ui/Facts";
import PageHeader from "@/components/ui/PageHeader";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { capitalSplit, employerOwnTotals, employerPriceEur } from "@/lib/finance/employerEquity";
import { ruleConfig } from "@/lib/finance/insightsEngine";
import { buildLots, lotMethods } from "@/lib/finance/lots";
import { formatDate, num } from "@/lib/format";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";

export default function EmployerPage() {
  const s = useWealthSnapshot(); const { prefs, update } = usePreferences();
  const scope = useMemo(() => scopeOf(s, "employer"), [s]);
  const t = useMemo(() => employerOwnTotals(buildLots(s.transactions, { methods: lotMethods(s.instruments) }).lots, new Set(scope.items.map((i) => i.key)), employerPriceEur(s.portfolio.items, s.rates), s.rates), [s, scope]);
  const split = useMemo(() => { const keys = new Set(scope.items.map((i) => i.key)); return capitalSplit(s.portfolio.positions.filter((p: any) => keys.has(p.key)), scope.missing.length ? null : scope.value, s.rates); }, [s, scope]);
  if (s.loading) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  const share = s.employerShareOfNetWorth; const limit = ruleConfig("employer_concentration", prefs.insightRules as any).threshold ?? 10;
  const next = s.employer.timeline[0];
  return (
    <div className="rise space-y-9">
      <PageHeader title="Actions de l'employeur" back={{ href: "/patrimoine", label: "Patrimoine" }}><Link href="/patrimoine/investissements?vue=operations&nouveau=1" className={buttonClass("primary")}>Ajouter une opération</Link></PageHeader>
      <HoldingsHero s={s} scope={scope} gain={t.gain} cost={t.ownPaid} />
      <Facts items={[
        { label: "Part du patrimoine net", value: share == null ? "—" : <span className={share > limit ? "text-warning" : ""}>{num(share, 1)} %</span> },
        s.employer.lockedValue > 0 && { label: "Bloqué", value: <Amount value={s.employer.lockedValue} digits={0} /> },
        s.employer.unvestedValue > 0 && { label: "Non acquis", value: <Amount value={s.employer.unvestedValue} digits={0} /> },
        next && { label: next.kind === "vesting" ? "Prochaine acquisition" : "Fin de blocage", value: formatDate(next.date + "T12:00:00"), sub: `${num(next.quantity, 0)} actions` },
      ]} />
      <SplitBar own={split.own} employer={split.employer} reinvested={split.reinvested} gain={split.gain} marketValue={scope.missing.length ? null : scope.value} />
      <PositionsPanel snapshot={s} items={scope.items} />
      <PlansEditor plans={prefs.employerPlans ?? []} onSave={(p) => update({ employerPlans: p })} />
    </div>
  );
}
