"use client";

import { Field, Num, Eur, Text, Grid, Block, type StepProps } from "@/components/tax/profile/fields";
import type { TaxSheet } from "@/components/tax/useTaxSheet";
import Button from "@/components/ui/Button";
import { inputClass } from "@/components/ui/Field";
import { msg } from "@/lib/i18n/tax";
import { REGIONS } from "@/lib/tax/profile";

export function Immobilier({ p, up, t }: StepProps & { t: TaxSheet }) {
  const loans = t.app?.loans ?? [];
  return (
    <div className="space-y-5">
      <Block title={msg("tax.stepImmobilier.biens_immobiliers")} action={<Button size="sm" variant="secondary" onClick={() => up((d) => { d.properties.push({ label: "", use: d.properties.some((x) => x.use === "own_home") ? "second_home" : "own_home", region: d.region, cadastralIncome: null, sharePct: 100, rentReceived: null, provincialOpc: null, municipalOpc: null, propertyTaxReal: null }); d.propertiesConfirmed = true; })}>{msg("tax.stepImmobilier.ajouter_un_bien")}</Button>}>
        {p.properties.length === 0 && (
          <label className="flex items-center gap-2 text-small"><input type="checkbox" checked={p.propertiesConfirmed === true} onChange={(e) => up((d) => { d.propertiesConfirmed = e.target.checked ? true : null; })} />{msg("tax.stepImmobilier.je_ne_possede_aucun")}</label>
        )}
        {p.properties.map((prop, k) => (
          <div key={k} className="border-t border-line pt-3 first:border-0 first:pt-0">
            <Grid>
              <Text label={msg("tax.debtsClient.nom")} value={prop.label} onChange={(v) => up((d) => { d.properties[k].label = v ?? ""; })} placeholder={msg("tax.stepImmobilier.maison_appartement")} />
              <Field label={msg("tax.stepImmobilier.usage")}>{(id) => (
                <select id={id} className={`mt-1 ${inputClass}`} value={prop.use} onChange={(e) => up((d) => { d.properties[k].use = e.target.value as any; })}>
                  <option value="own_home">{msg("tax.stepImmobilier.habitation_propre")}</option><option value="second_home">{msg("tax.stepImmobilier.seconde_residence_non_louee")}</option><option value="rented_private">{msg("tax.stepImmobilier.loue_a_un_particulier")}</option><option value="rented_professional">{msg("tax.stepImmobilier.loue_pour_un_usage")}</option>
                </select>
              )}</Field>
              <Field label={msg("tax.stepImmobilier.region_du_bien")}>{(id) => (
                <select id={id} className={`mt-1 ${inputClass}`} value={prop.region ?? ""} onChange={(e) => up((d) => { d.properties[k].region = (e.target.value || null) as any; })}>
                  <option value="">{msg("tax.currencyInput.non_renseigne")}</option>{Object.entries(REGIONS).map(([r, l]) => <option key={r} value={r}>{l}</option>)}
                </select>
              )}</Field>
              <Eur label={msg("tax.taxScenarios.revenu_cadastral_non_indexe")} value={prop.cadastralIncome} onChange={(v) => up((d) => { d.properties[k].cadastralIncome = v; })} tip={msg("tax.stepImmobilier.sur_votre_avertissement_extrait")} />
              <Num label={msg("tax.stepImmobilier.quote_part")} value={prop.sharePct} min={0} max={100} onChange={(v) => up((d) => { d.properties[k].sharePct = v; })} />
              {prop.use === "rented_professional" && <Eur label={msg("tax.stepImmobilier.loyer_annuel_percu")} value={prop.rentReceived} onChange={(v) => up((d) => { d.properties[k].rentReceived = v; })} />}
              <Eur label={msg("tax.stepImmobilier.precompte_immobilier_paye_montant")} value={prop.propertyTaxReal} onChange={(v) => up((d) => { d.properties[k].propertyTaxReal = v; })} tip={msg("tax.stepImmobilier.le_montant_reel_prime")} />
              {prop.propertyTaxReal == null && <Num label={msg("tax.stepImmobilier.additionnels_provinciaux_centimes")} value={prop.provincialOpc} min={0} onChange={(v) => up((d) => { d.properties[k].provincialOpc = v; })} tip={msg("tax.stepImmobilier.exemple_350_indiques_sur")} />}
              {prop.propertyTaxReal == null && <Num label={msg("tax.stepImmobilier.additionnels_communaux_centimes")} value={prop.municipalOpc} min={0} onChange={(v) => up((d) => { d.properties[k].municipalOpc = v; })} tip={msg("tax.stepImmobilier.exemple_1_300")} />}
            </Grid>
            <button className="text-caption text-muted hover:text-negative mt-2" onClick={() => up((d) => { d.properties.splice(k, 1); d.mortgages.forEach((m) => { if (m.propertyIndex === k) m.propertyIndex = null; else if (m.propertyIndex != null && m.propertyIndex > k) m.propertyIndex--; }); })}>{msg("tax.estateClient.retirer")}</button>
          </div>
        ))}
      </Block>
      <Block title={msg("tax.stepImmobilier.prets_hypothecaires")} action={<Button size="sm" variant="ghost" onClick={() => up((d) => { d.mortgages.push({ label: "", debtId: null, propertyIndex: null, contractYear: null, interestPaid: null, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null }); })}>{msg("tax.stepImmobilier.ajouter_un_pret")}</Button>}>
        {p.mortgages.length === 0 && <p className="text-small text-muted">{msg("tax.stepImmobilier.aucun_pret_les_prets")}</p>}
        {p.mortgages.map((m, k) => {
          const loan = m.debtId ? loans.find((l) => l.debtId === m.debtId) : null;
          return (
            <div key={k} className="border-t border-line pt-3 first:border-0 first:pt-0">
              {t.prefilled.has(`m${k}`) && <p className="text-caption text-info mb-2">{msg("tax.stepImmobilier.repris_de_dettes_a")}</p>}
              <Grid>
                <Text label={msg("tax.debtsClient.nom")} value={m.label} onChange={(v) => up((d) => { d.mortgages[k].label = v ?? ""; })} />
                <Field label={msg("tax.stepImmobilier.lien_avec_dettes")}>{(id) => (
                  <select id={id} className={`mt-1 ${inputClass}`} value={m.debtId ?? ""} onChange={(e) => up((d) => { d.mortgages[k].debtId = e.target.value || null; })}>
                    <option value="">{msg("tax.stepImmobilier.aucun")}</option>{loans.map((l) => <option key={l.debtId} value={l.debtId}>{l.label}</option>)}
                  </select>
                )}</Field>
                <Field label={msg("tax.stepImmobilier.bien_finance")}>{(id) => (
                  <select id={id} className={`mt-1 ${inputClass}`} value={m.propertyIndex ?? ""} onChange={(e) => up((d) => { d.mortgages[k].propertyIndex = e.target.value === "" ? null : Number(e.target.value); })}>
                    <option value="">{msg("tax.currencyInput.non_renseigne")}</option>{p.properties.map((pp, j) => <option key={j} value={j}>{pp.label || `Bien ${j + 1}`}</option>)}
                  </select>
                )}</Field>
                <Num label={msg("tax.stepImmobilier.annee_de_conclusion_du")} value={m.contractYear} min={1950} max={2100} onChange={(v) => up((d) => { d.mortgages[k].contractYear = v; })} tip={msg("tax.stepImmobilier.le_regime_fiscal_depend")} />
                <Eur label={msg("tax.stepImmobilier.interets_payes_sur_l")} value={m.interestPaid} onChange={(v) => up((d) => { d.mortgages[k].interestPaid = v; })} from={m.interestPaid == null && loan ? `Calculé depuis Dettes : ${Math.round(loan.interest)} € (échéancier théorique)` : undefined} />
                <Eur label={msg("tax.stepImmobilier.capital_rembourse_sur_l")} value={m.capitalPaid} onChange={(v) => up((d) => { d.mortgages[k].capitalPaid = v; })} from={m.capitalPaid == null && loan ? `Calculé depuis Dettes : ${Math.round(loan.capital)} €` : undefined} />
                <Eur label={msg("tax.stepImmobilier.prime_d_assurance_solde")} value={m.insurancePaid} onChange={(v) => up((d) => { d.mortgages[k].insurancePaid = v; })} />
                <Eur label={msg("tax.stepImmobilier.avantage_regional_declaration_precedente")} value={m.regionalBenefitClaimed} onChange={(v) => up((d) => { d.mortgages[k].regionalBenefitClaimed = v; })} tip={msg("tax.stepImmobilier.pour_un_pret_ancien")} />
              </Grid>
              <button className="text-caption text-muted hover:text-negative mt-2" onClick={() => up((d) => { d.mortgages.splice(k, 1); })}>{msg("tax.estateClient.retirer")}</button>
            </div>
          );
        })}
      </Block>
    </div>
  );
}
