// Audit L19 — non-régression du découpage de computeTax : chaque profil de référence (et des
// profils couvrant les autres branches du moteur) est calculé et le résultat COMPLET est comparé
// aux résultats enregistrés avec l'implémentation d'origine (tests/fixtures/computeTax-before.json).
// Régénération (uniquement si un changement de calcul est voulu) : COMPUTE_TAX_RECORD=1 npx vitest run tests/computeTaxEquality.test.ts
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, test, expect } from "vitest";
import { computeTax, emptyAppData, type AppTaxData } from "@/lib/tax/engine";
import type { TaxParam } from "@/lib/tax/params";
import { emptyProfile, emptyPerson, type TaxProfile, type Dependant } from "@/lib/tax/profile";
import { loadTaxParams } from "./helpers/taxParams";

const params = loadTaxParams();
const Y = 2026;
const FIXTURE = join(process.cwd(), "tests", "fixtures", "computeTax-before.json");

function single(gross: number, ssc: number | null, wht: number | null, muni: number | null = 7): TaxProfile {
  const p = emptyProfile();
  p.region = "VL"; p.municipality = "Gand"; p.municipalRate = muni; p.marital = "single"; p.propertiesConfirmed = true;
  p.persons[0].birthYear = 1985;
  Object.assign(p.persons[0].employee!, { grossTaxable: gross, socialContrib: ssc, withholding: wht, monthsCovered: 12 });
  return p;
}
const child = (o: Partial<Dependant> = {}): Dependant => ({ kind: "child", label: "Enfant", birthYear: 2015, disabled: false, coParenting: false, netResources: 0, childcareDays: null, childcarePaid: null, ...o });
const withParams = (f: (p: TaxParam) => boolean) => params.filter(f);
const setParam = (key: string, value: number | null) => params.map((x) => (x.key === key ? { ...x, value } : x));

