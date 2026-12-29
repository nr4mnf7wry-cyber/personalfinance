import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { safeGet, safeRoute } from "@/lib/server/readError";

// GET /api/flow → mois du flux enregistrés (charges fixes confirmées, répartitions)
async function getHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  return NextResponse.json(await prisma.monthFlow.findMany({ where: { userId: auth.userId }, orderBy: [{ year: "asc" }, { month: "asc" }] }));
}

const put = z.object({ year: z.number().int(), month: z.number().int().min(1).max(12), fixedConfirmed: z.number().finite().min(0).nullable().optional(),
  // Début de mois (Kakeibo) et réflexion de fin de mois
  expectedIncome: z.number().finite().min(0).nullable().optional(), savingsGoal: z.number().finite().min(0).nullable().optional(), confirmStart: z.boolean().optional(),
  reflection: z.object({ wanted: z.number().finite().nullable(), improve: z.string().max(280) }).nullable().optional() });
// PUT → confirme ou corrige les charges fixes prévues du mois (null = revenir à la prévision des Récurrents)
async function putHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = put.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const { year, month, confirmStart, ...rest } = p.data;
  const data: Record<string, unknown> = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
  if (confirmStart) data.startConfirmedAt = new Date();
  return NextResponse.json(await prisma.monthFlow.upsert({ where: { userId_year_month: { userId: auth.userId, year, month } },
    update: data, create: { userId: auth.userId, year, month, ...data } }));
}

const dist = z.object({ year: z.number().int(), month: z.number().int().min(1).max(12),
  items: z.array(z.object({ goalId: z.string().nullable(), amount: z.number().finite().min(0) })).max(20) });
// POST → répartit le reste libre d'un mois terminé (goalId null = laisser sur le compte)
async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const p = dist.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0].message }, { status: 400 });
  const { year, month, items } = p.data;
  const mine = new Set((await prisma.goal.findMany({ where: { userId: auth.userId }, select: { id: true } })).map((g) => g.id));
  if (items.some((i) => i.goalId && !mine.has(i.goalId))) return NextResponse.json({ error: "Objectif introuvable" }, { status: 404 });
  const existing = await prisma.monthFlow.findUnique({ where: { userId_year_month: { userId: auth.userId, year, month } } });
  if (existing?.distributedAt) return NextResponse.json({ error: "Ce mois a déjà été réparti" }, { status: 409 });
  await prisma.$transaction(async (tx) => {
    for (const i of items) if (i.goalId && i.amount > 0) await tx.goalContribution.create({ data: { goalId: i.goalId, year, month, amount: i.amount, source: "distribution" } });
    await tx.monthFlow.upsert({ where: { userId_year_month: { userId: auth.userId, year, month } },
      update: { distributedAt: new Date(), distribution: items }, create: { userId: auth.userId, year, month, distributedAt: new Date(), distribution: items } });
  });
  return NextResponse.json({ ok: true });
}

export const GET = safeGet("/api/flow", getHandler);
export const POST = safeRoute("/api/flow POST", postHandler);
export const PUT = safeRoute("/api/flow PUT", putHandler);
