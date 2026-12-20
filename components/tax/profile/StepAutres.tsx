"use client";
import { Note } from "@/components/help/Help";
import { Eur, Text, Grid, Block, type StepProps } from "@/components/tax/profile/fields";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import Button from "@/components/ui/Button";
import { displayCategory } from "@/lib/budget/categoryNames";
import { msg } from "@/lib/i18n/tax";

export function Autres({ p, up, t, onDelete }: StepProps & { t: TaxSheet; onDelete: () => void }) {
  const cats = Object.keys(t.app?.expensesByCategory ?? {}).sort();
  return (
    <div className="space-y-5">
      <Block title={msg("tax.stepAutres.vehicules")} action={<Button size="sm" variant="ghost" onClick={() => up((d) => { d.vehicles.push({ label: "", annualTax: null, registrationTax: null }); })}>{msg("tax.stepAutres.ajouter")}</Button>}>
        {p.vehicles.length === 0 && <p className="text-small text-muted">{msg("tax.stepAutres.aucun_vehicule")}</p>}
        {p.vehicles.map((v, k) => (
          <div key={k}>
            {t.prefilled.has(`v${k}`) && <p className="text-caption text-info mb-1">{msg("tax.stepAutres.repris_de_dettes_credit")}</p>}
            <Grid>
              <Text label={msg("tax.stepAutres.vehicule")} value={v.label} onChange={(x) => up((d) => { d.vehicles[k].label = x ?? ""; })} />
              <Eur label={msg("tax.stepAutres.taxe_de_circulation_annuelle")} value={v.annualTax} onChange={(x) => up((d) => { d.vehicles[k].annualTax = x; })} tip={msg("tax.stepAutres.montant_de_l_avis")} />
              <Eur label={msg("tax.stepAutres.taxe_de_mise_en")} value={v.registrationTax} onChange={(x) => up((d) => { d.vehicles[k].registrationTax = x; })} />
            </Grid>
            <button className="text-caption text-muted hover:text-negative mt-1" onClick={() => up((d) => { d.vehicles.splice(k, 1); })}>{msg("tax.estateClient.retirer")}</button>
          </div>
        ))}
      </Block>
      <Block title={msg("tax.stepAutres.autres_taxes_commune_region")} action={<Button size="sm" variant="ghost" onClick={() => up((d) => { d.otherLevies.push({ label: "", amount: null }); })}>{msg("tax.stepAutres.ajouter")}</Button>}>
        {p.otherLevies.length === 0 && <Note>{msg("tax.stepAutres.par_exemple_taxe_sur")}</Note>}
        {p.otherLevies.map((o, k) => (
          <Grid key={k}>
            <Text label={msg("tax.stepAutres.taxe")} value={o.label} onChange={(x) => up((d) => { d.otherLevies[k].label = x ?? ""; })} />
            <Eur label={msg("tax.debtsClient.montant")} value={o.amount} onChange={(x) => up((d) => { d.otherLevies[k].amount = x; })} />
            <button className="text-caption text-muted hover:text-negative self-end pb-2 text-left" onClick={() => up((d) => { d.otherLevies.splice(k, 1); })}>{msg("tax.estateClient.retirer")}</button>
          </Grid>
        ))}
      </Block>
      <Block title={msg("tax.stepAutres.versements_anticipes_et_hypotheses")}>
        <Grid>
          <Eur label={msg("tax.stepAutres.versements_anticipes_menage")} value={p.prepayments} onChange={(v) => up((d) => { d.prepayments = v; })} />
        </Grid>
        <label className="flex items-start gap-2 text-small"><input type="checkbox" className="mt-1" checked={p.annualize} onChange={(e) => up((d) => { d.annualize = e.target.checked; })} /> <span>{msg("tax.stepAutres.projeter_sur_12_mois")}</span></label>
        <label className="flex items-start gap-2 text-small"><input type="checkbox" className="mt-1" checked={p.allowProvisional} onChange={(e) => up((d) => { d.allowProvisional = e.target.checked; })} /> <span>{msg("tax.stepAutres.si_un_parametre_de")}<strong>{msg("tax.stepAutres.comme_estimation_provisoire")}</strong>{msg("tax.stepAutres.toujours_signalee_provisoire")}</span></label>
      </Block>
      <Block title={msg("tax.stepAutres.taxes_indirectes_facultatif_indicatif")}>
        <label className="flex items-start gap-2 text-small"><input type="checkbox" className="mt-1" checked={p.indirect.enabled} onChange={(e) => up((d) => { d.indirect.enabled = e.target.checked; })} /> <span>{msg("tax.stepAutres.estimer_la_tva_comprise")}</span></label>
        {p.indirect.enabled && (
          <fieldset className="grid sm:grid-cols-2 lg:grid-cols-3 gap-1">
            <legend className="text-caption text-muted mb-1">{msg("tax.stepAutres.categories_du_budget_a")}</legend>
            {cats.length === 0 && <p className="text-small text-muted">{msg("tax.stepAutres.aucune_depense_saisie_dans")}</p>}
            {cats.map((c) => (
              <label key={c} className="flex items-center gap-2 text-small"><input type="checkbox" checked={p.indirect.categories.includes(c)} onChange={(e) => up((d) => { d.indirect.categories = e.target.checked ? [...d.indirect.categories, c] : d.indirect.categories.filter((x) => x !== c); })} />{displayCategory(c)}</label>
            ))}
          </fieldset>
        )}
      </Block>
      <div className="border-t border-line pt-4">
        <Note>{msg("tax.stepAutres.donnees_fiscales_chiffrees_visibles")}</Note>
        <Button size="sm" variant="ghost" className="text-negative" onClick={onDelete}>{msg("tax.stepAutres.supprimer_le_profil_fiscal")}</Button>
      </div>
    </div>
  );
}
