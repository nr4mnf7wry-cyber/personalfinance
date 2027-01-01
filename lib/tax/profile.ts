// Profil fiscal : document structuré par personne et par année de revenus.
// Règle : un champ vide (null) signifie « non renseigné », jamais 0. Le moteur signale
// chaque donnée manquante au lieu de supposer une valeur.
import { z } from "zod";

const amount = z.number().finite().nullable();
const pos = z.number().finite().min(0).nullable();

export const REGIONS = { VL: "Flandre", BXL: "Bruxelles-Capitale", WAL: "Wallonie" } as const;
export type Region = keyof typeof REGIONS;

export const MARITAL = {
  single: "Isolé(e)", married: "Marié(e)", legal_cohab: "Cohabitant(e) légal(e)", de_facto: "Cohabitant(e) de fait",
  divorced: "Divorcé(e)", widowed: "Veuf / veuve",
} as const;
export type Marital = keyof typeof MARITAL;

export const employeeSchema = z.object({
  // Données de la fiche 281.10 (ou des fiches de paie, cumulées). Montants bruts annuels.
  grossTaxable: pos,          // rémunérations imposables (salaire, pécule de vacances, 13e mois, primes, avantages)
  holidayPay: pos,            // détail facultatif (déjà compris dans grossTaxable)
  thirteenth: pos,
  bonus: pos,
  benefitsIncluded: pos,      // avantages de toute nature déjà compris dans grossTaxable
  socialContrib: pos,         // cotisations personnelles ONSS retenues
  withholding: pos,           // précompte professionnel retenu
  csssWithheld: pos,          // cotisation spéciale de sécurité sociale retenue
  workBonusA: pos,            // bonus à l'emploi social (réduction ONSS) — volet A
  workBonusB: pos,            //                                        — volet B
  actualCosts: pos,           // frais professionnels réels (si vous comptez les prouver)
  commuteKmOneWay: pos,       // aide à la comparaison frais réels / forfait
  monthsCovered: z.number().int().min(1).max(12).nullable(), // nombre de mois couverts par les montants saisis
  estimated: z.boolean().optional(), // montants calculés d'après « Votre salaire » (jamais enregistré : ajouté au moment du calcul)
  // Éléments exonérés (contrôle des plafonds uniquement, ils ne sont pas imposés)
  mealVoucherCount: pos, mealVoucherEmployerPart: pos,
  teleworkMonthly: pos, bikeKmAllowance: pos, bikeAllowance: pos, commuteAllowance: pos, cao90Bonus: pos,
  // Revenus imposés distinctement
  arrears: pos, severance: pos,
  // Voiture de société (aide au calcul de l'avantage si absent de la fiche)
  companyCar: z.object({
    catalogueValue: pos, firstRegistration: z.string().nullable(), co2: pos, fuel: z.enum(["diesel", "petrol", "electric"]).nullable(),
    ownContribution: pos, includedInGross: z.boolean().nullable(),
  }).nullable(),
});
export type Employee = z.infer<typeof employeeSchema>;

export const personSchema = z.object({
  label: z.string().max(60),
  birthYear: z.number().int().min(1900).max(2100).nullable(),
  disabled: z.boolean().nullable(),
  employee: employeeSchema.nullable(),
  selfEmployed: z.object({ netProfit: amount, socialContrib: pos, vapz: pos, prepayments: pos }).nullable(),
  replacement: z.object({ unemployment: pos, sickness: pos, pension: pos, withholding: pos }).nullable(),
  otherIncome: z.object({ sideActivity: pos, copyright: pos, maintenanceReceived: pos }).nullable(),
  deductions: z.object({
    pensionSavings: pos, pensionRegime: z.enum(["30", "25"]).nullable(),
    longTermSavings: pos, groupInsuranceOwn: pos,
    donations: pos, serviceVouchers: pos, maintenancePaid: pos, employerSharesReduction: pos,
  }),
});
export type Person = z.infer<typeof personSchema>;

export const dependantSchema = z.object({
  kind: z.enum(["child", "other", "parent66"]),
  label: z.string().max(60),
  birthYear: z.number().int().min(1900).max(2100).nullable(),
  disabled: z.boolean().nullable(),
  coParenting: z.boolean().nullable(),
  netResources: pos,
  childcareDays: pos, childcarePaid: pos,
});
export type Dependant = z.infer<typeof dependantSchema>;

