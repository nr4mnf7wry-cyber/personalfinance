import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { readFailed, safeGet, safeRoute } from "@/lib/server/readError";

// Préférences d'interface de l'utilisateur (aucune donnée financière).
const schema = z.object({
  dashboard: z.array(z.object({ id: z.string().max(40), visible: z.boolean() })).max(30).optional(),
  onboardingDismissed: z.boolean().optional(),
  // Investissements : allocation cible (% par classe d'actifs), seuil de concentration (%),
  // seuils de fraîcheur des prix (jours), régime d'épargne-pension choisi par année
  targetAllocation: z.record(z.string().max(30), z.number().min(0).max(100)).optional(),
  concentrationThreshold: z.number().min(1).max(100).optional(),
  staleDays: z.object({ live: z.number().int().min(1).max(60), daily: z.number().int().min(1).max(60), manual: z.number().int().min(1).max(400) }).optional(),
  pensionRegime: z.record(z.string().regex(/^\d{4}$/), z.enum(["30", "25"])).optional(),
  // Signaux : activation et seuils par règle ; dernier résultat de simulation (probabilités par objectif)
  insightRules: z.record(z.string().max(40), z.object({ enabled: z.boolean().optional(), threshold: z.number().min(0).max(1000).optional(), months: z.number().int().min(1).max(24).optional(), days: z.number().int().min(1).max(365).optional() })).optional(),
  lastSimulation: z.object({ at: z.string().max(40), goals: z.array(z.object({ name: z.string().max(120), probability: z.number().min(0).max(1) })).max(30) }).optional(),
  // Actions de l'employeur : option du patrimoine net (lots non acquis), plans (références, jamais d'identifiants)
  includeUnvested: z.boolean().optional(),
  employerPlans: z.array(z.object({
    id: z.string().max(40), name: z.string().min(1).max(120), employer: z.string().max(120),
    administrator: z.string().max(120).optional(), contact: z.string().max(200).optional(),
    nextWindow: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    matchingRatioPct: z.number().min(0).max(500).optional(), notes: z.string().max(1000).optional(),
  })).max(10).optional(),
  ratioThresholds: z.record(z.string().max(40), z.object({ good: z.number().min(0).max(1000), warning: z.number().min(0).max(1000) })).optional(),
  nonRecurring: z.array(z.string().max(120)).max(200).optional(),
  categoryCleanupDismissed: z.boolean().optional(),
  dismissedProjectSuggestions: z.array(z.string().max(120)).max(100).optional(),
  keptApart: z.array(z.string().max(200)).max(100).optional(),
  goalAllocationMode: z.enum(["priority", "fixed"]).optional(),
  // Hypothèses du Plan (un seul jeu : objectifs, projection, vue d'ensemble) — paramètres de modèle, modifiables
  assumptions: z.object({
    assets: z.record(z.enum(["equity", "bond", "cash", "real_estate"]), z.object({ expectedReturnPct: z.number().min(-20).max(30), volatilityPct: z.number().min(0).max(80) })).optional(),
    inflationPct: z.number().min(-5).max(20).optional(), salaryGrowthPct: z.number().min(-10).max(20).optional(),
    savingsCapacity: z.number().min(-1e7).max(1e7).nullable().optional(), allocationMode: z.enum(["priority", "fixed"]).optional(), updatedAt: z.string().max(40).optional(),
  }).optional(),
  monthEndReflection: z.boolean().optional(),
  excludeLockedSavings: z.boolean().optional(),
  // Objectifs : comparaison unique « Nouvelles dates prévues » (ancien calcul → plan) déjà vue
  goalsPlanMigrationSeenAt: z.string().max(40).optional(),
}).strict();

async function getHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    const u = await prisma.user.findUnique({ where: { id: auth.userId }, select: { preferences: true } });
    return NextResponse.json(u?.preferences ?? {});
  } catch (err) {
    return readFailed("/api/preferences", err, "Lecture des préférences impossible.");
  }
}

async function patchHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Préférences invalides" }, { status: 400 });
  const id = auth.userId;
  try {
    const u = await prisma.user.findUnique({ where: { id }, select: { preferences: true } });
    const merged = { ...((u?.preferences as object) ?? {}), ...parsed.data };
    await prisma.user.update({ where: { id }, data: { preferences: merged } });
    return NextResponse.json(merged);
  } catch {
    return NextResponse.json({ error: "Enregistrement impossible" }, { status: 500 });
  }
}
export const PATCH = safeRoute("/api/preferences PATCH", patchHandler);
export const GET = safeGet("/api/preferences", getHandler);
