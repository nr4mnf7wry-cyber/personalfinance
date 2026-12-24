"use client";
import clsx from "clsx";
import { Note } from "@/components/help/Help";
import { Field, Num, Eur, Grid, Block, type StepProps } from "@/components/tax/profile/fields";
import { Autres } from "@/components/tax/profile/StepAutres";
import { Placements } from "@/components/tax/profile/StepPlacements";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import Amount from "@/components/ui/Amount";
import Button from "@/components/ui/Button";
import { inputClass } from "@/components/ui/Field";
import Masked from "@/components/ui/Masked";
import { msg } from "@/lib/i18n/tax";
import { companyCarBenefit } from "@/lib/tax/benefits";
import { emptyEmployee, type Person } from "@/lib/tax/profile";

export function Revenus({ p, up, t, year }: StepProps & { t: TaxSheet; year: number }) {
  return (
    <div className="space-y-5">
      <p className="text-caption text-muted">{msg("tax.stepRevenus.reprenez_les_montants_de")}<strong>fiche 281.10</strong> (ou le cumul de vos fiches de paie). Lecture automatique de PDF non proposée : les formats varient selon le secrétariat social et une lecture erronée fausserait tout le calcul ; chaque champ se saisit et se vérifie à la main.{t.budgetIncome.total > 0 && <> Repère : <Amount value={t.budgetIncome.total} digits={0} />{msg("tax.stepRevenus.de_revenus")}<strong>{msg("tax.taxDetail.nets")}</strong> dans le Budget ({t.budgetIncome.months} mois).</>}</p>
      {p.persons.map((person, i) => <PersonIncome key={i} person={person} i={i} up={up} t={t} year={year} multi={p.persons.length > 1} />)}
    </div>
  );
}

