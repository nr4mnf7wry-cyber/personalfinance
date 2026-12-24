import { z } from "zod";

// Validation d'une dépense prévue (planificateur)
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const plannedFields = {
  year: z.number().int().min(2000).max(2100), month: z.number().int().min(1).max(12), date: date.nullable(),
  name: z.string().trim().min(1, "Nom requis").max(80), group: z.enum(["revenus", "fixes", "variables"]), category: z.string().min(1).max(120),
  amount: z.number().finite().positive("Montant positif requis"), projectId: z.string().nullable().optional(),
};
export const plannedCreate = z.object(plannedFields).refine((d) => !d.date || d.date.startsWith(`${d.year}-${String(d.month).padStart(2, "0")}`), "La date doit être dans le mois");
export const plannedPatch = z.object({ date: date.nullable().optional(), name: plannedFields.name.optional(), category: plannedFields.category.optional(), amount: plannedFields.amount.optional() });