export const propertySchema = z.object({
  label: z.string().max(60),
  use: z.enum(["own_home", "second_home", "rented_private", "rented_professional"]),
  region: z.enum(["VL", "BXL", "WAL"]).nullable(),
  cadastralIncome: pos,          // revenu cadastral NON indexé
  sharePct: z.number().min(0).max(100).nullable(),
  rentReceived: pos,             // loyer annuel (location professionnelle)
  provincialOpc: pos, municipalOpc: pos, // additionnels (en centimes, ex. 1200)
  propertyTaxReal: pos,          // montant réel de l'avertissement-extrait de rôle
});
export type Property = z.infer<typeof propertySchema>;

export const mortgageSchema = z.object({
  label: z.string().max(60),
  debtId: z.string().nullable(),        // lien avec le module Dettes
  propertyIndex: z.number().int().min(0).nullable(),
  contractYear: z.number().int().min(1950).max(2100).nullable(),
  interestPaid: pos, capitalPaid: pos, insurancePaid: pos,
  regionalBenefitClaimed: pos,          // avantage régional saisi depuis la déclaration précédente
});
export type Mortgage = z.infer<typeof mortgageSchema>;

export const profileSchema = z.object({
  version: z.literal(1),
  region: z.enum(["VL", "BXL", "WAL"]).nullable(),
  municipality: z.string().max(80).nullable(),
  municipalRate: z.number().min(0).max(20).nullable(),   // taux additionnel communal en %
  taxResidentBE: z.boolean().nullable(),
  marital: z.enum(["single", "married", "legal_cohab", "de_facto", "divorced", "widowed"]).nullable(),
  statusChangedThisYear: z.boolean().nullable(),          // mariage / cohabitation légale / séparation durant l'année
  singleParent: z.boolean().nullable(),
  persons: z.array(personSchema).min(1).max(2),            // [contribuable, partenaire]
  dependants: z.array(dependantSchema).max(12),
  properties: z.array(propertySchema).max(10),
  propertiesConfirmed: z.boolean().nullable(),          // « liste complète » (y compris aucun bien)
  mortgages: z.array(mortgageSchema).max(10),
  vehicles: z.array(z.object({ label: z.string().max(60), annualTax: pos, registrationTax: pos })).max(6),
  otherLevies: z.array(z.object({ label: z.string().max(60), amount: pos })).max(12),
  prepayments: pos,
  reporting: z.object({ foreignAccounts: z.boolean().nullable(), declaredCPC: z.boolean().nullable(), foreignLifeInsurance: z.boolean().nullable() }),
  indirect: z.object({ enabled: z.boolean(), categories: z.array(z.string().max(80)).max(40) }),
  allowProvisional: z.boolean(),        // « utiliser l'année précédente comme estimation provisoire »
  annualize: z.boolean(),               // projeter sur 12 mois les montants partiels
});
export type TaxProfile = z.infer<typeof profileSchema>;

export const emptyEmployee = (): Employee => ({
  grossTaxable: null, holidayPay: null, thirteenth: null, bonus: null, benefitsIncluded: null, socialContrib: null, withholding: null,
  csssWithheld: null, workBonusA: null, workBonusB: null, actualCosts: null, commuteKmOneWay: null, monthsCovered: null,
  mealVoucherCount: null, mealVoucherEmployerPart: null, teleworkMonthly: null, bikeKmAllowance: null, bikeAllowance: null,
  commuteAllowance: null, cao90Bonus: null, arrears: null, severance: null, companyCar: null,
});
export const emptyPerson = (label: string): Person => ({
  label, birthYear: null, disabled: null, employee: emptyEmployee(), selfEmployed: null, replacement: null, otherIncome: null,
  deductions: { pensionSavings: null, pensionRegime: null, longTermSavings: null, groupInsuranceOwn: null, donations: null, serviceVouchers: null, maintenancePaid: null, employerSharesReduction: null },
});
export const emptyProfile = (): TaxProfile => ({
  version: 1, region: null, municipality: null, municipalRate: null, taxResidentBE: null, marital: null, statusChangedThisYear: null,
  singleParent: null, persons: [emptyPerson("Moi")], dependants: [], properties: [], propertiesConfirmed: null, mortgages: [], vehicles: [], otherLevies: [],
  prepayments: null, reporting: { foreignAccounts: null, declaredCPC: null, foreignLifeInsurance: null },
  indirect: { enabled: false, categories: [] }, allowProvisional: false, annualize: true,
});

