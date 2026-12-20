import { z } from "zod";

// Interdit explicitement tout ce qui ressemble à un identifiant bancaire ou un mot de passe.
const noSecrets = (v: string) => !/(mot de passe|password|wachtwoord|pin\b|code secret|\bIBAN\b|BE\d{2}\s?\d{4})/i.test(v);
const text = (max: number) => z.string().max(max).refine(noSecrets, "N'enregistrez ni mot de passe, ni code, ni numéro de compte : uniquement des références.").nullable().optional();

export const estateAssetSchema = z.object({
  kind: z.enum(["bank_account", "investment_account", "employer_plan", "insurance", "pension", "real_estate", "debt", "other", "instruction"]),
  label: z.string().min(1).max(120).refine(noSecrets, "Pas de numéro de compte ni de mot de passe dans le libellé."),
  institution: z.string().max(120).nullable().optional(),
  linkedType: z.enum(["instrument", "private_investment", "debt"]).nullable().optional(),
  linkedId: z.string().max(60).nullable().optional(),
  valueEstimate: z.number().min(-1e10).max(1e10).nullable().optional(),
  ownershipType: z.enum(["full", "joint", "usufruct", "bare"]).default("full"),
  ownershipPct: z.number().min(0).max(100).default(100),
  coOwners: text(200), contact: text(300), documentLocation: text(300), notes: text(2000),
  beneficiaries: z.array(z.object({ name: z.string().min(1).max(120), relation: z.string().max(60).nullable().optional(), sharePct: z.number().min(0).max(100).nullable().optional(), rank: z.number().int().min(1).max(5).default(1) })).max(10).optional(),
});
export type EstateAssetInput = z.infer<typeof estateAssetSchema>;
