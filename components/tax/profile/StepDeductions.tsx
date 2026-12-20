"use client";
import { Note } from "@/components/help/Help";
import { Field, Num, Eur, Grid, Block, type StepProps } from "@/components/tax/profile/fields";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import { inputClass } from "@/components/ui/Field";
import { msg } from "@/lib/i18n/tax";

export function Deductions({ p, up, t }: StepProps & { t: TaxSheet }) {
  const fromInv = t.app?.pensionSavingsFromInvestments;
  return (
    <div className="space-y-5">
      {p.persons.map((person, i) => (
        <Block key={i} title={p.persons.length > 1 ? `Dépenses et réductions — ${person.label}` : "Dépenses et réductions"}>
          <Grid>
            <Eur label={msg("tax.stepDeductions.epargne_pension_versee")} value={person.deductions.pensionSavings} onChange={(v) => up((d) => { d.persons[i].deductions.pensionSavings = v; })} from={person.deductions.pensionSavings == null && i === 0 && fromInv != null ? `Repris de Placements : ${Math.round(fromInv)} €` : undefined} />
            <Field label={msg("tax.stepDeductions.regime_choisi")} tip={msg("tax.stepDeductions.30_jusqu_au_plafond")}>{(id) => (
              <select id={id} className={`mt-1 ${inputClass}`} value={person.deductions.pensionRegime ?? ""} onChange={(e) => up((d) => { d.persons[i].deductions.pensionRegime = (e.target.value || null) as any; })}>
                <option value="">{msg("tax.stepDeductions.30_par_defaut")}</option><option value="30">30 %</option><option value="25">25 %</option>
              </select>
            )}</Field>
            <Eur label={msg("tax.stepDeductions.epargne_a_long_terme")} value={person.deductions.longTermSavings} onChange={(v) => up((d) => { d.persons[i].deductions.longTermSavings = v; })} />
            <Eur label={msg("tax.stepDeductions.assurance_groupe_cotisations_personnelles")} value={person.deductions.groupInsuranceOwn} onChange={(v) => up((d) => { d.persons[i].deductions.groupInsuranceOwn = v; })} />
            <Eur label={msg("tax.stepDeductions.dons_a_des_institutions")} value={person.deductions.donations} onChange={(v) => up((d) => { d.persons[i].deductions.donations = v; })} />
            <Eur label={msg("tax.stepDeductions.titres_services_achetes")} value={person.deductions.serviceVouchers} onChange={(v) => up((d) => { d.persons[i].deductions.serviceVouchers = v; })} />
            <Eur label={msg("tax.stepDeductions.rentes_alimentaires_payees")} value={person.deductions.maintenancePaid} onChange={(v) => up((d) => { d.persons[i].deductions.maintenancePaid = v; })} />
            <Eur label={msg("tax.stepDeductions.reduction_pour_actions_de")} value={person.deductions.employerSharesReduction} onChange={(v) => up((d) => { d.persons[i].deductions.employerSharesReduction = v; })} tip={msg("tax.stepDeductions.seulement_si_votre_plan")} />
          </Grid>
        </Block>
      ))}
      {p.dependants.some((d) => d.kind === "child") && (
        <Block title={msg("tax.stepDeductions.frais_de_garde_d")}>
          {p.dependants.map((dep, k) => dep.kind !== "child" ? null : (
            <Grid key={k}>
              <p className="text-small text-ink self-end pb-2">{dep.label || `Enfant ${k + 1}`}{dep.birthYear ? ` (${dep.birthYear})` : ""}</p>
              <Eur label={msg("tax.stepDeductions.montant_paye_attestation")} value={dep.childcarePaid} onChange={(v) => up((d) => { d.dependants[k].childcarePaid = v; })} />
              <Num label={msg("tax.stepDeductions.jours_de_garde")} value={dep.childcareDays} min={0} max={366} onChange={(v) => up((d) => { d.dependants[k].childcareDays = v; })} />
            </Grid>
          ))}
        </Block>
      )}
      <Note>Réductions énergie ou rénovation : aucune n'est paramétrée comme en vigueur pour les revenus 2026 en Flandre ; elles ne sont donc pas proposées.</Note>
    </div>
  );
}
