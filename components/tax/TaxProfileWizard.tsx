"use client";

// Profil fiscal — assistant pas à pas, enregistrement automatique (chiffré).
// Un champ vide = « non renseigné » (jamais 0). Les valeurs reprises d'autres modules sont signalées.
import Masked from "@/components/ui/Masked";
import { useId, useMemo } from "react";
import Link from "next/link";
import clsx from "clsx";
import Button from "@/components/ui/Button";
import CurrencyInput from "@/components/ui/CurrencyInput";
import InfoTip from "@/components/ui/InfoTip";
import { Money } from "@/components/BlurToggle";
import { useConfirm } from "@/components/ui/Dialog";
import { REGIONS, MARITAL, STEPS, completeness, emptyEmployee, emptyPerson, type TaxProfile, type Person, type WizardStep } from "@/lib/taxProfile";
import { companyCarBenefit } from "@/lib/taxBenefits";
import { displayCategory } from "@/lib/categoryNames";
import type { TaxSheet } from "./useTaxSheet";

const input = "mt-1 w-full text-sm border border-gray-300 rounded-lg px-2.5 py-2 bg-surface text-ink";

function Field({ label, tip, children, from }: { label: string; tip?: string; children: (id: string) => React.ReactNode; from?: string }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1"><label htmlFor={id} className="text-small text-muted">{label}</label>{tip && <InfoTip text={tip} />}</div>
      {children(id)}
      {from && <p className="text-caption text-info mt-0.5"><Masked text={from} /></p>}
    </div>
  );
}
function Num({ label, value, onChange, tip, min, max, step = 1 }: { label: string; value: number | null; onChange: (v: number | null) => void; tip?: string; min?: number; max?: number; step?: number }) {
  return <Field label={label} tip={tip}>{(id) => <input id={id} type="number" inputMode="decimal" min={min} max={max} step={step} className={input} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />}</Field>;
}
function Eur({ label, value, onChange, tip, from, allowNegative }: { label: string; value: number | null; onChange: (v: number | null) => void; tip?: string; from?: string; allowNegative?: boolean }) {
  return (
    <div className="min-w-0">
      <CurrencyInput label={label} value={value} onChange={onChange} allowNegative={allowNegative} hint={from} />
      {tip && <p className="text-caption text-muted mt-0.5"><Masked text={tip} /></p>}
    </div>
  );
}
function YesNo({ label, value, onChange, tip }: { label: string; value: boolean | null; onChange: (v: boolean | null) => void; tip?: string }) {
  return (
    <Field label={label} tip={tip}>{(id) => (
      <select id={id} className={input} value={value == null ? "" : value ? "1" : "0"} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value === "1")}>
        <option value="">Non renseigné</option><option value="1">Oui</option><option value="0">Non</option>
      </select>
    )}</Field>
  );
}
function Text({ label, value, onChange, placeholder }: { label: string; value: string | null; onChange: (v: string | null) => void; placeholder?: string }) {
  return <Field label={label}>{(id) => <input id={id} className={input} value={value ?? ""} maxLength={60} placeholder={placeholder} onChange={(e) => onChange(e.target.value === "" ? null : e.target.value)} />}</Field>;
}
const Grid = ({ children }: { children: React.ReactNode }) => <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">{children}</div>;
const Block = ({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) => (
  <section className="card p-5 space-y-4"><div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-small font-semibold text-ink">{title}</h3>{action}</div>{children}</section>
);

export default function TaxProfileWizard({ t, year, step: stepParam, onStep }: { t: TaxSheet; year: number; step: string | null; onStep: (s: string) => void }) {
  const p = t.profile!;
  const confirm = useConfirm();
  const step = (STEPS.find((s) => s.key === stepParam)?.key ?? "situation") as WizardStep;
  const comp = useMemo(() => completeness(p), [p]);
  const up = (fn: (d: TaxProfile) => void) => { const d: TaxProfile = JSON.parse(JSON.stringify(p)); fn(d); t.setProfile(d); };
  const idx = STEPS.findIndex((s) => s.key === step);
  const missingIn = (s: WizardStep) => comp.missing.filter((m) => m.step === s).length;

  async function deleteProfile() {
    if (!(await confirm({ title: `Supprimer le profil fiscal ${year} ?`, message: "Le profil et l'historique des calculs de cette année seront effacés définitivement.", confirmLabel: "Supprimer", danger: true }))) return;
    await fetch(`/api/tax/profile?annee=${year}`, { method: "DELETE" });
    window.location.reload();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-small text-muted">Profil complet à <strong className="text-ink">{comp.pct} %</strong>. Enregistrement automatique {t.save.state === "saving" ? "en cours…" : t.save.state === "saved" && t.save.at ? `à ${t.save.at.toLocaleTimeString("fr-BE", { hour: "2-digit", minute: "2-digit" })}` : t.save.state === "error" ? <span className="text-negative">impossible : {t.save.error}</span> : t.save.state === "nokey" ? <span className="text-warning">désactivé (chiffrement non configuré)</span> : "dès la première modification"}.</p>
      </div>
      <nav aria-label="Étapes du profil fiscal" className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto">
        <ol className="flex gap-1 min-w-max">
          {STEPS.map((s, i) => (
            <li key={s.key}>
              <button onClick={() => onStep(s.key)} aria-current={s.key === step ? "step" : undefined}
                className={clsx("flex items-center gap-1.5 text-small px-3 py-1.5 rounded-md border", s.key === step ? "border-ink bg-ink text-white" : "border-line text-muted hover:text-ink bg-surface")}>
                <span aria-hidden className={clsx("w-5 h-5 rounded-full text-caption grid place-items-center", s.key === step ? "bg-white text-ink" : missingIn(s.key) ? "bg-warning-soft text-warning" : "bg-positive-soft text-positive")}>{missingIn(s.key) ? i + 1 : "✓"}</span>
                {s.label}{missingIn(s.key) > 0 && <span className="sr-only"> ({missingIn(s.key)} information(s) manquante(s))</span>}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {step === "situation" && <Situation p={p} up={up} />}
      {step === "revenus" && <Revenus p={p} up={up} t={t} year={year} />}
      {step === "immobilier" && <Immobilier p={p} up={up} t={t} />}
      {step === "placements" && <Placements p={p} up={up} t={t} />}
      {step === "deductions" && <Deductions p={p} up={up} t={t} />}
      {step === "autres" && <Autres p={p} up={up} t={t} onDelete={deleteProfile} />}

      <div className="flex justify-between gap-2">
        <Button variant="ghost" disabled={idx === 0} onClick={() => onStep(STEPS[idx - 1].key)}>← Étape précédente</Button>
        {idx < STEPS.length - 1 ? <Button variant="primary" onClick={() => onStep(STEPS[idx + 1].key)}>Étape suivante →</Button>
          : <Link href={`/projeter/fiscalite?annee=${year}`} className="inline-flex items-center rounded-lg bg-ink text-white text-sm font-medium px-4 py-2">Voir la synthèse →</Link>}
      </div>
    </div>
  );
}

type StepProps = { p: TaxProfile; up: (fn: (d: TaxProfile) => void) => void };

function Situation({ p, up }: StepProps) {
  return (
    <div className="space-y-5">
      <Block title="Résidence">
        <Grid>
          <Field label="Région" tip="Région de votre domicile au 1er janvier de l'exercice d'imposition : elle détermine les réductions régionales et le précompte immobilier.">{(id) => (
            <select id={id} className={input} value={p.region ?? ""} onChange={(e) => up((d) => { d.region = (e.target.value || null) as any; })}>
              <option value="">Non renseigné</option>{Object.entries(REGIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          )}</Field>
          <Text label="Commune" value={p.municipality} onChange={(v) => up((d) => { d.municipality = v; })} />
          <Num label="Taux additionnel communal (%)" value={p.municipalRate} step={0.1} min={0} max={20} onChange={(v) => up((d) => { d.municipalRate = v; })} tip="Pourcentage appliqué à l'impôt par votre commune (souvent entre 0 et 9 %). Il figure sur votre avertissement-extrait de rôle ou sur le site de la commune." />
          <YesNo label="Résident fiscal belge" value={p.taxResidentBE} onChange={(v) => up((d) => { d.taxResidentBE = v; })} />
        </Grid>
        {p.taxResidentBE === false && <p className="text-small text-warning">Non-résidents : règles différentes, non couvertes par cette estimation.</p>}
      </Block>
      <Block title="État civil">
        <Grid>
          <Field label="Situation au 1er janvier de l'exercice">{(id) => (
            <select id={id} className={input} value={p.marital ?? ""} onChange={(e) => up((d) => { d.marital = (e.target.value || null) as any; if (d.marital === "married" || d.marital === "legal_cohab") { if (d.persons.length < 2) d.persons.push(emptyPerson("Partenaire")); } })}>
              <option value="">Non renseigné</option>{Object.entries(MARITAL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          )}</Field>
          {(p.marital === "married" || p.marital === "legal_cohab") && <YesNo label="Mariage ou cohabitation légale conclu(e) cette année ?" value={p.statusChangedThisYear} onChange={(v) => up((d) => { d.statusChangedThisYear = v; })} tip="L'année du mariage (ou de la déclaration de cohabitation légale), chacun est imposé séparément ; l'imposition commune commence l'année suivante." />}
          {(p.marital === "divorced" || p.marital === "widowed" || p.marital === "single" || p.marital === "de_facto") && <YesNo label="Séparation ou changement cette année ?" value={p.statusChangedThisYear} onChange={(v) => up((d) => { d.statusChangedThisYear = v; })} />}
          {p.marital !== "married" && p.marital !== "legal_cohab" && <YesNo label="Parent isolé avec enfant(s) à charge" value={p.singleParent} onChange={(v) => up((d) => { d.singleParent = v; })} tip="Supplément de quotité exemptée si vous vivez seul(e) avec vos enfants à charge (pas en cohabitation de fait)." />}
        </Grid>
        {p.marital === "de_facto" && <p className="text-caption text-muted">Cohabitants de fait : chacun est imposé séparément. Ajoutez votre partenaire uniquement si vous voulez comparer des scénarios.</p>}
      </Block>
      {p.persons.map((person, i) => (
        <Block key={i} title={i === 0 ? "Vous" : "Partenaire"} action={i === 1 ? <button className="text-small text-muted hover:text-negative" onClick={() => up((d) => { d.persons.splice(1, 1); })}>Retirer</button> : undefined}>
          <Grid>
            <Text label="Prénom ou libellé" value={person.label} onChange={(v) => up((d) => { d.persons[i].label = v ?? (i ? "Partenaire" : "Moi"); })} />
            <Num label="Année de naissance" value={person.birthYear} min={1900} max={2100} onChange={(v) => up((d) => { d.persons[i].birthYear = v; })} />
            <YesNo label="Handicap reconnu (66 % ou plus)" value={person.disabled} onChange={(v) => up((d) => { d.persons[i].disabled = v; })} />
          </Grid>
        </Block>
      ))}
      {p.persons.length < 2 && <Button variant="secondary" onClick={() => up((d) => { d.persons.push(emptyPerson("Partenaire")); })}>+ Ajouter un(e) partenaire</Button>}
      <Block title="Personnes à charge" action={
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => up((d) => { d.dependants.push({ kind: "child", label: "", birthYear: null, disabled: false, coParenting: false, netResources: null, childcareDays: null, childcarePaid: null }); })}>+ Enfant</Button>
          <Button size="sm" variant="ghost" onClick={() => up((d) => { d.dependants.push({ kind: "other", label: "", birthYear: null, disabled: false, coParenting: false, netResources: null, childcareDays: null, childcarePaid: null }); })}>+ Autre personne</Button>
        </div>}>
        {p.dependants.length === 0 && <p className="text-small text-muted">Aucune personne à charge.</p>}
        {p.dependants.map((dep, k) => (
          <div key={k} className="border-t border-line pt-3 first:border-0 first:pt-0">
            <Grid>
              <Field label="Type">{(id) => (
                <select id={id} className={input} value={dep.kind} onChange={(e) => up((d) => { d.dependants[k].kind = e.target.value as any; })}>
                  <option value="child">Enfant</option><option value="parent66">Parent, grand-parent, frère ou sœur de 66 ans ou plus</option><option value="other">Autre personne</option>
                </select>
              )}</Field>
              <Text label="Prénom" value={dep.label} onChange={(v) => up((d) => { d.dependants[k].label = v ?? ""; })} />
              <Num label="Année de naissance" value={dep.birthYear} min={1900} max={2100} onChange={(v) => up((d) => { d.dependants[k].birthYear = v; })} />
              <YesNo label="Handicap (compte double)" value={dep.disabled} onChange={(v) => up((d) => { d.dependants[k].disabled = v; })} />
              {dep.kind === "child" && <YesNo label="Coparentage (hébergement égalitaire)" value={dep.coParenting} onChange={(v) => up((d) => { d.dependants[k].coParenting = v; })} tip="Les suppléments sont alors partagés entre les deux parents." />}
              <Eur label="Ressources nettes de la personne" value={dep.netResources} onChange={(v) => up((d) => { d.dependants[k].netResources = v; })} tip="Au-delà d'un plafond, la personne n'est plus fiscalement à charge." />
            </Grid>
            <button className="text-caption text-muted hover:text-negative mt-2" onClick={() => up((d) => { d.dependants.splice(k, 1); })}>Retirer</button>
          </div>
        ))}
      </Block>
    </div>
  );
}

function Revenus({ p, up, t, year }: StepProps & { t: TaxSheet; year: number }) {
  return (
    <div className="space-y-5">
      <p className="text-caption text-muted">Reprenez les montants de votre <strong>fiche 281.10</strong> (ou le cumul de vos fiches de paie). Lecture automatique de PDF non proposée : les formats varient selon le secrétariat social et une lecture erronée fausserait tout le calcul ; chaque champ se saisit et se vérifie à la main.{t.budgetIncome.total > 0 && <> Repère : <Money value={t.budgetIncome.total} digits={0} /> de revenus <strong>nets</strong> dans le Budget ({t.budgetIncome.months} mois).</>}</p>
      {p.persons.map((person, i) => <PersonIncome key={i} person={person} i={i} up={up} t={t} year={year} multi={p.persons.length > 1} />)}
    </div>
  );
}

function PersonIncome({ person, i, up, t, year, multi }: { person: Person; i: number; up: StepProps["up"]; t: TaxSheet; year: number; multi: boolean }) {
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
            className={clsx("text-small px-3 py-1.5 rounded-full border", on ? "bg-ink text-white border-ink" : "border-gray-300 text-muted hover:text-ink")}>{l}</button>;
        })}
      </div>
      {e && (
        <Block title={`Salaire${who}`}>
          <Grid>
            <Eur label="Rémunérations brutes imposables" value={e.grossTaxable} onChange={(v) => set((x) => { x.grossTaxable = v; })} tip="Salaire, pécule de vacances, 13e mois, primes et avantages de toute nature." />
            <Num label="Nombre de mois couverts" value={e.monthsCovered} min={1} max={12} onChange={(v) => set((x) => { x.monthsCovered = v; })} tip="Si vous saisissez un cumul partiel (ex. 11 fiches de paie), l'estimation projette l'année : montant × 12 / mois. Laissez 12 pour une année complète." />
            <Eur label="Cotisations ONSS retenues" value={e.socialContrib} onChange={(v) => set((x) => { x.socialContrib = v; })} tip="Vide : estimées à partir du taux légal (indiqué « Estimé »)." />
            <Eur label="Précompte professionnel retenu" value={e.withholding} onChange={(v) => set((x) => { x.withholding = v; })} />
            <Eur label="Cotisation spéciale de sécurité sociale retenue" value={e.csssWithheld} onChange={(v) => set((x) => { x.csssWithheld = v; })} />
            <Eur label="dont avantages de toute nature" value={e.benefitsIncluded} onChange={(v) => set((x) => { x.benefitsIncluded = v; })} tip="Voiture, téléphone, ordinateur… déjà compris dans le brut (pas de cotisations ONSS sur ces montants)." />
          </Grid>
          <details className="text-small"><summary className="cursor-pointer text-muted">Détail du brut, bonus à l'emploi, frais réels</summary>
            <div className="mt-3"><Grid>
              <Eur label="dont pécule de vacances" value={e.holidayPay} onChange={(v) => set((x) => { x.holidayPay = v; })} />
              <Eur label="dont 13e mois" value={e.thirteenth} onChange={(v) => set((x) => { x.thirteenth = v; })} />
              <Eur label="dont primes" value={e.bonus} onChange={(v) => set((x) => { x.bonus = v; })} />
              <Eur label="Bonus à l'emploi social — volet A" value={e.workBonusA} onChange={(v) => set((x) => { x.workBonusA = v; })} tip="Réduction de cotisations pour bas salaires, indiquée sur la fiche 281.10. Donne droit au bonus à l'emploi fiscal." />
              <Eur label="Bonus à l'emploi social — volet B" value={e.workBonusB} onChange={(v) => set((x) => { x.workBonusB = v; })} />
              <Eur label="Frais professionnels réels" value={e.actualCosts} onChange={(v) => set((x) => { x.actualCosts = v; })} tip="Si vous comptez les prouver. Le calcul retient le plus avantageux entre forfait et frais réels." />
              <Num label="Distance domicile-travail (km, aller)" value={e.commuteKmOneWay} min={0} onChange={(v) => set((x) => { x.commuteKmOneWay = v; })} />
              <Eur label="Arriérés de rémunération" value={e.arrears} onChange={(v) => set((x) => { x.arrears = v; })} tip="Imposés distinctement." />
              <Eur label="Indemnité de départ" value={e.severance} onChange={(v) => set((x) => { x.severance = v; })} tip="Imposée distinctement." />
            </Grid></div>
          </details>
          <details className="text-small"><summary className="cursor-pointer text-muted">Éléments exonérés (contrôle des plafonds)</summary>
            <div className="mt-3"><Grid>
              <Num label="Chèques-repas reçus (nombre)" value={e.mealVoucherCount} min={0} onChange={(v) => set((x) => { x.mealVoucherCount = v; })} />
              <Eur label="Part patronale par chèque-repas" value={e.mealVoucherEmployerPart} onChange={(v) => set((x) => { x.mealVoucherEmployerPart = v; })} />
              <Eur label="Indemnité de bureau mensuelle" value={e.teleworkMonthly} onChange={(v) => set((x) => { x.teleworkMonthly = v; })} />
              <Eur label="Indemnité vélo (année)" value={e.bikeAllowance} onChange={(v) => set((x) => { x.bikeAllowance = v; })} />
              <Eur label="Intervention déplacements (année)" value={e.commuteAllowance} onChange={(v) => set((x) => { x.commuteAllowance = v; })} />
              <Eur label="Bonus salarial CCT 90" value={e.cao90Bonus} onChange={(v) => set((x) => { x.cao90Bonus = v; })} />
            </Grid></div>
            <p className="text-caption text-muted mt-2">Écochèques, chèques-cadeaux, prime bénéficiaire, assurance groupe patronale : exonérés ou taxés à part par l'employeur ; ils n'entrent pas dans le calcul.</p>
          </details>
          <details className="text-small"><summary className="cursor-pointer text-muted">Aide au calcul : voiture de société</summary>
            <div className="mt-3 space-y-3">
              {!e.companyCar ? <Button size="sm" variant="secondary" onClick={() => set((x) => { x.companyCar = { catalogueValue: null, firstRegistration: null, co2: null, fuel: null, ownContribution: null, includedInGross: null }; })}>Ajouter une voiture de société</Button> : (
                <>
                  <Grid>
                    <Eur label="Valeur catalogue (options, TVA)" value={e.companyCar.catalogueValue} onChange={(v) => set((x) => { x.companyCar!.catalogueValue = v; })} />
                    <Field label="Première immatriculation">{(id) => <input id={id} type="date" className={input} value={e.companyCar!.firstRegistration ?? ""} onChange={(ev) => set((x) => { x.companyCar!.firstRegistration = ev.target.value || null; })} />}</Field>
                    <Field label="Carburant">{(id) => (
                      <select id={id} className={input} value={e.companyCar!.fuel ?? ""} onChange={(ev) => set((x) => { x.companyCar!.fuel = (ev.target.value || null) as any; })}>
                        <option value="">Non renseigné</option><option value="petrol">Essence, LPG, gaz, hybride essence</option><option value="diesel">Diesel</option><option value="electric">100 % électrique</option>
                      </select>
                    )}</Field>
                    {e.companyCar.fuel !== "electric" && <Num label="CO2 (g/km, WLTP)" value={e.companyCar.co2} min={0} onChange={(v) => set((x) => { x.companyCar!.co2 = v; })} />}
                    <Eur label="Contribution personnelle annuelle" value={e.companyCar.ownContribution} onChange={(v) => set((x) => { x.companyCar!.ownContribution = v; })} />
                  </Grid>
                  {car && (car.ok
                    ? <p className="text-small">Avantage estimé : <strong className="tabular-nums"><Money value={car.value} /></strong> par an <span className="text-caption text-muted">(<Masked text={car.rule} />)</span>. <span className="text-caption text-muted">Vérifiez qu'il figure déjà dans votre brut (fiche de paie) ; sinon ajoutez-le aux rémunérations et aux « avantages de toute nature ».</span></p>
                    : <p className="text-small text-warning">{car.reason}</p>)}
                  <button className="text-caption text-muted hover:text-negative" onClick={() => set((x) => { x.companyCar = null; })}>Retirer la voiture</button>
                </>
              )}
            </div>
          </details>
          {(t.app?.employerEquity?.recognized ?? 0) > 0 && i === 0 && <p className="text-caption text-info">Actions de l'employeur : <Money value={t.app!.employerEquity!.recognized} digits={0} /> d'avantage reconnu sur vos fiches de paie (repris des Placements). Il est normalement déjà compris dans votre brut : ne l'ajoutez pas une seconde fois.</p>}
        </Block>
      )}
      {person.selfEmployed && (
        <Block title={`Activité indépendante${who}`}>
          <Grid>
            <Eur label="Bénéfice ou rémunération nette (avant cotisations)" value={person.selfEmployed.netProfit} allowNegative onChange={(v) => up((d) => { d.persons[i].selfEmployed!.netProfit = v; })} tip="Fiche 281.20 pour les dirigeants, résultat comptable pour les indépendants." />
            <Eur label="Cotisations sociales payées" value={person.selfEmployed.socialContrib} onChange={(v) => up((d) => { d.persons[i].selfEmployed!.socialContrib = v; })} tip="Vide : estimées à partir des tranches de cotisation (approximation)." />
            <Eur label="Pension libre complémentaire (PLCI)" value={person.selfEmployed.vapz} onChange={(v) => up((d) => { d.persons[i].selfEmployed!.vapz = v; })} />
            <Eur label="Versements anticipés effectués" value={person.selfEmployed.prepayments} onChange={(v) => up((d) => { d.persons[i].selfEmployed!.prepayments = v; })} />
          </Grid>
        </Block>
      )}
      {person.replacement && (
        <Block title={`Revenus de remplacement${who}`}>
          <Grid>
            <Eur label="Allocations de chômage" value={person.replacement.unemployment} onChange={(v) => up((d) => { d.persons[i].replacement!.unemployment = v; })} />
            <Eur label="Indemnités maladie-invalidité" value={person.replacement.sickness} onChange={(v) => up((d) => { d.persons[i].replacement!.sickness = v; })} />
            <Eur label="Pensions" value={person.replacement.pension} onChange={(v) => up((d) => { d.persons[i].replacement!.pension = v; })} />
            <Eur label="Précompte retenu" value={person.replacement.withholding} onChange={(v) => up((d) => { d.persons[i].replacement!.withholding = v; })} />
          </Grid>
          <p className="text-caption text-warning">La réduction d'impôt pour revenus de remplacement n'est pas estimée (paramètres non confirmés) : l'impôt affiché est trop élevé.</p>
        </Block>
      )}
      {person.otherIncome && (
        <Block title={`Autres revenus${who}`}>
          <Grid>
            <Eur label="Activité complémentaire / économie collaborative" value={person.otherIncome.sideActivity} onChange={(v) => up((d) => { d.persons[i].otherIncome!.sideActivity = v; })} />
            <Eur label="Droits d'auteur" value={person.otherIncome.copyright} onChange={(v) => up((d) => { d.persons[i].otherIncome!.copyright = v; })} />
            <Eur label="Rentes alimentaires reçues" value={person.otherIncome.maintenanceReceived} onChange={(v) => up((d) => { d.persons[i].otherIncome!.maintenanceReceived = v; })} />
          </Grid>
        </Block>
      )}
    </div>
  );
}

function Immobilier({ p, up, t }: StepProps & { t: TaxSheet }) {
  const loans = t.app?.loans ?? [];
  return (
    <div className="space-y-5">
      <Block title="Biens immobiliers" action={<Button size="sm" variant="secondary" onClick={() => up((d) => { d.properties.push({ label: "", use: d.properties.some((x) => x.use === "own_home") ? "second_home" : "own_home", region: d.region, cadastralIncome: null, sharePct: 100, rentReceived: null, provincialOpc: null, municipalOpc: null, propertyTaxReal: null }); d.propertiesConfirmed = true; })}>+ Ajouter un bien</Button>}>
        {p.properties.length === 0 && (
          <label className="flex items-center gap-2 text-small"><input type="checkbox" checked={p.propertiesConfirmed === true} onChange={(e) => up((d) => { d.propertiesConfirmed = e.target.checked ? true : null; })} /> Je ne possède aucun bien immobilier</label>
        )}
        {p.properties.map((prop, k) => (
          <div key={k} className="border-t border-line pt-3 first:border-0 first:pt-0">
            <Grid>
              <Text label="Nom" value={prop.label} onChange={(v) => up((d) => { d.properties[k].label = v ?? ""; })} placeholder="Maison, appartement…" />
              <Field label="Usage">{(id) => (
                <select id={id} className={input} value={prop.use} onChange={(e) => up((d) => { d.properties[k].use = e.target.value as any; })}>
                  <option value="own_home">Habitation propre</option><option value="second_home">Seconde résidence (non louée)</option><option value="rented_private">Loué à un particulier (habitation)</option><option value="rented_professional">Loué pour un usage professionnel</option>
                </select>
              )}</Field>
              <Field label="Région du bien">{(id) => (
                <select id={id} className={input} value={prop.region ?? ""} onChange={(e) => up((d) => { d.properties[k].region = (e.target.value || null) as any; })}>
                  <option value="">Non renseigné</option>{Object.entries(REGIONS).map(([r, l]) => <option key={r} value={r}>{l}</option>)}
                </select>
              )}</Field>
              <Eur label="Revenu cadastral (non indexé)" value={prop.cadastralIncome} onChange={(v) => up((d) => { d.properties[k].cadastralIncome = v; })} tip="Sur votre avertissement-extrait de rôle du précompte immobilier." />
              <Num label="Quote-part (%)" value={prop.sharePct} min={0} max={100} onChange={(v) => up((d) => { d.properties[k].sharePct = v; })} />
              {prop.use === "rented_professional" && <Eur label="Loyer annuel perçu" value={prop.rentReceived} onChange={(v) => up((d) => { d.properties[k].rentReceived = v; })} />}
              <Eur label="Précompte immobilier payé (montant réel)" value={prop.propertyTaxReal} onChange={(v) => up((d) => { d.properties[k].propertyTaxReal = v; })} tip="Le montant réel prime sur l'estimation." />
              {prop.propertyTaxReal == null && <Num label="Additionnels provinciaux (centimes)" value={prop.provincialOpc} min={0} onChange={(v) => up((d) => { d.properties[k].provincialOpc = v; })} tip="Exemple : 350. Indiqués sur l'avertissement-extrait de rôle." />}
              {prop.propertyTaxReal == null && <Num label="Additionnels communaux (centimes)" value={prop.municipalOpc} min={0} onChange={(v) => up((d) => { d.properties[k].municipalOpc = v; })} tip="Exemple : 1 300." />}
            </Grid>
            <button className="text-caption text-muted hover:text-negative mt-2" onClick={() => up((d) => { d.properties.splice(k, 1); d.mortgages.forEach((m) => { if (m.propertyIndex === k) m.propertyIndex = null; else if (m.propertyIndex != null && m.propertyIndex > k) m.propertyIndex--; }); })}>Retirer</button>
          </div>
        ))}
      </Block>
      <Block title="Prêts hypothécaires" action={<Button size="sm" variant="ghost" onClick={() => up((d) => { d.mortgages.push({ label: "", debtId: null, propertyIndex: null, contractYear: null, interestPaid: null, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null }); })}>+ Ajouter un prêt</Button>}>
        {p.mortgages.length === 0 && <p className="text-small text-muted">Aucun prêt. Les prêts « habitation » du module Dettes sont proposés automatiquement.</p>}
        {p.mortgages.map((m, k) => {
          const loan = m.debtId ? loans.find((l) => l.debtId === m.debtId) : null;
          return (
            <div key={k} className="border-t border-line pt-3 first:border-0 first:pt-0">
              {t.prefilled.has(`m${k}`) && <p className="text-caption text-info mb-2">Repris de Dettes — à confirmer</p>}
              <Grid>
                <Text label="Nom" value={m.label} onChange={(v) => up((d) => { d.mortgages[k].label = v ?? ""; })} />
                <Field label="Lien avec Dettes">{(id) => (
                  <select id={id} className={input} value={m.debtId ?? ""} onChange={(e) => up((d) => { d.mortgages[k].debtId = e.target.value || null; })}>
                    <option value="">Aucun</option>{loans.map((l) => <option key={l.debtId} value={l.debtId}>{l.label}</option>)}
                  </select>
                )}</Field>
                <Field label="Bien financé">{(id) => (
                  <select id={id} className={input} value={m.propertyIndex ?? ""} onChange={(e) => up((d) => { d.mortgages[k].propertyIndex = e.target.value === "" ? null : Number(e.target.value); })}>
                    <option value="">Non renseigné</option>{p.properties.map((pp, j) => <option key={j} value={j}>{pp.label || `Bien ${j + 1}`}</option>)}
                  </select>
                )}</Field>
                <Num label="Année de conclusion du contrat" value={m.contractYear} min={1950} max={2100} onChange={(v) => up((d) => { d.mortgages[k].contractYear = v; })} tip="Le régime fiscal dépend de la date du contrat et de la région. En Flandre : pas d'avantage pour les prêts conclus depuis 2020." />
                <Eur label="Intérêts payés sur l'année" value={m.interestPaid} onChange={(v) => up((d) => { d.mortgages[k].interestPaid = v; })} from={m.interestPaid == null && loan ? `Calculé depuis Dettes : ${Math.round(loan.interest)} € (échéancier théorique)` : undefined} />
                <Eur label="Capital remboursé sur l'année" value={m.capitalPaid} onChange={(v) => up((d) => { d.mortgages[k].capitalPaid = v; })} from={m.capitalPaid == null && loan ? `Calculé depuis Dettes : ${Math.round(loan.capital)} €` : undefined} />
                <Eur label="Prime d'assurance solde restant dû" value={m.insurancePaid} onChange={(v) => up((d) => { d.mortgages[k].insurancePaid = v; })} />
                <Eur label="Avantage régional (déclaration précédente)" value={m.regionalBenefitClaimed} onChange={(v) => up((d) => { d.mortgages[k].regionalBenefitClaimed = v; })} tip="Pour un prêt ancien (bonus logement), reprenez la réduction indiquée sur votre dernier avertissement-extrait de rôle : son montant n'est pas recalculé ici." />
              </Grid>
              <button className="text-caption text-muted hover:text-negative mt-2" onClick={() => up((d) => { d.mortgages.splice(k, 1); })}>Retirer</button>
            </div>
          );
        })}
      </Block>
    </div>
  );
}

function Placements({ p, up, t }: StepProps & { t: TaxSheet }) {
  const a = t.app!;
  const rows: [string, number | null][] = [
    ["Dividendes bruts", a.dividends?.gross ?? null], ["Précompte sur dividendes", a.dividends?.withheld ?? null], ["Précompte récupérable (exonération)", a.dividends?.recoverable ?? null],
    ["Intérêts d'épargne réglementée", a.regulatedInterest.length ? a.regulatedInterest.reduce((x, h) => x + h.gross, 0) : null],
    ["TOB payée", a.tob?.paid ?? null], ["Plus-values nettes réalisées", a.cgt?.net ?? null], ["Épargne-pension versée", a.pensionSavingsFromInvestments],
  ];
  return (
    <div className="space-y-5">
      <Block title="Repris de Placements" action={<Link href="?vue=placements" className="text-small text-accent-strong hover:underline underline-offset-2">Détail et saisie des intérêts →</Link>}>
        <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-1 text-small">
          {rows.map(([l, v]) => <div key={l} className="flex justify-between gap-4 border-b border-line py-1"><dt className="text-muted">{l}</dt><dd className="tabular-nums">{v == null ? <span className="text-muted">aucune donnée</span> : <Money value={v} digits={0} />}</dd></div>)}
        </dl>
        <p className="text-caption text-muted">Ces montants viennent de vos transactions, dividendes et intérêts : modifiez-les à la source, la fiche se met à jour.</p>
      </Block>
      <Block title="Obligations de déclaration (checklist)">
        <Grid>
          <YesNo label="Compte (bancaire ou titres) à l'étranger" value={p.reporting.foreignAccounts} onChange={(v) => up((d) => { d.reporting.foreignAccounts = v; })} />
          {p.reporting.foreignAccounts && <YesNo label="Communiqué au Point de contact central (BNB)" value={p.reporting.declaredCPC} onChange={(v) => up((d) => { d.reporting.declaredCPC = v; })} tip="Obligation unique par compte (sauf modification), en plus de la mention dans la déclaration." />}
          <YesNo label="Assurance-vie souscrite à l'étranger" value={p.reporting.foreignLifeInsurance} onChange={(v) => up((d) => { d.reporting.foreignLifeInsurance = v; })} />
        </Grid>
      </Block>
    </div>
  );
}

function Deductions({ p, up, t }: StepProps & { t: TaxSheet }) {
  const fromInv = t.app?.pensionSavingsFromInvestments;
  return (
    <div className="space-y-5">
      {p.persons.map((person, i) => (
        <Block key={i} title={p.persons.length > 1 ? `Dépenses et réductions — ${person.label}` : "Dépenses et réductions"}>
          <Grid>
            <Eur label="Épargne-pension versée" value={person.deductions.pensionSavings} onChange={(v) => up((d) => { d.persons[i].deductions.pensionSavings = v; })} from={person.deductions.pensionSavings == null && i === 0 && fromInv != null ? `Repris de Placements : ${Math.round(fromInv)} €` : undefined} />
            <Field label="Régime choisi" tip="30 % jusqu'au plafond de base, ou 25 % sur un montant plus élevé : vous choisissez auprès de votre banque ou assureur.">{(id) => (
              <select id={id} className={input} value={person.deductions.pensionRegime ?? ""} onChange={(e) => up((d) => { d.persons[i].deductions.pensionRegime = (e.target.value || null) as any; })}>
                <option value="">30 % (par défaut)</option><option value="30">30 %</option><option value="25">25 %</option>
              </select>
            )}</Field>
            <Eur label="Épargne à long terme (primes)" value={person.deductions.longTermSavings} onChange={(v) => up((d) => { d.persons[i].deductions.longTermSavings = v; })} />
            <Eur label="Assurance groupe : cotisations personnelles" value={person.deductions.groupInsuranceOwn} onChange={(v) => up((d) => { d.persons[i].deductions.groupInsuranceOwn = v; })} />
            <Eur label="Dons à des institutions agréées" value={person.deductions.donations} onChange={(v) => up((d) => { d.persons[i].deductions.donations = v; })} />
            <Eur label="Titres-services achetés" value={person.deductions.serviceVouchers} onChange={(v) => up((d) => { d.persons[i].deductions.serviceVouchers = v; })} />
            <Eur label="Rentes alimentaires payées" value={person.deductions.maintenancePaid} onChange={(v) => up((d) => { d.persons[i].deductions.maintenancePaid = v; })} />
            <Eur label="Réduction pour actions de l'employeur (montant connu)" value={person.deductions.employerSharesReduction} onChange={(v) => up((d) => { d.persons[i].deductions.employerSharesReduction = v; })} tip="Seulement si votre plan donne droit à une réduction d'impôt indiquée par l'employeur." />
          </Grid>
        </Block>
      ))}
      {p.dependants.some((d) => d.kind === "child") && (
        <Block title="Frais de garde d'enfants">
          {p.dependants.map((dep, k) => dep.kind !== "child" ? null : (
            <Grid key={k}>
              <p className="text-small text-ink self-end pb-2">{dep.label || `Enfant ${k + 1}`}{dep.birthYear ? ` (${dep.birthYear})` : ""}</p>
              <Eur label="Montant payé (attestation)" value={dep.childcarePaid} onChange={(v) => up((d) => { d.dependants[k].childcarePaid = v; })} />
              <Num label="Jours de garde" value={dep.childcareDays} min={0} max={366} onChange={(v) => up((d) => { d.dependants[k].childcareDays = v; })} />
            </Grid>
          ))}
        </Block>
      )}
      <p className="text-caption text-muted">Réductions énergie ou rénovation : aucune n'est paramétrée comme en vigueur pour les revenus 2026 en Flandre ; elles ne sont donc pas proposées.</p>
    </div>
  );
}

function Autres({ p, up, t, onDelete }: StepProps & { t: TaxSheet; onDelete: () => void }) {
  const cats = Object.keys(t.app?.expensesByCategory ?? {}).sort();
  return (
    <div className="space-y-5">
      <Block title="Véhicules" action={<Button size="sm" variant="ghost" onClick={() => up((d) => { d.vehicles.push({ label: "", annualTax: null, registrationTax: null }); })}>+ Ajouter</Button>}>
        {p.vehicles.length === 0 && <p className="text-small text-muted">Aucun véhicule.</p>}
        {p.vehicles.map((v, k) => (
          <div key={k}>
            {t.prefilled.has(`v${k}`) && <p className="text-caption text-info mb-1">Repris de Dettes (crédit auto) — à confirmer</p>}
            <Grid>
              <Text label="Véhicule" value={v.label} onChange={(x) => up((d) => { d.vehicles[k].label = x ?? ""; })} />
              <Eur label="Taxe de circulation annuelle" value={v.annualTax} onChange={(x) => up((d) => { d.vehicles[k].annualTax = x; })} tip="Montant de l'avis de paiement. Le calcul flamand (norme Euro, CO2, puissance) n'est pas reproduit." />
              <Eur label="Taxe de mise en circulation (achat cette année)" value={v.registrationTax} onChange={(x) => up((d) => { d.vehicles[k].registrationTax = x; })} />
            </Grid>
            <button className="text-caption text-muted hover:text-negative mt-1" onClick={() => up((d) => { d.vehicles.splice(k, 1); })}>Retirer</button>
          </div>
        ))}
      </Block>
      <Block title="Autres taxes (commune, région…)" action={<Button size="sm" variant="ghost" onClick={() => up((d) => { d.otherLevies.push({ label: "", amount: null }); })}>+ Ajouter</Button>}>
        {p.otherLevies.length === 0 && <p className="text-small text-muted">Par exemple : taxe sur les déchets, taxe communale.</p>}
        {p.otherLevies.map((o, k) => (
          <Grid key={k}>
            <Text label="Taxe" value={o.label} onChange={(x) => up((d) => { d.otherLevies[k].label = x ?? ""; })} />
            <Eur label="Montant" value={o.amount} onChange={(x) => up((d) => { d.otherLevies[k].amount = x; })} />
            <button className="text-caption text-muted hover:text-negative self-end pb-2 text-left" onClick={() => up((d) => { d.otherLevies.splice(k, 1); })}>Retirer</button>
          </Grid>
        ))}
      </Block>
      <Block title="Versements anticipés et hypothèses">
        <Grid>
          <Eur label="Versements anticipés (ménage)" value={p.prepayments} onChange={(v) => up((d) => { d.prepayments = v; })} />
        </Grid>
        <label className="flex items-start gap-2 text-small"><input type="checkbox" className="mt-1" checked={p.annualize} onChange={(e) => up((d) => { d.annualize = e.target.checked; })} /> <span>Projeter sur 12 mois les montants partiels (selon le nombre de mois couverts saisi)</span></label>
        <label className="flex items-start gap-2 text-small"><input type="checkbox" className="mt-1" checked={p.allowProvisional} onChange={(e) => up((d) => { d.allowProvisional = e.target.checked; })} /> <span>Si un paramètre de l'année manque, utiliser celui de l'année précédente <strong>comme estimation provisoire</strong> (toujours signalée « Provisoire »)</span></label>
      </Block>
      <Block title="Taxes indirectes (facultatif, indicatif)">
        <label className="flex items-start gap-2 text-small"><input type="checkbox" className="mt-1" checked={p.indirect.enabled} onChange={(e) => up((d) => { d.indirect.enabled = e.target.checked; })} /> <span>Estimer la TVA comprise dans mes dépenses (taux normal appliqué aux catégories choisies, accises non comprises)</span></label>
        {p.indirect.enabled && (
          <fieldset className="grid sm:grid-cols-2 lg:grid-cols-3 gap-1">
            <legend className="text-caption text-muted mb-1">Catégories du Budget à inclure</legend>
            {cats.length === 0 && <p className="text-small text-muted">Aucune dépense saisie dans le Budget pour cette année.</p>}
            {cats.map((c) => (
              <label key={c} className="flex items-center gap-2 text-small"><input type="checkbox" checked={p.indirect.categories.includes(c)} onChange={(e) => up((d) => { d.indirect.categories = e.target.checked ? [...d.indirect.categories, c] : d.indirect.categories.filter((x) => x !== c); })} />{displayCategory(c)}</label>
            ))}
          </fieldset>
        )}
      </Block>
      <div className="border-t border-line pt-4">
        <p className="text-caption text-muted mb-2">Données fiscales chiffrées, visibles par vous seul (jamais partagées avec le foyer). Aucun numéro de registre national n'est demandé ni stocké. Aucun document n'est conservé.</p>
        <Button size="sm" variant="ghost" className="text-negative" onClick={onDelete}>Supprimer le profil fiscal de cette année</Button>
      </div>
    </div>
  );
}
