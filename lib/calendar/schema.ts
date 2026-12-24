import { z } from "zod";

// Validation d'une charge fixe (API)
export const fixedCostFields = {
  name: z.string().trim().min(1).max(80), category: z.string().min(1).max(120), amount: z.number().finite().positive(),
  dayOfMonth: z.number().int().min(1).max(31), frequency: z.enum(["monthly", "quarterly", "yearly"]),
  startYear: z.number().int().min(2000).max(2100), startMonth: z.number().int().min(1).max(12),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), debtId: z.string().max(64).nullable().optional(),
  autoPaid: z.boolean().optional(), provision: z.boolean().optional(), confirmed: z.boolean().optional(),
};
