import { NextResponse } from "next/server";
import { goalCreateSchema, goalData } from "@/lib/goals/schema";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";

// GET /api/goals → objectifs avec sous-budgets et versements
export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  try {
    const goals = await prisma.goal.findMany({
      where: { userId: auth.userId }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
      include: { lines: { orderBy: { order: "asc" } }, contributions: { orderBy: [{ year: "asc" }, { month: "asc" }] } },
    });
    return NextResponse.json(goals);
  } catch (err) {
    console.error("Erreur DB /api/goals GET");
    return NextResponse.json({ error: "Lecture des objectifs impossible" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const parsed = goalCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { lines, ...d } = parsed.data;
  const goal = await prisma.goal.create({
    data: { userId: auth.userId, ...goalData(d) as any, name: d.name, targetAmount: d.targetAmount ?? 0,
      lines: lines?.length ? { create: lines.map((l, i) => ({ name: l.name, budget: l.budget ?? null, order: i })) } : undefined },
    include: { lines: true, contributions: true },
  });
  return NextResponse.json(goal);
}
