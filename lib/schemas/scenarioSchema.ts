import { z } from "zod";

// Paramètres d'un scénario Monte Carlo (bornés pour éviter les calculs déraisonnables)
const assumption = z.object({ expectedReturnPct: z.number().min(-20).max(30), volatilityPct: z.number().min(0).max(80) });
export const scenarioParamsSchema = z.object({
  startBasis: z.enum(["net_worth", "gross_assets", "custom"]),
  startValue: z.number().min(-1e9).max(1e10),
  monthlySavings: z.number().min(-1e6).max(1e6),
  savingsGrowthPct: z.number().min(-20).max(20),
  years: z.number().int().min(1).max(70),
  allocation: z.object({ equity: z.number().min(0).max(100), bond: z.number().min(0).max(100), cash: z.number().min(0).max(100), real_estate: z.number().min(0).max(100) }),
  assumptions: z.object({ equity: assumption, bond: assumption, cash: assumption, real_estate: assumption }),
  inflationPct: z.number().min(-5).max(20),
  annualCostPct: z.number().min(0).max(10),
  events: z.array(z.object({ yearOffset: z.number().min(0).max(70), amount: z.number().min(-1e9).max(1e9), label: z.string().max(60) })).max(30),
  birthYear: z.number().int().min(1900).max(2100).nullable(),
  retirementAge: z.number().int().min(40).max(80).nullable(),
  includePensionTax: z.boolean(),
  runs: z.number().int().min(100).max(50000),
  seed: z.number().int().min(0).max(2 ** 31),
  fixedSeed: z.boolean(),
  // Plan d'actionnariat salarié (facultatif, absent des anciens scénarios)
  planMonthlyOwn: z.number().min(0).max(1e5).optional(),
  planMatchingPct: z.number().min(0).max(500).optional(),
});
export type ScenarioParams = z.infer<typeof scenarioParamsSchema>;
