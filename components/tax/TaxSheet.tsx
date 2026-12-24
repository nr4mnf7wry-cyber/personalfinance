"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { Note } from "@/components/help/Help";
import { Detail } from "@/components/tax/TaxDetail";
import TaxLines from "@/components/tax/TaxLines";
import { Synthese } from "@/components/tax/TaxSummary";
import { useTaxSheet } from "@/components/tax/useTaxSheet";
import { fieldBase } from "@/components/ui/Field";
import PageHeader from "@/components/ui/PageHeader";
import Segmented from "@/components/ui/Segmented";
import { PageSkeleton, ErrorState } from "@/components/ui/States";
import { downloadCsv } from "@/lib/csv";
import { msg } from "@/lib/i18n/tax";
// Vues secondaires chargées à la demande : la Synthèse s'affiche sans attendre leur code.
const lazyView = <P,>(load: () => Promise<{ default: React.ComponentType<P> }>) => dynamic(load, { loading: () => <PageSkeleton rows={4} /> });
const TaxYearView = lazyView(() => import("@/components/tax/TaxYearView"));
const TaxProfileWizard = lazyView(() => import("@/components/tax/TaxProfileWizard"));
const TaxOpportunities = lazyView(() => import("@/components/tax/TaxOpportunities"));
const TaxScenarios = lazyView(() => import("@/components/tax/TaxScenarios"));
const TaxSalary = lazyView(() => import("@/components/tax/TaxSalary"));

const VIEWS = [
  { id: "synthese", label: msg("tax.taxSheet.synthese") }, { id: "revenus", label: msg("tax.taxSheet.revenus") }, { id: "salaire", label: "Salaire" }, { id: "deductions", label: msg("tax.taxSheet.deductions_reductions") },
  { id: "placements", label: msg("tax.taxSheet.patrimoine_placements") }, { id: "autres", label: msg("tax.taxSheet.autres_taxes") }, { id: "opportunites", label: msg("tax.taxSummary.opportunites") },
  { id: "scenarios", label: msg("tax.monteCarloClient.scenarios") }, { id: "profil", label: msg("tax.taxSheet.profil_fiscal") },
] as const;
type View = (typeof VIEWS)[number]["id"];

export default function TaxSheet() {
  const router = useRouter();
  const sp = useSearchParams() ?? new URLSearchParams();
  const now = new Date().getFullYear();
  const year = Number(sp.get("annee")) || now;
  const view = (VIEWS.find((v) => v.id === sp.get("vue"))?.id ?? "synthese") as View;
  const go = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v == null) q.delete(k); else q.set(k, v); }
    router.replace(`/patrimoine/fiscalite?${q.toString()}`, { scroll: false });
  };
  const t = useTaxSheet(year);
  const years = useMemo(() => Array.from(new Set([now, now - 1, ...Array.from(new Set((t.params ?? []).map((p: any) => p.incomeYear)))])).filter((y) => y >= 2025).sort((a, b) => b - a), [t.params, now]);

  const exportCsv = () => {
    if (!t.result) return;
    const rows: (string | number)[][] = [["Section", "Ligne", "Montant (EUR)", "Statut", "Traitement", "Source"]];
    t.result.lines.forEach((l) => rows.push([l.section, l.label, l.amount == null ? "" : l.amount.toFixed(2), l.status, l.treatment, l.source]));
    rows.push(["", "Simulation pour préparer la déclaration — pas un conseil fiscal", "", "", "", ""]);
    downloadCsv(`fiche-fiscale-revenus-${year}.csv`, rows);
  };

  return (
    <div>
      <PageHeader title={msg("tax.taxYearView.fiscalite")} subtitle={`Revenus ${year} · exercice d'imposition ${year + 1}`}
        menu={[{ label: msg("tax.taxSheet.exporter_la_fiche_en"), onClick: exportCsv }, { label: msg("tax.taxYearView.parametres_fiscaux_et_sources"), href: "/parametres/fiscalite" }]}>
        <select aria-label={msg("tax.taxYearView.annee_de_revenus")} className={`${fieldBase} px-3 py-2`} value={year} onChange={(e) => go({ annee: e.target.value })}>
          {years.map((y) => <option key={y} value={y}>Revenus {y} · exercice {y + 1}</option>)}
        </select>
      </PageHeader>

      <div className="mb-5"><Segmented label={msg("tax.taxSheet.vues_de_la_fiche")} items={VIEWS} value={view} onChange={(id) => go({ vue: id === "synthese" ? null : id, etape: null })} /></div>

      {t.error ? <ErrorState message={t.error} onRetry={t.refresh} />
        : t.loading || !t.result || !t.profile ? <PageSkeleton rows={6} />
        : (
          <div key={view} className="fade-in">
            {!t.encryption && <p className="text-small text-warning bg-warning-soft border border-warning-line rounded-md px-3 py-2 mb-4">{msg("tax.taxSheet.chiffrement_non_configure_le")}</p>}
            {view === "synthese" && <Synthese t={t} year={year} go={go} />}
            {view === "revenus" && <Detail t={t} section="revenus" />}
            {view === "salaire" && <TaxSalary t={t} year={year} />}
            {view === "deductions" && <Detail t={t} section="deductions" />}
            {view === "placements" && (
              <div className="space-y-8">
                <TaxLines lines={t.result.lines.filter((l) => l.section === "placements")} title={msg("tax.taxSheet.placements_dans_la_fiche")} empty={msg("tax.taxSheet.aucun_revenu_de_placement")} />
                <div>
                  <h2 className="text-h3 text-ink mb-1">{msg("tax.taxSheet.detail_par_rubrique")}</h2>
                  <Note>{msg("tax.taxSheet.saisie_des_interets_epargne")}</Note>
                  <TaxYearView embeddedYear={year} onChange={t.refreshInterest} />
                </div>
              </div>
            )}
            {view === "autres" && <Detail t={t} section="autres" />}
            {view === "opportunites" && <TaxOpportunities t={t} year={year} />}
            {view === "scenarios" && <TaxScenarios t={t} year={year} />}
            {view === "profil" && <TaxProfileWizard t={t} year={year} step={sp.get("etape")} onStep={(s) => go({ etape: s })} />}
          </div>
        )}
      <p className="text-caption text-muted mt-12 border-t border-line pt-3">{msg("tax.taxSheet.simulation_pas_une_declaration")}</p>
    </div>
  );
}


