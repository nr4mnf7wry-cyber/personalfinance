// Plan pluriannuel : schémas des routes /api/fplan/** (tailles bornées partout). Formes = contrat SPEC (lib/fplan/types.ts).
import { z } from "zod";
import { GROUPS, HORIZON_MAX, LANDING_METHODS, planSettingsSchema } from "@/lib/fplan/settingsSchema";

const year = z.number().int().min(2000).max(2100);
const month = z.number().int().min(1).max(12);
const amount = z.number().finite().min(-100_000_000).max(100_000_000);
const key = z.string().min(1).max(200);
const text = (n: number) => z.string().max(n);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const DRIVER_TYPES = ["indexation", "raise", "bonus", "inflation", "inflation_pillar", "inflation_category", "contract_change", "tax", "investment_income"] as const;
export const PILLARS = ["essentiel", "plaisir", "culture", "imprevu"] as const;
const SOURCE_KINDS = ["category", "fixed_cost", "salary", "tax", "investment_income", "project", "manual"] as const;

export const settingsPutSchema = z.object({ planYear: year, settings: planSettingsSchema });

export const driverSchema = z.object({
  type: z.enum(DRIVER_TYPES), year, value: amount.nullable(), month: month.nullable().optional(), target: text(120).nullable().optional(),
  source: z.object({ label: text(200).min(1), url: z.string().url().max(500).refine((u) => u.startsWith("https://"), "Adresse https requise").optional(), date: isoDate }).nullable().optional(),
});
export const driversPutSchema = z.object({ planYear: year, drivers: z.array(driverSchema).max(500) });

const phasing = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("even") }), z.object({ kind: z.literal("seasonal") }), z.object({ kind: z.literal("schedule") }),
  z.object({ kind: z.literal("months"), months: z.array(month).min(1).max(12) }),
]);
export const planLineSchema = z.object({
  key, group: z.enum(GROUPS), label: text(120).min(1), parent: key.nullable().optional(), pillar: z.enum(PILLARS).nullable().optional(),
  person: text(40).nullable().optional(), method: z.enum(LANDING_METHODS), methodOverridden: z.boolean().optional(), phasing,
  source: z.object({ kind: z.enum(SOURCE_KINDS), id: text(100).optional() }),
});

const effect = z.object({
  line: z.union([key, z.object({ newLine: planLineSchema })]), kind: z.enum(["start", "stop", "change"]),
  amountPerMonth: amount.optional(), pct: z.number().finite().min(-100).max(1000).optional(),
});
export const lifeEventSchema = z.object({ date: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), label: text(120).min(1), effects: z.array(effect).max(50) });

export const checkSchema = z.object({ level: z.enum(["error", "warning"]), code: text(80), message: text(300), line: key.optional().nullable(), year: year.optional().nullable() });
const cellSchema = z.object({
  year, refValue: amount.nullable(), userValue: amount.nullable(), overridden: z.boolean(), note: text(280).nullable().optional(),
  baseRefAtOverride: amount.nullable().optional(), months: z.array(amount.nullable()).length(12).nullable().optional(),
});
export const versionPostSchema = z.object({
  label: text(120).min(1), type: z.enum(["plan", "reforecast"]), baseYear: year, horizon: z.number().int().min(1).max(HORIZON_MAX),
  // mois 0 = aucun mois complet de l'année N (plan préparé en janvier)
  asOf: z.object({ year, month: z.number().int().min(0).max(12) }),
  // instantané des hypothèses utilisées (réglages + hypothèses par année) : borné en taille
  settingsSnapshot: z.record(z.unknown()).refine((v) => JSON.stringify(v).length <= 200_000, "Instantané trop volumineux"),
  checks: z.array(checkSchema).max(500),
  lines: z.array(planLineSchema.extend({ order: z.number().int().min(0).max(10_000).optional(), cells: z.array(cellSchema).max(HORIZON_MAX + 1) })).max(400),
  acknowledge: z.boolean().optional(),
  activate: z.boolean().optional(),
});
export const versionPatchSchema = z.object({ status: z.enum(["draft", "active", "archived"]).optional(), label: text(120).min(1).optional() })
  .refine((v) => v.status !== undefined || v.label !== undefined, "Rien à modifier");

/** Contrôles bloquants : une version ne s'enregistre pas avec une erreur, sauf accord explicite (`acknowledge: true`). */
export function blockingChecks(checks: z.infer<typeof checkSchema>[], acknowledge?: boolean) {
  const errors = checks.filter((c) => c.level === "error");
  return errors.length && !acknowledge ? errors : null;
}
