// Schémas du salaire mensuel (validation côté API). Séparés du moteur pour ne pas charger zod dans la Saisie.
import { z } from "zod";
import { SALARY_KINDS } from "@/lib/tax/salaryKinds";
export { SALARY_KINDS };
const num = z.number().finite().nullable();
export const payslipSchema = z.object({ onss: num, withholding: num, csss: num, otherDeductions: num, netAllowances: num, benefitsInKind: num });
export const salaryLineSchema = z.object({
  id: z.string(), month: z.number().int().min(1).max(12), person: z.number().int().min(0).max(1), kind: z.enum(SALARY_KINDS),
  gross: num, net: num, benefitsInKind: num.default(null), payslip: payslipSchema.nullable().default(null),
  useEstimate: z.boolean().default(false), // vous avez confirmé que l'estimation peut compter comme précompte payé
});
/** « Votre salaire » : un mois type, qui complète les mois sans fiche de paie (lib/tax/net). Montants vides = non renseigné. */
export const paySetupSchema = z.object({
  gross: num, benefits: num.default(null), /** 13e mois, en % d'un mois ; 0 = aucun */ thirteenth: num.default(null), /** double pécule d'employé */ holiday: z.boolean().nullable().default(null),
  /** marié ou cohabitant légal : le partenaire a-t-il des revenus ? */ spouse: z.enum(["income", "none"]).nullable().default(null),
  /** marié ou cohabitant légal : la réduction pour enfants est-elle sur cette fiche de paie (une seule des deux) ? */ children: z.boolean().nullable().default(null),
});
export type PaySetup = z.infer<typeof paySetupSchema>;
export const ledgerSchema = z.object({
  lines: z.array(salaryLineSchema).default([]),
  // Catégories de revenus « salaire » (personne 0 = vous, 1 = partenaire) : brut et précompte suivis mois par mois
  salaryCategories: z.array(z.object({ category: z.string().max(120), person: z.number().int().min(0).max(1) })).max(10).default([]),
  // Fiche 281.10 reçue en fin d'année (comparaison avec le cumul mensuel), par personne
  form28110: z.record(z.string(), z.object({ gross: num, onss: num, withholding: num })).default({}),
  pay: z.record(z.string(), paySetupSchema).default({}), // par personne
  categoryLinks: z.record(z.string(), z.enum(["childcare", "gifts", "pension_savings", "rent_received", "interest", "dismissed"])).default({}),
});
export type SalaryLine = z.infer<typeof salaryLineSchema>;
export type Ledger = z.infer<typeof ledgerSchema>;
