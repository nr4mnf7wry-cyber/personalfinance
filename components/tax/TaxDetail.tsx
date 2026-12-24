"use client";
import { Note } from "@/components/help/Help";
import TaxLines, { KindBadge } from "@/components/tax/TaxLines";
import { type TaxSheet as Sheet } from "@/components/tax/useTaxSheet";
import Amount from "@/components/ui/Amount";
import { msg } from "@/lib/i18n/tax";

export function Detail({ t, section }: { t: Sheet; section: "revenus" | "deductions" | "autres" }) {
  const r = t.result!;
  const lines = r.lines.filter((l) => l.section === section);
  return (
    <div className="space-y-8">
      <Disclaimer />
      {section === "revenus" && t.budgetIncome.total > 0 && (
        <p className="text-small text-muted">Repère : {t.budgetIncome.months} mois de revenus <strong>{msg("tax.taxDetail.nets")}</strong>{msg("tax.taxDetail.saisis_dans_le_budget")}<Amount value={t.budgetIncome.total} digits={0} />{msg("tax.taxDetail.la_fiche_fiscale_a")}<strong>{msg("tax.taxDetail.bruts")}</strong> de votre fiche 281.10 ou de vos fiches de paie.</p>
      )}
      <TaxLines lines={lines} title={section === "revenus" ? "Revenus" : section === "deductions" ? "Déductions et réductions" : "Autres taxes et prélèvements"}
        empty={section === "deductions" ? "Aucune dépense déductible ni réduction saisie. Complétez l'étape « Déductions » du profil." : section === "autres" ? "Aucune autre taxe saisie." : "Aucun revenu saisi."} />
      {section === "revenus" && <TaxLines lines={r.lines.filter((l) => l.section === "calcul")} title={msg("tax.taxDetail.calcul_de_l_impot")} />}
      {section === "autres" && (
        <Note>{msg("tax.taxDetail.taxe_de_circulation_et")}</Note>
      )}
    </div>
  );
}

/** `year` = année de revenus affichée ; l'exercice d'imposition est l'année suivante. */
export function Limits({ year }: { year: number }) {
  return (
    <details className="text-small">
      <summary className="cursor-pointer text-muted">{msg("tax.taxDetail.limites_du_calcul")}</summary>
      <ul className="mt-2 list-disc pl-5 space-y-1 text-muted">
        <li>{msg("tax.taxDetail.aucune_comparaison_automatique_avec")}</li>
        <li>{msg("tax.taxDetail.non_estimes_signales_quand")}</li>
        <li>{msg("tax.taxDetail.repartition_federal_regional_de")}</li>
        <li>{msg("tax.taxDetail.taxe_de_circulation_et_2")}</li>
        <li>Codes de la déclaration : non affichés tant qu'ils ne sont pas vérifiés pour l'exercice {year + 1}.</li>
      </ul>
    </details>
  );
}

export function Disclaimer() {
  return <Note>{msg("tax.taxDetail.simulation_pour_preparer_votre")}</Note>;
}
