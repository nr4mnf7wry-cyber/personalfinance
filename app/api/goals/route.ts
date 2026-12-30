import { NextResponse } from "next/server";
import { goalCreateSchema, goalData } from "@/lib/goals/schema";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { ownerData, ownerInput } from "@/lib/server/owner";
import { foreignIdProblem } from "@/lib/server/ownership";
import { safeGet, safeRoute } from "@/lib/server/readError";

// GET /api/goals → objectifs avec sous-budgets et versements
async function getHandler() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    const goals = await prisma.goal.findMany({
      where: { userId: auth.userId }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
      include: { lines: { orderBy: { order: "asc" } }, contributions: { orderBy: [{ year: "asc" }, { month: "asc" }] } },
    });
    // Dépenses datées (calendrier) liées à un projet
    const days = goals.length ? await prisma.dayEntry.findMany({ where: { userId: auth.userId, projectId: { in: goals.map((g) => g.id) } },
      select: { projectId: true, projectLineId: true, year: true, month: true, group: true, category: true, amount: true, pastOwnerId: true } }) : [];
    return NextResponse.json(goals.map((g) => ({ ...g, daySpending: days.filter((d) => d.projectId === g.id) })));
  } catch (err) {
    console.error("Erreur DB /api/goals GET");
    return NextResponse.json({ error: "Lecture des objectifs impossible" }, { status: 500 });
  }
}

async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const parsed = goalCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { lines, ...d } = parsed.data;
  const owner = ownerInput(auth, d.ownerId); if (owner instanceof NextResponse) return owner;
  const foreign = await foreignIdProblem(auth.userId, { debtId: d.debtId });
  if (foreign) return NextResponse.json({ error: foreign }, { status: 404 });
  const goal = await prisma.goal.create({
    data: { userId: auth.userId, ...goalData(d) as any, ...ownerData(owner), name: d.name, targetAmount: d.targetAmount ?? 0,
      lines: lines?.length ? { create: lines.map((l, i) => ({ name: l.name, budget: l.budget ?? null, order: i })) } : undefined },
    include: { lines: true, contributions: true },
  });
  return NextResponse.json(goal);
}
export const POST = safeRoute("/api/goals POST", postHandler);
export const GET = safeGet("/api/goals", getHandler);