export function PersonIncome({ person, i, up, t, year, multi }: { person: Person; i: number; up: StepProps["up"]; t: TaxSheet; year: number; multi: boolean }) {
  const e = person.employee;
  const set = (fn: (x: NonNullable<Person["employee"]>) => void) => up((d) => { fn(d.persons[i].employee!); });
  const car = e?.companyCar ? companyCarBenefit(t.params, year, e.companyCar) : null;
  const who = multi ? ` — ${person.label}` : "";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-small text-muted">Revenus{who} :</span>
        {([["employee", "Salarié"], ["selfEmployed", "Indépendant / dirigeant"], ["replacement", "Remplacement (chômage, maladie, pension)"], ["otherIncome", "Autres"]] as const).map(([k, l]) => {
          const on = person[k] != null;
          return <button key={k} aria-pressed={on} onClick={() => up((d) => { const pp = d.persons[i] as any; pp[k] = on ? null : k === "employee" ? emptyEmployee() : k === "selfEmployed" ? { netProfit: null, socialContrib: null, vapz: null, prepayments: null } : k === "replacement" ? { unemployment: null, sickness: null, pension: null, withholding: null } : { sideActivity: null, copyright: null, maintenanceReceived: null }; })}
            className={clsx("text-small px-3 py-1.5 rounded-full border", on ? "bg-ink text-surface border-ink" : "border-gray-300 text-muted hover:text-ink")}>{l}</button>;
        })}
      </div>
      {e && (
        <Block title={`Salaire${who}`}>
          <Grid>
            <Eur label={msg("tax.stepRevenus.remunerations_brutes_imposables")} value={e.grossTaxable} onChange={(v) => set((x) => { x.grossTaxable = v; })} tip={msg("tax.stepRevenus.salaire_pecule_de_vacances")} />
            <Num label={msg("tax.stepRevenus.nombre_de_mois_couverts")} value={e.monthsCovered} min={1} max={12} onChange={(v) => set((x) => { x.monthsCovered = v; })} tip={msg("tax.stepRevenus.si_vous_saisissez_un")} />
            <Eur label={msg("tax.stepRevenus.cotisations_onss_retenues")} value={e.socialContrib} onChange={(v) => set((x) => { x.socialContrib = v; })} tip={msg("tax.stepRevenus.vide_estimees_a_partir")} />
            <Eur label={msg("tax.stepRevenus.precompte_professionnel_retenu")} value={e.withholding} onChange={(v) => set((x) => { x.withholding = v; })} />
            <Eur label={msg("tax.stepRevenus.cotisation_speciale_de_securite")} value={e.csssWithheld} onChange={(v) => set((x) => { x.csssWithheld = v; })} />
            <Eur label={msg("tax.stepRevenus.dont_avantages_de_toute")} value={e.benefitsIncluded} onChange={(v) => set((x) => { x.benefitsIncluded = v; })} tip={msg("tax.stepRevenus.voiture_telephone_ordinateur_deja")} />
          </Grid>
          <details className="text-small"><summary className="cursor-pointer text-muted">{msg("tax.stepRevenus.detail_du_brut_bonus")}</summary>
            <div className="mt-3"><Grid>
              <Eur label={msg("tax.stepRevenus.dont_pecule_de_vacances")} value={e.holidayPay} onChange={(v) => set((x) => { x.holidayPay = v; })} />
              <Eur label={msg("tax.stepRevenus.dont_13e_mois")} value={e.thirteenth} onChange={(v) => set((x) => { x.thirteenth = v; })} />
              <Eur label={msg("tax.stepRevenus.dont_primes")} value={e.bonus} onChange={(v) => set((x) => { x.bonus = v; })} />
              <Eur label={msg("tax.stepRevenus.bonus_a_l_emploi")} value={e.workBonusA} onChange={(v) => set((x) => { x.workBonusA = v; })} tip={msg("tax.stepRevenus.reduction_de_cotisations_pour")} />
              <Eur label={msg("tax.stepRevenus.bonus_a_l_emploi_2")} value={e.workBonusB} onChange={(v) => set((x) => { x.workBonusB = v; })} />
              <Eur label={msg("tax.stepRevenus.frais_professionnels_reels")} value={e.actualCosts} onChange={(v) => set((x) => { x.actualCosts = v; })} tip={msg("tax.stepRevenus.si_vous_comptez_les")} />
              <Num label={msg("tax.stepRevenus.distance_domicile_travail_km")} value={e.commuteKmOneWay} min={0} onChange={(v) => set((x) => { x.commuteKmOneWay = v; })} />
              <Eur label={msg("tax.stepRevenus.arrieres_de_remuneration")} value={e.arrears} onChange={(v) => set((x) => { x.arrears = v; })} tip={msg("tax.stepRevenus.imposes_distinctement")} />
              <Eur label={msg("tax.stepRevenus.indemnite_de_depart")} value={e.severance} onChange={(v) => set((x) => { x.severance = v; })} tip={msg("tax.stepRevenus.imposee_distinctement")} />
            </Grid></div>
          </details>
          <details className="text-small"><summary className="cursor-pointer text-muted">{msg("tax.stepRevenus.elements_exoneres_controle_des")}</summary>
            <div className="mt-3"><Grid>
              <Num label={msg("tax.stepRevenus.cheques_repas_recus_nombre")} value={e.mealVoucherCount} min={0} onChange={(v) => set((x) => { x.mealVoucherCount = v; })} />
              <Eur label={msg("tax.stepRevenus.part_patronale_par_cheque")} value={e.mealVoucherEmployerPart} onChange={(v) => set((x) => { x.mealVoucherEmployerPart = v; })} />
              <Eur label={msg("tax.stepRevenus.indemnite_de_bureau_mensuelle")} value={e.teleworkMonthly} onChange={(v) => set((x) => { x.teleworkMonthly = v; })} />
              <Eur label={msg("tax.stepRevenus.indemnite_velo_annee")} value={e.bikeAllowance} onChange={(v) => set((x) => { x.bikeAllowance = v; })} />
              <Eur label={msg("tax.stepRevenus.intervention_deplacements_annee")} value={e.commuteAllowance} onChange={(v) => set((x) => { x.commuteAllowance = v; })} />
              <Eur label={msg("tax.stepRevenus.bonus_salarial_cct_90")} value={e.cao90Bonus} onChange={(v) => set((x) => { x.cao90Bonus = v; })} />
            </Grid></div>
            <Note>Écochèques, chèques-cadeaux, prime bénéficiaire, assurance groupe patronale : exonérés ou taxés à part par l'employeur ; ils n'entrent pas dans le calcul.</Note>
          </details>
          <details className="text-small"><summary className="cursor-pointer text-muted">{msg("tax.stepRevenus.aide_au_calcul_voiture")}</summary>
            <div className="mt-3 space-y-3">
              {!e.companyCar ? <Button size="sm" variant="secondary" onClick={() => set((x) => { x.companyCar = { catalogueValue: null, firstRegistration: null, co2: null, fuel: null, ownContribution: null, includedInGross: null }; })}>{msg("tax.stepRevenus.ajouter_une_voiture_de")}</Button> : (
                <>
                  <Grid>
                    <Eur label={msg("tax.stepRevenus.valeur_catalogue_options_tva")} value={e.companyCar.catalogueValue} onChange={(v) => set((x) => { x.companyCar!.catalogueValue = v; })} />
                    <Field label={msg("tax.stepRevenus.premiere_immatriculation")}>{(id) => <input id={id} type="date" className={`mt-1 ${inputClass}`} value={e.companyCar!.firstRegistration ?? ""} onChange={(ev) => set((x) => { x.companyCar!.firstRegistration = ev.target.value || null; })} />}</Field>
                    <Field label={msg("tax.stepRevenus.carburant")}>{(id) => (
                      <select id={id} className={`mt-1 ${inputClass}`} value={e.companyCar!.fuel ?? ""} onChange={(ev) => set((x) => { x.companyCar!.fuel = (ev.target.value || null) as any; })}>
                        <option value="">{msg("tax.currencyInput.non_renseigne")}</option><option value="petrol">{msg("tax.stepRevenus.essence_lpg_gaz_hybride")}</option><option value="diesel">{msg("tax.stepRevenus.diesel")}</option><option value="electric">{msg("tax.stepRevenus.100_electrique")}</option>
                      </select>
                    )}</Field>
                    {e.companyCar.fuel !== "electric" && <Num label={msg("tax.stepRevenus.co2_g_km_wltp")} value={e.companyCar.co2} min={0} onChange={(v) => set((x) => { x.companyCar!.co2 = v; })} />}
                    <Eur label={msg("tax.stepRevenus.contribution_personnelle_annuelle")} value={e.companyCar.ownContribution} onChange={(v) => set((x) => { x.companyCar!.ownContribution = v; })} />
                  </Grid>
                  {car && (car.ok
                    ? <p className="text-small">Avantage estimé : <strong className="tabular-nums"><Amount value={car.value} /></strong>{msg("tax.stepRevenus.par_an")}<span className="text-caption text-muted">(<Masked text={car.rule} />)</span>. <span className="text-caption text-muted">Vérifiez qu'il figure déjà dans votre brut (fiche de paie) ; sinon ajoutez-le aux rémunérations et aux « avantages de toute nature ».</span></p>
                    : <p className="text-small text-warning">{car.reason}</p>)}
                  <button className="text-caption text-muted hover:text-negative" onClick={() => set((x) => { x.companyCar = null; })}>{msg("tax.stepRevenus.retirer_la_voiture")}</button>
                </>
              )}
            </div>
          </details>
          {(t.app?.employerEquity?.recognized ?? 0) > 0 && i === 0 && <p className="text-caption text-info">Actions de l'employeur : <Amount value={t.app!.employerEquity!.recognized} digits={0} />{msg("tax.stepRevenus.d_avantage_reconnu_sur")}</p>}
        </Block>
      )}
      {person.selfEmployed && (
        <Block title={`Activité indépendante${who}`}>
          <Grid>
            <Eur label={msg("tax.stepRevenus.benefice_ou_remuneration_nette")} value={person.selfEmployed.netProfit} allowNegative onChange={(v) => up((d) => { d.persons[i].selfEmployed!.netProfit = v; })} tip={msg("tax.stepRevenus.fiche_281_20_pour")} />
            <Eur label={msg("tax.stepRevenus.cotisations_sociales_payees")} value={person.selfEmployed.socialContrib} onChange={(v) => up((d) => { d.persons[i].selfEmployed!.socialContrib = v; })} tip={msg("tax.stepRevenus.vide_estimees_a_partir_2")} />
            <Eur label={msg("tax.stepRevenus.pension_libre_complementaire_plci")} value={person.selfEmployed.vapz} onChange={(v) => up((d) => { d.persons[i].selfEmployed!.vapz = v; })} />
            <Eur label={msg("tax.stepRevenus.versements_anticipes_effectues")} value={person.selfEmployed.prepayments} onChange={(v) => up((d) => { d.persons[i].selfEmployed!.prepayments = v; })} />
          </Grid>
        </Block>
      )}
      {person.replacement && (
        <Block title={`Revenus de remplacement${who}`}>
          <Grid>
            <Eur label={msg("tax.stepRevenus.allocations_de_chomage")} value={person.replacement.unemployment} onChange={(v) => up((d) => { d.persons[i].replacement!.unemployment = v; })} />
            <Eur label={msg("tax.stepRevenus.indemnites_maladie_invalidite")} value={person.replacement.sickness} onChange={(v) => up((d) => { d.persons[i].replacement!.sickness = v; })} />
            <Eur label={msg("tax.stepRevenus.pensions")} value={person.replacement.pension} onChange={(v) => up((d) => { d.persons[i].replacement!.pension = v; })} />
            <Eur label={msg("tax.taxYearView.precompte_retenu")} value={person.replacement.withholding} onChange={(v) => up((d) => { d.persons[i].replacement!.withholding = v; })} />
          </Grid>
          <p className="text-caption text-warning">{msg("tax.stepRevenus.la_reduction_d_impot")}</p>
        </Block>
      )}
      {person.otherIncome && (
        <Block title={`Autres revenus${who}`}>
          <Grid>
            <Eur label={msg("tax.stepRevenus.activite_complementaire_economie_collaborative")} value={person.otherIncome.sideActivity} onChange={(v) => up((d) => { d.persons[i].otherIncome!.sideActivity = v; })} />
            <Eur label={msg("tax.stepRevenus.droits_d_auteur")} value={person.otherIncome.copyright} onChange={(v) => up((d) => { d.persons[i].otherIncome!.copyright = v; })} />
            <Eur label={msg("tax.stepRevenus.rentes_alimentaires_recues")} value={person.otherIncome.maintenanceReceived} onChange={(v) => up((d) => { d.persons[i].otherIncome!.maintenanceReceived = v; })} />
          </Grid>
        </Block>
      )}
    </div>
  );
}
