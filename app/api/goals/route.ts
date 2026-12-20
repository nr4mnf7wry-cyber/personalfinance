import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";

export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;

  try {
    const goals = await prisma.goal.findMany({
      where: { userId: auth.userId },
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json(goals);
  } catch (err) {
    console.error("Erreur DB /api/goals GET:", err);
    return NextResponse.json([]);
  }
}

const schema = z.object({
  name: z.string().min(1),
  targetAmount: z.number(),
  targetDate: z.string().nullable().optional(),
});

export async function POST(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;

  const goal = await prisma.goal.create({
    data: {
      userId: auth.userId,
      name: d.name,
      targetAmount: d.targetAmount,
      targetDate: d.targetDate ? new Date(d.targetDate) : null,
    },
  });

  return NextResponse.json(goal, { status: 201 });
}
