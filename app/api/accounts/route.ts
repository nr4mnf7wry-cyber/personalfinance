import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/server/api";
import { ownerData, ownerInput } from "@/lib/server/owner";
import { readFailed, safeGet, safeRoute, writeFailed } from "@/lib/server/readError";

async function getHandler() {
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
  ownerId: z.string().max(64).nullable().optional(), // compte à deux : membre, ou null = au couple
});

async function postHandler(req: Request) {
  const auth = await requireUser(); if (auth instanceof NextResponse) return auth;
  const { userId } = auth;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  const d = parsed.data;
  const owner = ownerInput(auth, d.ownerId, true); if (owner instanceof NextResponse) return owner;

  try {
    const account = await prisma.bankAccount.create({
      data: {
        userId, ...ownerData(owner),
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
    return writeFailed("/api/accounts POST", err, "Erreur serveur");
  }
}
export const POST = safeRoute("/api/accounts POST", postHandler);
export const GET = safeGet("/api/accounts", getHandler);