/** Imposition commune : mariés / cohabitants légaux, sauf l'année du mariage ou de la séparation. */
export function isJoint(p: TaxProfile): boolean | null {
  if (p.marital == null) return null;
  if (p.marital !== "married" && p.marital !== "legal_cohab") return false;
  if (p.statusChangedThisYear == null) return null;
  return !p.statusChangedThisYear && p.persons.length === 2;
}

export type MissingItem = { key: string; label: string; step: WizardStep; impact: string };
export type WizardStep = "situation" | "revenus" | "immobilier" | "placements" | "deductions" | "autres";
export const STEPS: { key: WizardStep; label: string }[] = [
  { key: "situation", label: "Situation" }, { key: "revenus", label: "Revenus" }, { key: "immobilier", label: "Immobilier" },
  { key: "placements", label: "Placements" }, { key: "deductions", label: "Déductions" }, { key: "autres", label: "Autres taxes" },
];

/** Complétude : liste des informations manquantes avec leur effet sur l'estimation. `filled` : ce que les autres modules donnent (salaire…). */
export function completeness(p: TaxProfile, filled?: Set<string>): { pct: number; missing: MissingItem[] } {
  const checks: (MissingItem & { ok: boolean })[] = [];
  const add = (ok: boolean, m: MissingItem) => checks.push({ ...m, ok });
  add(p.region != null, { key: "region", label: "Région de résidence", step: "situation", impact: "Règles régionales et précompte immobilier non appliqués." });
  add(p.municipalRate != null, { key: "municipalRate", label: "Taux additionnel communal", step: "situation", impact: "Additionnels communaux non calculés : impôt sous-estimé." });
  add(p.marital != null, { key: "marital", label: "État civil", step: "situation", impact: "Imposition commune ou distincte inconnue." });
  if (p.marital === "married" || p.marital === "legal_cohab") add(p.statusChangedThisYear != null, { key: "statusChanged", label: "Changement d'état civil cette année ?", step: "situation", impact: "Imposition commune incertaine." });
  p.persons.forEach((pp, i) => {
    const who = p.persons.length > 1 ? ` (${pp.label})` : "";
    const hasIncome = pp.employee != null || pp.selfEmployed != null || pp.replacement != null;
    add(hasIncome, { key: `income${i}`, label: `Type de revenus${who}`, step: "revenus", impact: "Aucun revenu : impôt non calculable." });
    if (pp.employee) {
      add(pp.employee.grossTaxable != null || !!filled?.has(`p${i}.gross`), { key: `gross${i}`, label: `Rémunération brute imposable${who}`, step: "revenus", impact: "Revenus professionnels inconnus." });
      add(pp.employee.withholding != null || !!filled?.has(`p${i}.withholding`), { key: `wht${i}`, label: `Précompte professionnel retenu${who}`, step: "revenus", impact: "Remboursement ou supplément non calculable." });
      add(pp.employee.socialContrib != null || !!filled?.has(`p${i}.ssc`), { key: `ssc${i}`, label: `Cotisations ONSS retenues${who}`, step: "revenus", impact: "Cotisations estimées à partir du taux légal." });
    }
    add(pp.birthYear != null, { key: `birth${i}`, label: `Année de naissance${who}`, step: "situation", impact: "Règles liées à l'âge (épargne-pension) non vérifiées." });
  });
  add(p.properties.length > 0 || p.propertiesConfirmed === true, { key: "properties", label: "Biens immobiliers (ou « aucun »)", step: "immobilier", impact: "Revenus immobiliers et précompte immobilier non renseignés." });
  const pct = checks.length ? Math.round((checks.filter((c) => c.ok).length / checks.length) * 100) : 0;
  return { pct, missing: checks.filter((c) => !c.ok).map(({ ok, ...m }) => m) };
}
