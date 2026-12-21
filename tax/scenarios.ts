// Scénarios « et si » : modifications appliquées à une COPIE du profil et des données reprises.
// Les données réelles ne sont jamais modifiées.
import { z } from "zod";
import type { AppTaxData } from "@/lib/tax/engine";
import { emptyEmployee, emptyPerson, type TaxProfile } from "@/lib/tax/profile";

export const SCENARIO_KINDS = {
  raise: "Augmentation de salaire", bonus: "Prime ponctuelle", marriage: "Mariage ou cohabitation légale", child: "Naissance d'un enfant",
  home: "Achat d'une habitation avec prêt", car: "Nouvelle voiture de société", move: "Changement de commune", pension: "Versement d'épargne-pension supplémentaire",
  sale: "Vente de placements (plus-value)",
} as const;
export type ScenarioKind = keyof typeof SCENARIO_KINDS;

export const scenarioSchema = z.object({
  kind: z.enum(["raise", "bonus", "marriage", "child", "home", "car", "move", "pension", "sale"]),
  amount: z.number().finite().nullable(),        // € (augmentation annuelle brute, prime, versement, plus-value, intérêts)
  partnerGross: z.number().finite().min(0).nullable(), // mariage : revenu brut du partenaire
  municipalRate: z.number().min(0).max(20).nullable(),  // déménagement
  carBenefit: z.number().finite().min(0).nullable(),    // avantage de toute nature annuel
  cadastralIncome: z.number().finite().min(0).nullable(), // achat : RC
});
export type Scenario = z.infer<typeof scenarioSchema>;

export function applyScenario(base: TaxProfile, app: AppTaxData, s: Scenario, year: number): { profile: TaxProfile; app: AppTaxData; notes: string[] } {
  const p: TaxProfile = JSON.parse(JSON.stringify(base));
  const a: AppTaxData = JSON.parse(JSON.stringify(app));
  const notes: string[] = [];
  const e = p.persons[0].employee ?? (p.persons[0].employee = emptyEmployee());
  const amt = s.amount ?? 0;
  const sscRateOf = () => (e.socialContrib != null && e.grossTaxable ? e.socialContrib / e.grossTaxable : null);
  switch (s.kind) {
    case "raise":
    case "bonus": {
      const r = sscRateOf();
      const f = p.annualize && e.monthsCovered && e.monthsCovered < 12 ? e.monthsCovered / 12 : 1; // montants saisis partiels
      e.grossTaxable = (e.grossTaxable ?? 0) + amt * f;
      if (r != null) e.socialContrib = (e.socialContrib ?? 0) + amt * f * r;
      notes.push("Précompte professionnel inchangé : le résultat montre le supplément à prévoir.");
      break;
    }
    case "marriage": {
      p.marital = "married"; p.statusChangedThisYear = false;
      if (p.persons.length < 2) { const partner = emptyPerson("Partenaire"); partner.employee!.grossTaxable = s.partnerGross; p.persons.push(partner); }
      notes.push("Situation d'une année complète d'imposition commune (l'année du mariage elle-même reste imposée séparément).");
      break;
    }
    case "child":
      p.dependants.push({ kind: "child", label: "Nouvel enfant", birthYear: year, disabled: false, coParenting: false, netResources: 0, childcareDays: null, childcarePaid: null });
      break;
    case "home":
      p.properties.push({ label: "Nouvelle habitation", use: "own_home", region: p.region, cadastralIncome: s.cadastralIncome, sharePct: 100, rentReceived: null, provincialOpc: null, municipalOpc: null, propertyTaxReal: null });
      p.mortgages.push({ label: "Nouveau prêt", debtId: null, propertyIndex: p.properties.length - 1, contractYear: year, interestPaid: amt, capitalPaid: null, insurancePaid: null, regionalBenefitClaimed: null });
      notes.push("Prêt conclu en " + year + " : régime fiscal du prêt applicable dans votre région (en Flandre, plus de bonus logement depuis 2020).");
      notes.push("Précompte immobilier : saisissez les additionnels pour l'estimer.");
      break;
    case "car":
      e.grossTaxable = (e.grossTaxable ?? 0) + (s.carBenefit ?? 0);
      e.benefitsIncluded = (e.benefitsIncluded ?? 0) + (s.carBenefit ?? 0);
      notes.push("Avantage de toute nature ajouté au revenu imposable (sans cotisations sociales). Utilisez l'aide au calcul de l'avantage dans le profil.");
      break;
    case "move":
      p.municipalRate = s.municipalRate;
      break;
    case "pension":
      p.persons[0].deductions.pensionSavings = (p.persons[0].deductions.pensionSavings ?? a.pensionSavingsFromInvestments ?? 0) + amt;
      break;
    case "sale":
      if (a.cgt) {
        const net = a.cgt.net + amt;
        a.cgt = { ...a.cgt, net, estimatedTax: cgtWith(net, a.cgt.exemption, a.cgt.ratePct), unusedExemption: a.cgt.exemption != null ? Math.max(a.cgt.exemption - Math.max(net, 0), 0) : null };
        notes.push("Plus-value ajoutée au calcul de la taxe sur les plus-values.");
      } else notes.push("Taxe sur les plus-values non disponible pour cette année.");
      break;
  }
  return { profile: p, app: a, notes };
}

/** Recalcule l'impôt sur les plus-values après ajout d'une plus-value (même règle que le module Placements). */
export function cgtWith(netGain: number, exemption: number | null, ratePct: number | null): number | null {
  if (exemption == null || ratePct == null) return null;
  return Math.max(netGain - exemption, 0) * ratePct / 100;
}
