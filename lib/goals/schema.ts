import { z } from "zod";

const n = z.number().finite();
export const goalFields = {
  name: z.string().trim().min(1, "Nom requis").max(80),
  type: z.enum(["project", "reserve", "wealth", "debt"]).optional(),
  targetMode: z.enum(["fixed", "calculated"]).optional(),
  targetAmount: n.min(0).nullable().optional(),
  targetDate: z.string().max(40).nullable().optional(),
  reserveMonths: n.min(0).max(36).nullable().optional(),
  period: z.string().max(40).nullable().optional(),
  priority: z.number().int().min(1).max(9).optional(),
  fundingSource: z.enum(["compte", "investissements", "epargne-pension", "reste-libre"]).nullable().optional(),
  currentMode: z.enum(["auto", "manual"]).optional(),
  currentAmount: n.nullable().optional(),
  monthlyPlanned: n.min(0).nullable().optional(),
  expectedReturnPct: n.min(-20).max(30).nullable().optional(),
  status: z.enum(["preparation", "funding", "spending", "closed"]).optional(),
  linkedCategory: z.string().max(80).nullable().optional(),
  debtId: z.string().max(64).nullable().optional(), // appartenance vérifiée par la route (lib/server/ownership)
  archived: z.boolean().optional(),
  ownerId: z.string().max(64).nullable().optional(), // compte à deux (vérifié par la route)
  // Planificateur : jour du versement mensuel (null = à planifier) et exceptions par mois
  contributionDay: z.number().int().min(1).max(31).nullable().optional(),
  sources: z.array(z.object({ kind: z.enum(["account", "position", "pension", "savings"]), ref: z.string().max(60).nullable().optional(), pct: z.number().min(0).max(100).nullable().optional() })).max(10).nullable().optional(),
  contributionOverrides: z.record(z.string().regex(/^\d{4}-\d{2}$/), z.object({ day: z.number().int().min(1).max(31).optional(), unscheduled: z.boolean().optional() })).nullable().optional(),
};
export const lineSchema = z.object({ id: z.string().optional(), name: z.string().trim().min(1).max(60), budget: n.min(0).nullable().optional() });
/** Cible fixe obligatoire : une cible effacée ne doit pas devenir 0 (l'objectif paraîtrait atteint).
 *  `currentMode` = mode déjà enregistré (PATCH) ; le mode envoyé dans la requête l'emporte. */
export function targetAmountError(d: { targetAmount?: number | null; targetMode?: string; type?: string }, currentMode = "fixed"): string | null {
  const mode = d.targetMode ?? currentMode;
  // Objectif « dette » : la cible vient de la dette liée (lib/goals/current.resolveGoal), aucun montant à saisir
  if (d.type === "debt") return null;
  return mode === "fixed" && d.targetAmount === null ? "Montant cible requis pour une cible fixe." : null;
}
export const goalCreateSchema = z.object({ ...goalFields, lines: z.array(lineSchema).max(30).optional() })
  .superRefine((d, ctx) => {
    const err = targetAmountError({ targetMode: d.targetMode, targetAmount: d.targetAmount ?? null, type: d.type });
    if (err) ctx.addIssue({ code: z.ZodIssueCode.custom, message: err, path: ["targetAmount"] });
  });
export const goalPatchSchema = z.object({ ...Object.fromEntries(Object.entries(goalFields).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()])), lines: z.array(lineSchema).max(30).optional() });

/** Champs Prisma à partir d'une saisie validée (seules les clés présentes sont écrites). */
export function goalData(d: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined || k === "lines" || k === "ownerId") continue;
    if (k === "targetDate") out.targetDate = v ? new Date(String(v)) : null;
    else if (k === "targetAmount") { if (v != null) out.targetAmount = v; } // null (cible calculée) : rien à écrire, jamais 0
    else out[k] = v;
  }
  if (d.status === "closed") out.closedAt = new Date();
  return out;
}
