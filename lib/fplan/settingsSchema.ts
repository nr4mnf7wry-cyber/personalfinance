// Hypothèses de planification (Paramètres › Hypothèses de planification) : schéma zod, valeurs par défaut des
// réglages internes et lecture du montant d'épargne-pension depuis les paramètres fiscaux (jamais codé en dur).
// Les valeurs EXTERNES (inflation, indexation…) ne sont pas ici : ce sont des hypothèses par année (PlanDriver),
// pré-remplies depuis lib/fplan/defaults.ts avec leur source.
import { z } from "zod";
import { getParam, type TaxParam } from "@/lib/tax/params";

export const GROUPS = ["revenus", "fixes", "variables", "projets"] as const;
export const LANDING_METHODS = ["schedule", "seasonal", "run_rate", "last_year", "manual"] as const;
export const ALLOCATION_STEPS = ["reserve", "pension", "goals", "investments", "prepayment"] as const;
export const HORIZON_MAX = 10;

const method = z.enum(LANDING_METHODS);
const money = z.number().finite().min(0).max(10_000_000);

export const planSettingsSchema = z.object({
  horizon: z.number().int().min(1).max(HORIZON_MAX),
  planningMonth: z.number().int().min(1).max(12),
  defaultMethod: z.object({ revenus: method, fixes: method, variables: method, projets: method, salary: method }),
  runRateMonths: z.number().int().min(1).max(24),
  incompleteMonths: z.enum(["exclude", "flag_only"]),
  seasonality: z.boolean(),
  seasonalityRefYear: z.number().int().min(2000).max(2100).nullable(),
  roundTo: z.number().finite().min(0).max(1000),
  allocation: z.object({
    reserveMonths: z.number().finite().min(0).max(60).nullable(),
    order: z.array(z.enum(ALLOCATION_STEPS)).max(ALLOCATION_STEPS.length)
      .refine((a) => new Set(a).size === a.length, "Étape d'allocation en double"),
    pensionAmount: money.nullable(),
    prepayment: money.nullable(),
  }),
});
/** Même forme que `PlanSettings` de lib/fplan/types.ts (contrat SPEC). */
export type PlanSettingsData = z.infer<typeof planSettingsSchema>;

/**
 * Réglages internes par défaut (aucune valeur externe) : horizon 3 ans, préparation en octobre, run-rate sur 6 mois,
 * arrondi à 10 €, saisonnalité active. Réserve de sécurité et épargne-pension : null = « à compléter » / lu dans Fiscalité.
 */
export function defaultPlanSettings(): PlanSettingsData {
  return {
    horizon: 3,
    planningMonth: 10,
    // Revenus saisis (catégories) : saisonnier (pécule, 13e mois, primes aux mêmes mois que l'an passé ; première année → rythme moyen)
    defaultMethod: { revenus: "seasonal", salary: "schedule", fixes: "schedule", variables: "seasonal", projets: "schedule" },
    runRateMonths: 6,
    incompleteMonths: "exclude",
    seasonality: true,
    seasonalityRefYear: null, // null = année N-1
    roundTo: 10,
    allocation: { reserveMonths: null, order: ["reserve", "pension", "goals", "investments"], pensionAmount: null, prepayment: null },
  };
}

/** Enregistrement : réglages par année de plan (versionnés), ex. { "2027": {...} }. */
export const storedSettingsSchema = z.object({ byYear: z.record(z.string().regex(/^\d{4}$/), planSettingsSchema) });
export type StoredPlanSettings = z.infer<typeof storedSettingsSchema>;

export type ResolvedSettings = { planYear: number; settings: PlanSettingsData; origin: "saved" | "inherited" | "default"; inheritedFrom: number | null };

/**
 * Réglages d'une année de plan : ceux de l'année, sinon ceux de l'année enregistrée la plus récente AVANT elle
 * (signalé « hérité de »), sinon les valeurs par défaut (signalé). Jamais une année postérieure.
 */
export function resolveSettings(stored: unknown, planYear: number): ResolvedSettings {
  const p = storedSettingsSchema.safeParse(stored);
  const byYear = p.success ? p.data.byYear : {};
  if (byYear[String(planYear)]) return { planYear, settings: byYear[String(planYear)], origin: "saved", inheritedFrom: null };
  const earlier = Object.keys(byYear).map(Number).filter((y) => y < planYear).sort((a, b) => b - a)[0];
  if (earlier != null) return { planYear, settings: byYear[String(earlier)], origin: "inherited", inheritedFrom: earlier };
  return { planYear, settings: defaultPlanSettings(), origin: "default", inheritedFrom: null };
}

export type PensionDefault =
  | { ok: true; value: number; incomeYear: number; regime: "30" | "25"; label: string; sourceLabel: string; sourceUrl: string; checkedAt: string | null; verified: boolean }
  | { ok: false; incomeYear: number; regime: "30" | "25"; reason: string };

/**
 * Montant d'épargne-pension fiscalement optimal pour une année : plafond du régime choisi (Fiscalité), lu dans les
 * paramètres fiscaux versionnés. Paramètre absent pour l'année : raison renvoyée, jamais l'année précédente.
 */
export function pensionDefault(params: TaxParam[], incomeYear: number, regime: "30" | "25" = "30"): PensionDefault {
  const r = getParam(params, `pension.ceiling_${regime}`, incomeYear);
  if (!r.ok) return { ok: false, incomeYear, regime, reason: r.reason };
  return { ok: true, value: r.value, incomeYear, regime, label: r.param.label, sourceLabel: r.param.sourceLabel, sourceUrl: r.param.sourceUrl, checkedAt: r.param.checkedAt, verified: r.verified };
}
