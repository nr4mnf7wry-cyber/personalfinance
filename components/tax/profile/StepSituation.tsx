"use client";
import { Note } from "@/components/help/Help";
import { Field, Num, Eur, YesNo, Text, Grid, Block, type StepProps } from "@/components/tax/profile/fields";
import Button from "@/components/ui/Button";
import { inputClass } from "@/components/ui/Field";
import { msg } from "@/lib/i18n/tax";
import { REGIONS, MARITAL, emptyPerson } from "@/lib/tax/profile";

export function Situation({ p, up }: StepProps) {
  return (
    <div className="space-y-5">
      <Block title={msg("tax.stepSituation.residence")}>
        <Grid>
          <Field label={msg("tax.stepSituation.region")} tip={msg("tax.stepSituation.region_de_votre_domicile")}>{(id) => (
            <select id={id} className={`mt-1 ${inputClass}`} value={p.region ?? ""} onChange={(e) => up((d) => { d.region = (e.target.value || null) as any; })}>
              <option value="">{msg("tax.currencyInput.non_renseigne")}</option>{Object.entries(REGIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          )}</Field>
          <Text label={msg("tax.stepSituation.commune")} value={p.municipality} onChange={(v) => up((d) => { d.municipality = v; })} />
          <Num label={msg("tax.stepSituation.taux_additionnel_communal")} value={p.municipalRate} step={0.1} min={0} max={20} onChange={(v) => up((d) => { d.municipalRate = v; })} tip={msg("tax.stepSituation.pourcentage_applique_a_l")} />
          <YesNo label={msg("tax.stepSituation.resident_fiscal_belge")} value={p.taxResidentBE} onChange={(v) => up((d) => { d.taxResidentBE = v; })} />
        </Grid>
        {p.taxResidentBE === false && <p className="text-small text-warning">{msg("tax.stepSituation.non_residents_regles_differentes")}</p>}
      </Block>
      <Block title={msg("tax.stepSituation.etat_civil")}>
        <Grid>
          <Field label={msg("tax.stepSituation.situation_au_1er_janvier")}>{(id) => (
            <select id={id} className={`mt-1 ${inputClass}`} value={p.marital ?? ""} onChange={(e) => up((d) => { d.marital = (e.target.value || null) as any; if (d.marital === "married" || d.marital === "legal_cohab") { if (d.persons.length < 2) d.persons.push(emptyPerson("Partenaire")); } })}>
              <option value="">{msg("tax.currencyInput.non_renseigne")}</option>{Object.entries(MARITAL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          )}</Field>
          {(p.marital === "married" || p.marital === "legal_cohab") && <YesNo label={msg("tax.stepSituation.mariage_ou_cohabitation_legale")} value={p.statusChangedThisYear} onChange={(v) => up((d) => { d.statusChangedThisYear = v; })} tip={msg("tax.stepSituation.l_annee_du_mariage")} />}
          {(p.marital === "divorced" || p.marital === "widowed" || p.marital === "single" || p.marital === "de_facto") && <YesNo label={msg("tax.stepSituation.separation_ou_changement_cette")} value={p.statusChangedThisYear} onChange={(v) => up((d) => { d.statusChangedThisYear = v; })} />}
          {p.marital !== "married" && p.marital !== "legal_cohab" && <YesNo label={msg("tax.stepSituation.parent_isole_avec_enfant")} value={p.singleParent} onChange={(v) => up((d) => { d.singleParent = v; })} tip={msg("tax.stepSituation.supplement_de_quotite_exemptee")} />}
        </Grid>
        {p.marital === "de_facto" && <Note>{msg("tax.stepSituation.cohabitants_de_fait_chacun")}</Note>}
      </Block>
      {p.persons.map((person, i) => (
        <Block key={i} title={i === 0 ? "Vous" : "Partenaire"} action={i === 1 ? <button className="text-small text-muted hover:text-negative" onClick={() => up((d) => { d.persons.splice(1, 1); })}>{msg("tax.estateClient.retirer")}</button> : undefined}>
          <Grid>
            <Text label={msg("tax.stepSituation.prenom_ou_libelle")} value={person.label} onChange={(v) => up((d) => { d.persons[i].label = v ?? (i ? "Partenaire" : "Moi"); })} />
            <Num label={msg("tax.stepSituation.annee_de_naissance")} value={person.birthYear} min={1900} max={2100} onChange={(v) => up((d) => { d.persons[i].birthYear = v; })} />
            <YesNo label={msg("tax.stepSituation.handicap_reconnu_66_ou")} value={person.disabled} onChange={(v) => up((d) => { d.persons[i].disabled = v; })} />
          </Grid>
        </Block>
      ))}
      {p.persons.length < 2 && <Button variant="secondary" onClick={() => up((d) => { d.persons.push(emptyPerson("Partenaire")); })}>+ Ajouter un(e) partenaire</Button>}
      <Block title={msg("tax.stepSituation.personnes_a_charge")} action={
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => up((d) => { d.dependants.push({ kind: "child", label: "", birthYear: null, disabled: false, coParenting: false, netResources: null, childcareDays: null, childcarePaid: null }); })}>{msg("tax.stepSituation.enfant")}</Button>
          <Button size="sm" variant="ghost" onClick={() => up((d) => { d.dependants.push({ kind: "other", label: "", birthYear: null, disabled: false, coParenting: false, netResources: null, childcareDays: null, childcarePaid: null }); })}>{msg("tax.stepSituation.autre_personne")}</Button>
        </div>}>
        {p.dependants.length === 0 && <p className="text-small text-muted">{msg("tax.stepSituation.aucune_personne_a_charge")}</p>}
        {p.dependants.map((dep, k) => (
          <div key={k} className="border-t border-line pt-3 first:border-0 first:pt-0">
            <Grid>
              <Field label={msg("tax.debtsClient.type")}>{(id) => (
                <select id={id} className={`mt-1 ${inputClass}`} value={dep.kind} onChange={(e) => up((d) => { d.dependants[k].kind = e.target.value as any; })}>
                  <option value="child">{msg("tax.stepSituation.enfant_2")}</option><option value="parent66">{msg("tax.stepSituation.parent_grand_parent_frere")}</option><option value="other">{msg("tax.stepSituation.autre_personne_2")}</option>
                </select>
              )}</Field>
              <Text label={msg("tax.stepSituation.prenom")} value={dep.label} onChange={(v) => up((d) => { d.dependants[k].label = v ?? ""; })} />
              <Num label={msg("tax.stepSituation.annee_de_naissance")} value={dep.birthYear} min={1900} max={2100} onChange={(v) => up((d) => { d.dependants[k].birthYear = v; })} />
              <YesNo label={msg("tax.stepSituation.handicap_compte_double")} value={dep.disabled} onChange={(v) => up((d) => { d.dependants[k].disabled = v; })} />
              {dep.kind === "child" && <YesNo label={msg("tax.stepSituation.coparentage_hebergement_egalitaire")} value={dep.coParenting} onChange={(v) => up((d) => { d.dependants[k].coParenting = v; })} tip={msg("tax.stepSituation.les_supplements_sont_alors")} />}
              <Eur label={msg("tax.stepSituation.ressources_nettes_de_la")} value={dep.netResources} onChange={(v) => up((d) => { d.dependants[k].netResources = v; })} tip={msg("tax.stepSituation.au_dela_d_un")} />
            </Grid>
            <button className="text-caption text-muted hover:text-negative mt-2" onClick={() => up((d) => { d.dependants.splice(k, 1); })}>{msg("tax.estateClient.retirer")}</button>
          </div>
        ))}
      </Block>
    </div>
  );
}
