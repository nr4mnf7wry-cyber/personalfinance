import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { logRouteError } from "@/lib/server/logError";
import { readFailed } from "@/lib/server/readError";

export async function GET() {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;

  try {
    const accounts = await prisma.bankAccount.findMany({
      where: { userId: auth.userId },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    });
    return NextResponse.json(accounts);
  } catch (err) {
    return readFailed("/api/accounts", err, "Lecture des comptes impossible.");
  }
}

const schema = z.object({
  name: z.string().min(1).max(200),
  categoryIds: z.array(z.string().max(200)).max(500).optional(),
  balance: z.number().optional(),
  allocationPct: z.number().nullable().optional(),
  monthlyBudget: z.number().nullable().optional(),
});

export async function POST(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;

  try {
    const account = await prisma.bankAccount.create({
      data: {
        userId,
        name: d.name,
        categoryIds: d.categoryIds ?? [],
        balance: d.balance ?? 0,
        allocationPct: d.allocationPct ?? null,
        monthlyBudget: d.monthlyBudget ?? null,
      },
    });
    return NextResponse.json(account, { status: 201 });
  } catch (err: any) {
    if (err?.code === "P2002") {
      return NextResponse.json({ error: "Un compte porte déjà ce nom" }, { status: 409 });
    }
    logRouteError("/api/accounts POST", err);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
