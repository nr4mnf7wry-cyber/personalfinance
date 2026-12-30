"use client";
// Épargne-pension : valeur des contrats et fonds, versements de l'année face au plafond du régime choisi.
// Plafonds et taux : paramètres fiscaux datés et sourcés (lib/tax/params) ; paramètre absent → calcul non fait, jamais supposé.
import Link from "next/link";
import { useMemo } from "react";
import { HoldingsHero, scopeOf } from "@/components/investments/HoldingsHero";
import PositionsPanel from "@/components/investments/PositionsPanel";
import Amount from "@/components/ui/Amount";
import { buttonClass } from "@/components/ui/Button";
import Facts from "@/components/ui/Facts";
import PageHeader from "@/components/ui/PageHeader";
import Segmented from "@/components/ui/Segmented";
import { ErrorState, PageSkeleton } from "@/components/ui/States";
import { pensionContributionsByYear } from "@/lib/finance/valuation";
import { formatDate, num } from "@/lib/format";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useWealthSnapshot } from "@/lib/hooks/useWealthSnapshot";
import { bestPensionRegime, deadline, getParam, pensionSavingsStatus } from "@/lib/tax/params";

const REGIMES = [{ id: "30", label: "30 %" }, { id: "25", label: "25 %" }] as const;
export default function PensionPage() {
  const s = useWealthSnapshot(); const { prefs, update } = usePreferences(); const year = new Date().getFullYear();
  const scope = useMemo(() => scopeOf(s, "pension"), [s]);
  const byYear = useMemo(() => pensionContributionsByYear(s.transactions, new Set<string>(s.instruments.filter((i) => i.isPensionSavings).map((i) => i.id))), [s.transactions, s.instruments]);
  if (s.loading) return <PageSkeleton />;
  if (s.error) return <ErrorState message={s.error} onRetry={s.refresh} />;
  const paid = byYear[year] ?? 0; const regime = prefs.pensionRegime?.[String(year)] ?? "30";
  const st = pensionSavingsStatus(s.taxParams, year, paid, regime); const best = bestPensionRegime(s.taxParams, year, paid);
  const due = deadline(s.taxParams, "pension.deadline_mmdd", year); const advance = getParam(s.taxParams, "pension.advance_tax_rate", year);
  return (
    <div className="rise space-y-9">
      <PageHeader title="Épargne-pension" back={{ href: "/patrimoine", label: "Patrimoine" }}><Link href="/patrimoine/investissements?vue=operations&nouveau=1" className={buttonClass("primary")}>Ajouter un versement</Link></PageHeader>
      <HoldingsHero s={s} scope={scope} />
      <section aria-labelledby="h-room" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="h-room" className="text-h2 text-ink">Versements {year}</h2>
          <Segmented label="Régime fiscal" items={REGIMES} value={regime} onChange={(r) => update({ pensionRegime: { ...(prefs.pensionRegime ?? {}), [String(year)]: r } })} /></div>
        {!st.ok ? <p className="text-small text-warning"><Link href="/parametres/fiscalite" className="underline">Paramètre fiscal {year} à compléter</Link></p> : <>
          <div className="goal-bar" role="progressbar" aria-valuemin={0} aria-valuemax={st.ceiling} aria-valuenow={Math.min(st.contributed, st.ceiling)} aria-label="Versé face au plafond"><span style={{ width: `${Math.min((st.contributed / st.ceiling) * 100, 100)}%` }} /></div>
          <Facts items={[
            { label: "Versé", value: <Amount value={st.contributed} digits={0} /> }, { label: "Plafond", value: <Amount value={st.ceiling} digits={0} /> },
            st.over > 0 ? { label: "Au-dessus du plafond", value: <span className="text-warning"><Amount value={st.over} digits={0} /></span> } : { label: "Reste à verser", value: <Amount value={st.remaining} digits={0} />, sub: due ? `avant le ${formatDate(due)}` : undefined },
            { label: `Avantage fiscal${st.verified ? "" : " (à vérifier)"}`, value: <Amount value={st.estimatedBenefit} digits={0} />, sub: "Estimation" },
            best && best.regime !== regime && { label: `Avec le régime ${best.regime} %`, value: <Amount value={best.regime === "30" ? best.a.estimatedBenefit : best.b.estimatedBenefit} digits={0} /> },
            advance.ok && { label: "Taxe à 60 ans", value: `${num(Number(advance.value), 0)} %` },
          ]} /></>}
      </section>
      <PositionsPanel snapshot={s} items={scope.items} />
      {Object.keys(byYear).length > 0 && <Facts title="Par année" items={Object.entries(byYear).sort().reverse().map(([y, v]) => ({ label: y, value: <Amount value={v} digits={0} /> }))} />}
    </div>
  );
}