type Case = { name: string; profile: () => TaxProfile; params?: () => TaxParam[]; year?: number; app?: () => AppTaxData };
const cases: Case[] = [
  // Profils de référence (tests/taxEngine.test.ts)
  { name: "1. salarié isolé 50 000", profile: () => single(50000, 6535, 11000) },
  { name: "2a. bas salaire", profile: () => single(20000, 2614, 0) },
  { name: "2b. bas salaire + bonus à l'emploi", profile: () => { const p = single(20000, 2614, 0); p.persons[0].employee!.workBonusA = 600; p.persons[0].employee!.workBonusB = 400; return p; } },
  { name: "3. couple marié, un revenu, 2 enfants", profile: () => {
    const p = single(60000, 7842, 9000); p.marital = "married"; p.statusChangedThisYear = false;
    const partner = emptyPerson("Partenaire"); partner.employee = null; p.persons.push(partner);
    p.dependants = [2015, 2018].map((y) => child({ birthYear: y })); return p;
  } },
  { name: "4. épargne-pension 30 %", profile: () => { const p = single(50000, 6535, 11000); p.persons[0].deductions.pensionSavings = 1050; p.persons[0].deductions.pensionRegime = "30"; return p; } },
  { name: "5. enfant, garde et libéralités", profile: () => { const p = single(50000, 6535, 11000); p.dependants = [child({ label: "Léa", birthYear: 2021, childcareDays: 100, childcarePaid: 1000 })]; p.persons[0].deductions.donations = 500; return p; } },
  { name: "6. voiture de société, ONSS estimée", profile: () => { const p = single(50000, null, 11000); p.persons[0].employee!.benefitsIncluded = 3000; return p; } },
  { name: "7. indépendant sans versements anticipés", profile: () => { const p = emptyProfile(); p.region = "VL"; p.municipalRate = 7; p.marital = "single"; p.persons[0].employee = null; p.persons[0].selfEmployed = { netProfit: 40000, socialContrib: 8000, vapz: 1000, prepayments: 0 }; return p; } },
  { name: "8. dividendes récupérés", profile: () => single(50000, 6535, 11000), app: () => ({ ...emptyAppData(), dividends: { gross: 2000, withheld: 600, recoverable: 249.9 } }) },
  { name: "9. seconde résidence", profile: () => { const p = single(50000, 6535, 11000); p.properties = [{ label: "Appartement côte", use: "second_home", region: "VL", cadastralIncome: 1000, sharePct: 100, rentReceived: null, provincialOpc: null, municipalOpc: null, propertyTaxReal: 900 }]; return p; } },
  { name: "10a. projection 6 mois", profile: () => { const p = single(25000, 3267.5, 5500); p.persons[0].employee!.monthsCovered = 6; return p; } },
  { name: "10b. 6 mois sans projection", profile: () => { const p = single(25000, 3267.5, 5500); p.persons[0].employee!.monthsCovered = 6; p.annualize = false; return p; } },
  { name: "11. actions de l'employeur", profile: () => single(50000, 6535, 11000), app: () => ({ ...emptyAppData(), employerEquity: { recognized: 1500, estimated: 0, payrollWithheld: 600 } }) },
  { name: "12. précompte immobilier flamand estimé", profile: () => { const p = single(50000, 6535, 11000); p.properties = [{ label: "Maison", use: "own_home", region: "VL", cadastralIncome: 800, sharePct: 100, rentReceived: null, provincialOpc: 350, municipalOpc: 1300, propertyTaxReal: null }]; return p; } },
  // Cas limites
  { name: "taux communal manquant", profile: () => single(50000, 6535, 11000, null) },
  { name: "barème incomplet", profile: () => single(50000, 6535, 11000), params: () => withParams((p) => p.key !== "ipp.rate4") },
  { name: "quotité manquante (strict)", profile: () => single(50000, 6535, 11000), params: () => { const ps = withParams((p) => !(p.key === "ipp.tfs.base" && p.incomeYear === 2026)); ps.push({ ...params.find((p) => p.key === "ipp.tfs.base")!, incomeYear: 2025, value: 10910 }); return ps; } },
  { name: "quotité provisoire", profile: () => { const p = single(50000, 6535, 11000); p.allowProvisional = true; return p; }, params: () => { const ps = withParams((p) => !(p.key === "ipp.tfs.base" && p.incomeYear === 2026)); ps.push({ ...params.find((p) => p.key === "ipp.tfs.base")!, incomeYear: 2025, value: 10910 }); return ps; } },
  { name: "revenu nul", profile: () => single(0, 0, 100) },
  { name: "mariage dans l'année", profile: () => { const p = single(50000, 6535, 11000); p.marital = "married"; p.statusChangedThisYear = true; p.persons.push(emptyPerson("Partenaire")); return p; } },
  { name: "état civil incertain à deux", profile: () => { const p = single(50000, 6535, 11000); p.marital = null; p.persons.push(emptyPerson("Partenaire")); return p; } },
  { name: "marié sans partenaire", profile: () => { const p = single(50000, 6535, 11000); p.marital = "married"; return p; } },
  { name: "déménagement en Wallonie", profile: () => { const p = single(50000, 6535, 11000); p.region = "WAL"; p.properties = [{ label: "Maison", use: "own_home", region: "WAL", cadastralIncome: 800, sharePct: 100, rentReceived: null, provincialOpc: 350, municipalOpc: 1300, propertyTaxReal: null }]; return p; } },
  { name: "enfant au-delà du plafond", profile: () => { const p = single(50000, 6535, 11000); p.dependants = [child({ label: "Tom", birthYear: 2004, netResources: 20000 })]; return p; } },
  { name: "coparentage", profile: () => { const p = single(50000, 6535, 11000); p.dependants = [child({ label: "Tom", birthYear: 2016, coParenting: true })]; return p; } },
  { name: "autres personnes à charge", profile: () => { const p = single(50000, 6535, 11000); p.dependants = [{ kind: "other", label: "Oncle", birthYear: 1950, disabled: false, coParenting: false, netResources: 1000, childcareDays: null, childcarePaid: null }, { kind: "parent66", label: "Mère", birthYear: 1950, disabled: true, coParenting: false, netResources: 1000, childcareDays: null, childcarePaid: null }]; return p; } },
  { name: "parent isolé, 5 enfants dont handicapé et < 3 ans", profile: () => { const p = single(45000, 5880, 8000); p.singleParent = true; p.persons[0].disabled = true; p.dependants = [child({ birthYear: 2010 }), child({ birthYear: 2012, disabled: true }), child({ birthYear: 2014 }), child({ birthYear: 2016, coParenting: true }), child({ birthYear: 2025 }), child({ birthYear: 2024, childcarePaid: 2000, childcareDays: null })]; return p; } },
  { name: "garde : enfant trop âgé", profile: () => { const p = single(50000, 6535, 11000); p.dependants = [child({ birthYear: 2010, childcarePaid: 500, childcareDays: 20 })]; return p; } },
  { name: "dividende et pension repris de Placements", profile: () => single(50000, 6535, 11000), app: () => ({ ...emptyAppData(), dividends: { gross: 400, withheld: 120, recoverable: 120 }, pensionSavingsFromInvestments: 1000 }) },
  { name: "plus-values", profile: () => single(50000, 6535, 11000), app: () => ({ ...emptyAppData(), cgt: { estimatedTax: 500, withheld: 0, net: 15000, exemption: 10000, unusedExemption: 0, ratePct: 10 } }) },
  { name: "plus-values incomplètes", profile: () => single(50000, 6535, 11000), app: () => ({ ...emptyAppData(), cgt: { estimatedTax: null, withheld: 10, net: 15000, exemption: null, unusedExemption: null, ratePct: null, reason: "Raison", incomplete: ["Vente X"] } }) },
  { name: "placements complets", profile: () => { const p = single(80000, 10456, 22000); p.indirect = { enabled: true, categories: ["Courses", "Loisirs", "Absent"] }; return p; }, app: () => ({
    ...emptyAppData(), dividends: { gross: 3000, withheld: 900, recoverable: null, reason: "Exonération non paramétrée" },
    regulatedInterest: [{ holder: "Moi", gross: 1500, exempt: 1050, taxable: 450, withheld: 67.5 }, { holder: "Partenaire", gross: 200, exempt: 200, taxable: 0, withheld: 0 }],
    regulatedInterestMissing: { gross: 300, withheld: 10, reason: "Paramètre absent" }, otherInterest: { gross: 500, withheld: 150 }, tob: { paid: 42.5 }, reynders: 80,
    securitiesAccountValue: 1_200_000, unrealizedGain: 5000, expensesByCategory: { Courses: 6000, Loisirs: 1500 }, tobByMonth: [0, 10, 0, 0, 12.5, 0, 0, 0, 20, 0, 0, 0],
  }) },
  { name: "comptes-titres sous le seuil", profile: () => single(50000, 6535, 11000), app: () => ({ ...emptyAppData(), securitiesAccountValue: 50000 }) },
  { name: "salarié complet (exonérés, frais réels, distincts, CSSS)", profile: () => {
    const p = single(70000, 9149, 18000); const e = p.persons[0].employee!;
    Object.assign(e, { actualCosts: 9000, csssWithheld: 300, mealVoucherCount: 200, mealVoucherEmployerPart: 8.91, teleworkMonthly: 200, bikeAllowance: 3000, commuteAllowance: 500, cao90Bonus: 4000, arrears: 2000, severance: 5000, benefitsIncluded: 1000 });
    const d = p.persons[0].deductions; Object.assign(d, { pensionSavings: 1350, pensionRegime: "25", longTermSavings: 1000, groupInsuranceOwn: 500, donations: 30, serviceVouchers: 500, maintenancePaid: 3000, employerSharesReduction: 200 });
    p.persons[0].replacement = { unemployment: 1000, sickness: 500, pension: null, withholding: 200 };
    p.persons[0].otherIncome = { sideActivity: 1500, copyright: 2000, maintenanceReceived: 1200 };
    p.prepayments = 1000;
    p.vehicles = [{ label: "Voiture", annualTax: 250, registrationTax: 100 }, { label: "Moto", annualTax: null, registrationTax: null }];
    p.otherLevies = [{ label: "Taxe déchets", amount: 120 }, { label: "Autre", amount: null }];
    return p;
  } },
  { name: "couple, deux revenus, immobilier et prêts", profile: () => {
    const p = single(55000, 7188, 12000); p.marital = "legal_cohab"; p.statusChangedThisYear = false;
    const partner = emptyPerson("Partenaire"); Object.assign(partner.employee!, { grossTaxable: 30000, socialContrib: null, withholding: null, monthsCovered: 9, workBonusA: 100 }); p.persons.push(partner);
    p.properties = [
      { label: "Maison", use: "own_home", region: "VL", cadastralIncome: 1000, sharePct: 50, rentReceived: null, provincialOpc: 350, municipalOpc: 1300, propertyTaxReal: null },
      { label: "Studio", use: "rented_private", region: "VL", cadastralIncome: 700, sharePct: 100, rentReceived: null, provincialOpc: 350, municipalOpc: 1300, propertyTaxReal: null },
      { label: "Bureau", use: "rented_professional", region: "VL", cadastralIncome: 1200, sharePct: 100, rentReceived: 12000, provincialOpc: null, municipalOpc: null, propertyTaxReal: 1500 },
      { label: "Garage", use: "rented_professional", region: "VL", cadastralIncome: 300, sharePct: 100, rentReceived: null, provincialOpc: null, municipalOpc: null, propertyTaxReal: null },
      { label: "", use: "second_home", region: null, cadastralIncome: null, sharePct: null, rentReceived: null, provincialOpc: null, municipalOpc: null, propertyTaxReal: null },
      { label: "Habitation modeste", use: "own_home", region: "VL", cadastralIncome: 600, sharePct: 100, rentReceived: null, provincialOpc: 350, municipalOpc: 1300, propertyTaxReal: null },
    ];
    p.mortgages = [
      { label: "Prêt maison", debtId: null, propertyIndex: 0, contractYear: 2015, interestPaid: 3000, capitalPaid: 6000, insurancePaid: 200, regionalBenefitClaimed: null },
      { label: "Prêt studio", debtId: null, propertyIndex: 1, contractYear: 2018, interestPaid: 800, capitalPaid: 2000, insurancePaid: null, regionalBenefitClaimed: null },
      { label: "Prêt modeste", debtId: null, propertyIndex: 5, contractYear: 2022, interestPaid: 1000, capitalPaid: 1000, insurancePaid: null, regionalBenefitClaimed: null },
      { label: "Ancien", debtId: null, propertyIndex: 0, contractYear: 2010, interestPaid: null, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: 1520 },
      { label: "Sans bien", debtId: null, propertyIndex: null, contractYear: 2019, interestPaid: 100, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null },
    ];
    p.dependants = [child({ birthYear: 2020, childcarePaid: 1500, childcareDays: 120 })];
    p.persons[1].deductions.donations = 400;
    return p;
  } },
  { name: "bonus logement : fin paramétrée 2021", profile: () => { const p = single(50000, 6535, 11000); p.properties = [{ label: "Maison", use: "own_home", region: "VL", cadastralIncome: null, sharePct: 100, rentReceived: null, provincialOpc: null, municipalOpc: null, propertyTaxReal: 800 }]; p.mortgages = [{ label: "Prêt", debtId: null, propertyIndex: 0, contractYear: 2020, interestPaid: null, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null }]; return p; }, params: () => setParam("vl.woonbonus.end_year", 2021) },
  { name: "bonus logement : fin non paramétrée", profile: () => { const p = single(50000, 6535, 11000); p.properties = [{ label: "Maison", use: "own_home", region: "VL", cadastralIncome: null, sharePct: 100, rentReceived: null, provincialOpc: null, municipalOpc: null, propertyTaxReal: 800 }]; p.mortgages = [{ label: "Prêt", debtId: null, propertyIndex: 0, contractYear: 2022, interestPaid: null, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null }]; return p; }, params: () => withParams((x) => x.key !== "vl.woonbonus.end_year") },
  { name: "titres-services 2027 sans paramètre", profile: () => { const p = single(50000, 6535, 11000); p.persons[0].deductions.serviceVouchers = 500; return p; }, params: () => withParams((x) => !x.key.includes("servicevouchers")), year: 2027 },
  { name: "libéralités sans paramètre", profile: () => { const p = single(50000, 6535, 11000); p.persons[0].deductions.donations = 500; return p; }, params: () => withParams((x) => !x.key.startsWith("gifts.")) },
  { name: "réductions supérieures à l'impôt", profile: () => { const p = single(18000, 2353, 0); p.persons[0].deductions.pensionSavings = 1050; p.persons[0].deductions.employerSharesReduction = 2000; p.dependants = [child(), child(), child()]; return p; } },
  { name: "salaire saisi manquant, ONSS sans taux", profile: () => { const p = single(50000, null, 11000); p.persons[0].employee!.grossTaxable = null; return p; } },
  { name: "ONSS ni saisie ni taux", profile: () => single(50000, null, 11000), params: () => withParams((x) => x.key !== "ssc.employee.rate") },
  { name: "indépendant : cotisations estimées, versements", profile: () => { const p = single(20000, 2614, 3000); p.persons[0].selfEmployed = { netProfit: 30000, socialContrib: null, vapz: null, prepayments: 2500 }; return p; } },
  { name: "indépendant : bénéfice manquant", profile: () => { const p = emptyProfile(); p.region = "BXL"; p.municipalRate = 6; p.persons[0].employee = null; p.persons[0].selfEmployed = { netProfit: null, socialContrib: 3000, vapz: null, prepayments: null }; return p; } },
  { name: "profil vide", profile: () => emptyProfile() },
  { name: "année sans paramètres (2030)", profile: () => single(50000, 6535, 11000), year: 2030 },
  { name: "année sans paramètres, provisoire (2027)", profile: () => { const p = single(50000, 6535, 11000); p.allowProvisional = true; p.persons[0].deductions.pensionSavings = 1000; return p; }, year: 2027 },
];

function run(c: Case) {
  const r = computeTax(c.profile(), c.params ? c.params() : params, c.year ?? Y, c.app ? c.app() : emptyAppData());
  return JSON.parse(JSON.stringify(r));
}

if (process.env.COMPUTE_TAX_RECORD === "1") {
  test("enregistre les résultats de référence", () => {
    mkdirSync(join(process.cwd(), "tests", "fixtures"), { recursive: true });
    const out: Record<string, unknown> = {};
    for (const c of cases) out[c.name] = run(c);
    writeFileSync(FIXTURE, JSON.stringify(out) + "\n");
  });
} else {
  describe("computeTax : résultat identique à l'implémentation d'origine", () => {
    const before = JSON.parse(readFileSync(FIXTURE, "utf8")) as Record<string, unknown>;
    test("chaque cas a un résultat enregistré", () => { expect(Object.keys(before).sort()).toEqual(cases.map((c) => c.name).sort()); });
    for (const c of cases) test(c.name, () => { expect(run(c)).toEqual(before[c.name]); });
  });
}
